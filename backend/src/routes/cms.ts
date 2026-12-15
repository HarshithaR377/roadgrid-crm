import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../middleware/auth';
import { pool } from '../config/db';
import { connectedClients } from '../ocppServer';
import { actorFrom, recordAudit } from '../services/auditService';
import { getCmsOverview } from '../integrations/roadgridCms';

/**
 * Charger Management (OCPP 1.6J): live status of every charger and the commands an admin can send.
 * Chargers connect to ws(s)://<host>/ocpp/<chargerId>; see ocppServer.ts.
 */
const router = Router();
const canView = requireRole('ADMIN', 'MANAGER', 'SUPPORT_AGENT');

// Read-only live data from the company Roadgrid CMS (the server the chargers connect to). See integrations/roadgridCms.ts.
router.get('/overview', canView, async (_req, res, next) => {
  try {
    res.json(await getCmsOverview());
  } catch (e) {
    next(e);
  }
});

// Only these commands can be sent: never pass an arbitrary action through to a charger.
const COMMANDS = {
  Reset: z.object({ type: z.enum(['Soft', 'Hard']) }),
  UnlockConnector: z.object({ connectorId: z.number().int().min(1) }),
  RemoteStartTransaction: z.object({ connectorId: z.number().int().min(1), idTag: z.string().trim().min(1).max(20) }),
  RemoteStopTransaction: z.object({ transactionId: z.number().int() }),
  ChangeAvailability: z.object({ connectorId: z.number().int().min(0), type: z.enum(['Operative', 'Inoperative']) }),
  TriggerMessage: z.object({
    requestedMessage: z.enum(['BootNotification', 'Heartbeat', 'StatusNotification', 'MeterValues']),
    connectorId: z.number().int().min(1).optional(),
  }),
  GetConfiguration: z.object({ key: z.array(z.string().max(50)).optional() }),
  ChangeConfiguration: z.object({ key: z.string().trim().min(1).max(50), value: z.string().max(500) }),
} as const;
type CommandName = keyof typeof COMMANDS;

// Every charger with its live connection and connector state.
router.get('/chargers', canView, async (_req, res, next) => {
  try {
    const { rows } = await pool.query(`
      SELECT ch.id, ch.model, ch.type, ch.power, ch.location, ch.status AS crm_status, c.name AS customer_name,
             cp.vendor, cp.model AS ocpp_model, cp.firmware, cp.last_seen_at, cp.last_boot_at, cp.connected_at,
             COALESCE(json_agg(json_build_object('connectorId', oc.connector_id, 'status', oc.status,
                      'errorCode', oc.error_code, 'info', oc.info, 'updatedAt', oc.updated_at) ORDER BY oc.connector_id)
                      FILTER (WHERE oc.connector_id IS NOT NULL), '[]') AS connectors
      FROM chargers ch
      LEFT JOIN customers c ON c.id = ch.customer_id
      LEFT JOIN ocpp_charge_points cp ON cp.charger_id = ch.id
      LEFT JOIN ocpp_connectors oc ON oc.charger_id = ch.id
      GROUP BY ch.id, c.name, cp.charger_id
      ORDER BY ch.id`);
    // The live socket map is the source of truth for "connected"; the table only remembers the last state.
    const data = rows
      .map((r) => ({ ...r, connected: connectedClients.has(r.id) }))
      .sort((a, b) => Number(b.connected) - Number(a.connected));
    res.json(data);
  } catch (e) {
    next(e);
  }
});

// One charger: recent charging sessions and command history.
router.get('/chargers/:id', canView, async (req, res, next) => {
  try {
    const id = req.params.id;
    const [tx, cmds] = await Promise.all([
      pool.query('SELECT * FROM ocpp_transactions WHERE charger_id = $1 ORDER BY started_at DESC LIMIT 20', [id]),
      pool.query(
        `SELECT oc.*, u.name AS sent_by_name FROM ocpp_commands oc LEFT JOIN users u ON u.id = oc.sent_by
         WHERE oc.charger_id = $1 ORDER BY oc.sent_at DESC LIMIT 50`,
        [id],
      ),
    ]);
    res.json({ connected: connectedClients.has(id), transactions: tx.rows, commands: cmds.rows });
  } catch (e) {
    next(e);
  }
});

// Send a command to a connected charger (admins only). Every attempt is stored and audited.
router.post('/chargers/:id/commands', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const id = req.params.id;
    const action = req.body?.action as CommandName;
    const schema = Object.prototype.hasOwnProperty.call(COMMANDS, action) ? COMMANDS[action] : null;
    if (!schema) return res.status(400).json({ error: 'Unknown command' });
    const parsed = schema.safeParse(req.body?.payload ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Invalid command details', details: parsed.error.flatten() });
    const payload = parsed.data;

    const client = connectedClients.get(id);
    if (!client) return res.status(409).json({ error: 'Charger is offline' });

    let response: unknown = null;
    let error: string | null = null;
    try {
      response = await client.call(action, payload, { callTimeoutMs: 30000 });
    } catch (e: any) {
      error = e?.message ?? 'Command failed';
    }

    await pool.query(
      `INSERT INTO ocpp_commands (charger_id, action, payload, response, error, sent_by) VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, action, JSON.stringify(payload), response === null ? null : JSON.stringify(response), error, req.user?.id ?? null],
    );
    await recordAudit({
      entityType: 'charger',
      entityId: id,
      action: 'update',
      actor: actorFrom(req.user),
      changes: { ocppCommand: { from: null, to: { action, payload, result: error ?? response } } },
    });

    if (error) return res.status(502).json({ error });
    res.json({ action, response });
  } catch (e) {
    next(e);
  }
});

export default router;
