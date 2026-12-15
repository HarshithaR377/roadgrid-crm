import type { Server } from 'http';
import type { Socket } from 'net';
import { RPCServer, createRPCError } from 'ocpp-rpc';
import { pool } from './config/db';

/**
 * OCPP 1.6J central system. Chargers connect to ws(s)://<host>/ocpp/<chargerId>, where <chargerId> is the
 * charger's ID in the CRM. Only registered chargers may connect; set OCPP_PASSWORD to also require a password.
 */

// Live connections: charger id → client
export const connectedClients = new Map<string, any>();

const now = () => new Date().toISOString();

function logError(where: string, e: unknown) {
  // eslint-disable-next-line no-console
  console.error(`[ocpp] ${where}:`, e instanceof Error ? e.message : e);
}

/** Mirrors the live state onto the CRM charger record, leaving "Under Maintenance" alone (set by staff). */
async function setChargerStatus(id: string, status: 'Online' | 'Offline' | 'Fault') {
  await pool.query(`UPDATE chargers SET status = $2 WHERE id = $1 AND status <> 'Under Maintenance'`, [id, status]);
}

export function startOcppServer(httpServer: Server) {
  const server = new RPCServer({ protocols: ['ocpp1.6'], strictMode: true });

  // Only chargers registered in the CRM may connect.
  server.auth(async (accept, reject, handshake) => {
    try {
      const id = handshake.identity;
      const { rowCount } = await pool.query('SELECT 1 FROM chargers WHERE id = $1', [id]);
      if (!rowCount) return reject(404, 'Unknown charger');

      const password = process.env.OCPP_PASSWORD; // optional shared password
      if (password && handshake.password?.toString() !== password) return reject(401, 'Bad password');
      accept({ chargerId: id });
    } catch (e) {
      logError('auth', e);
      reject(500, 'Server error');
    }
  });

  server.on('client', (client: any) => {
    const id: string = client.identity;
    const previous = connectedClients.get(id);
    connectedClients.set(id, client);
    previous?.close({ force: true }); // a charger that reconnects replaces its old connection

    const touch = () => pool.query('UPDATE ocpp_charge_points SET last_seen_at = now() WHERE charger_id = $1', [id]);

    // Handlers are attached before any await, so the charger's first message is never missed.
    client.handle('BootNotification', async ({ params }: any) => {
      await pool.query(
        `UPDATE ocpp_charge_points SET vendor = $2, model = $3, firmware = $4, last_boot_at = now(), last_seen_at = now()
         WHERE charger_id = $1`,
        [id, params.chargePointVendor ?? '', params.chargePointModel ?? '', params.firmwareVersion ?? ''],
      );
      if (params.firmwareVersion) await pool.query('UPDATE chargers SET firmware = $2 WHERE id = $1', [id, params.firmwareVersion]);
      return { status: 'Accepted', interval: 60, currentTime: now() };
    });

    client.handle('Heartbeat', async () => {
      await touch();
      return { currentTime: now() };
    });

    client.handle('StatusNotification', async ({ params }: any) => {
      await pool.query(
        `INSERT INTO ocpp_connectors (charger_id, connector_id, status, error_code, info, updated_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (charger_id, connector_id) DO UPDATE
         SET status = $3, error_code = $4, info = $5, updated_at = now()`,
        [id, params.connectorId, params.status, params.errorCode ?? 'NoError', params.info ?? ''],
      );
      await touch();
      await setChargerStatus(id, params.status === 'Faulted' ? 'Fault' : 'Online');
      return {};
    });

    client.handle('Authorize', async () => ({ idTagInfo: { status: 'Accepted' } }));

    client.handle('StartTransaction', async ({ params }: any) => {
      const { rows } = await pool.query(
        `INSERT INTO ocpp_transactions (charger_id, connector_id, id_tag, meter_start)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [id, params.connectorId, params.idTag ?? '', params.meterStart ?? 0],
      );
      return { transactionId: rows[0].id, idTagInfo: { status: 'Accepted' } };
    });

    client.handle('StopTransaction', async ({ params }: any) => {
      await pool.query(
        `UPDATE ocpp_transactions SET meter_stop = $3, stopped_at = now(), stop_reason = $4 WHERE id = $1 AND charger_id = $2`,
        [params.transactionId, id, params.meterStop ?? null, params.reason ?? 'Local'],
      );
      return { idTagInfo: { status: 'Accepted' } };
    });

    client.handle('MeterValues', async () => {
      await touch();
      return {};
    });
    client.handle('DataTransfer', async () => ({ status: 'Accepted' }));
    client.handle('FirmwareStatusNotification', async () => ({}));
    client.handle('DiagnosticsStatusNotification', async () => ({}));

    // Anything else the charger sends
    client.handle(({ method }: any) => {
      throw createRPCError('NotImplemented', `${method} not supported`);
    });

    client.on('close', () => {
      if (connectedClients.get(id) !== client) return; // a newer connection replaced this one
      connectedClients.delete(id);
      pool
        .query('UPDATE ocpp_charge_points SET connected = false WHERE charger_id = $1', [id])
        .then(() => setChargerStatus(id, 'Offline'))
        .catch((e) => logError(`disconnect ${id}`, e));
    });

    pool
      .query(
        `INSERT INTO ocpp_charge_points (charger_id, connected, connected_at, last_seen_at)
         VALUES ($1, true, now(), now())
         ON CONFLICT (charger_id) DO UPDATE SET connected = true, connected_at = now(), last_seen_at = now()`,
        [id],
      )
      .then(() => setChargerStatus(id, 'Online'))
      .catch((e) => logError(`connect ${id}`, e));
  });

  // WebSocket URL: ws(s)://<host>/ocpp/<chargerId>
  httpServer.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith('/ocpp/')) server.handleUpgrade(req, socket as Socket, head);
    else socket.destroy();
  });

  // eslint-disable-next-line no-console
  console.log('[ocpp] OCPP 1.6J server ready at /ocpp/<chargerId>');
}
