import { pool } from '../config/db';
import type { AuthUser, UserRole } from '../types';
import { paged, type ListQuery, type Paged } from '../utils/listQuery';

/**
 * Audit trail for customers, chargers, tickets and user logins.
 *
 * `audited()` wraps a mutation: it snapshots the entity's raw table row before and after the change
 * and stores only the columns that changed ({ column: { from, to } }). Rows are read with to_jsonb so
 * dates come out as stable strings. Password hashes and bookkeeping timestamps are never stored —
 * a password change is recorded only as `password: "(changed)"`.
 *
 * Writing the audit row is best effort and happens after the change has committed: if it fails, the
 * error is logged and the user's request still succeeds (their change is already saved).
 */

export const AUDIT_ENTITIES = ['customer', 'charger', 'ticket', 'user', 'warranty_transaction'] as const;
export type AuditEntity = (typeof AUDIT_ENTITIES)[number];

export type AuditAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'deactivate'
  | 'assign'
  | 'status_change'
  | 'priority_change'
  | 'escalate'
  | 'resolve'
  | 'close'
  | 'replace';

export interface AuditActor {
  id: string;
  name: string;
  role: UserRole;
}

export type AuditChanges = Record<string, { from: unknown; to: unknown }>;

const TABLES: Record<AuditEntity, string> = {
  customer: 'customers',
  charger: 'chargers',
  ticket: 'tickets',
  user: 'users',
  warranty_transaction: 'warranty_transactions',
};

/** Columns that are never written to the audit log (secrets) or that change on every write (noise). */
const OMIT = new Set(['created_at', 'updated_at', 'password_hash', 'password_changed_at']);

type Row = Record<string, unknown>;

export function actorFrom(user: AuthUser | undefined): AuditActor | null {
  return user ? { id: user.id, name: user.name, role: user.role } : null;
}

async function snapshot(entity: AuditEntity, id: string): Promise<Row | null> {
  // id::text so a malformed UUID for users just finds nothing instead of raising a cast error.
  const { rows } = await pool.query(`SELECT to_jsonb(t) AS row FROM ${TABLES[entity]} t WHERE t.id::text = $1`, [id]);
  return rows[0]?.row ?? null;
}

/** Field-level diff of two raw rows. Either side may be null (create / delete). */
export function diffRows(before: Row | null, after: Row | null): AuditChanges {
  const changes: AuditChanges = {};
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const key of keys) {
    const from = before?.[key] ?? null;
    const to = after?.[key] ?? null;
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    if (key === 'password_hash') {
      if (before && after) changes.password = { from: null, to: '(changed)' };
      continue;
    }
    if (OMIT.has(key)) continue;
    changes[key] = { from, to };
  }
  return changes;
}

export async function recordAudit(entry: {
  entityType: AuditEntity;
  entityId: string;
  action: AuditAction;
  actor: AuditActor | null;
  changes: AuditChanges;
}): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO audit_logs (entity_type, entity_id, action, actor_user_id, actor_name, actor_role, changes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        entry.entityType,
        entry.entityId,
        entry.action,
        entry.actor?.id ?? null,
        entry.actor?.name ?? 'System',
        entry.actor?.role ?? null,
        JSON.stringify(entry.changes),
      ],
    );
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[audit] could not record ${entry.action} on ${entry.entityType} ${entry.entityId}:`, (err as Error).message);
  }
}

/**
 * Runs `mutate` and records what it changed.
 * - `entityId` is the id of an existing entity, or null for a create (then `idOf` reads it from the result).
 * - An update that changed nothing is not recorded.
 */
export async function audited<T>(
  opts: {
    entityType: AuditEntity;
    action: AuditAction;
    actor: AuditActor | null;
    entityId: string | null;
    idOf?: (result: T) => string;
  },
  mutate: () => Promise<T>,
): Promise<T> {
  const before = opts.entityId ? await snapshot(opts.entityType, opts.entityId) : null;
  const result = await mutate();
  const id = opts.entityId ?? opts.idOf?.(result);
  if (!id) return result;
  const after = await snapshot(opts.entityType, id);
  const changes = diffRows(before, after);
  if (Object.keys(changes).length === 0 && opts.action !== 'delete') return result;
  await recordAudit({ entityType: opts.entityType, entityId: id, action: opts.action, actor: opts.actor, changes });
  return result;
}

// ---------- reading ----------

export interface AuditLogEntry {
  id: number;
  entityType: AuditEntity;
  entityId: string;
  action: AuditAction;
  actorUserId: string | null;
  actorName: string;
  actorRole: UserRole | null;
  changes: AuditChanges;
  createdAt: string;
}

export interface AuditFilters {
  entityType?: AuditEntity;
  entityId?: string;
  /** Partial, case-insensitive match on the entity id. */
  q?: string;
  action?: string;
  actorUserId?: string;
  from?: string; // YYYY-MM-DD, inclusive
  to?: string; // YYYY-MM-DD, inclusive
}

export const AUDIT_SORTS: Record<string, string> = {
  createdAt: 'a.created_at',
  entityType: 'a.entity_type',
  action: 'a.action',
  actor: 'a.actor_name',
};
export const AUDIT_SORT_DEFAULTS = { sortBy: 'createdAt', sortDir: 'desc' as const, tieBreaker: 'a.id' };

function mapRow(r: any): AuditLogEntry {
  return {
    id: Number(r.id),
    entityType: r.entity_type,
    entityId: r.entity_id,
    action: r.action,
    actorUserId: r.actor_user_id,
    actorName: r.actor_name,
    actorRole: r.actor_role,
    changes: r.changes ?? {},
    createdAt: new Date(r.created_at).toISOString(),
  };
}

export async function getAuditLogsPage(filters: AuditFilters, list: ListQuery): Promise<Paged<AuditLogEntry>> {
  const where: string[] = [];
  const values: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    values.push(value);
    where.push(sql.replace('?', `$${values.length}`));
  };
  if (filters.entityType) add('a.entity_type = ?', filters.entityType);
  if (filters.entityId) add('a.entity_id = ?', filters.entityId);
  if (filters.q) add('a.entity_id ILIKE ?', `%${filters.q}%`);
  if (filters.action) add('a.action = ?', filters.action);
  if (filters.actorUserId) add('a.actor_user_id::text = ?', filters.actorUserId);
  if (filters.from) add('a.created_at >= ?::date', filters.from);
  if (filters.to) add(`a.created_at < (?::date + interval '1 day')`, filters.to);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [count, rows] = await Promise.all([
    pool.query(`SELECT count(*)::int AS n FROM audit_logs a ${whereSql}`, values),
    pool.query(`SELECT a.* FROM audit_logs a ${whereSql} ORDER BY ${list.orderSql} ${list.limitSql}`, values),
  ]);
  return paged(rows.rows.map(mapRow), count.rows[0].n, list);
}
