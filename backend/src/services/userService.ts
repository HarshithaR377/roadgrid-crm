import bcrypt from 'bcryptjs';
import { pool } from '../config/db';
import { ApiError } from '../utils/ApiError';
import type { UserRole } from '../types';

/** What the admin screen sees about a login. Never includes the password hash. */
export interface UserRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  engineerId: string | null;
  engineerName: string | null;
  isActive: boolean;
  createdAt: string;
}

const USER_SELECT = `
  SELECT u.id, u.name, u.email, u.role, u.engineer_id, e.name AS engineer_name, u.is_active, u.created_at
  FROM users u LEFT JOIN engineers e ON e.id = u.engineer_id
`;

function mapRow(row: any): UserRecord {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    engineerId: row.engineer_id,
    engineerName: row.engineer_name,
    isActive: row.is_active,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function getUsers(): Promise<UserRecord[]> {
  const { rows } = await pool.query(`${USER_SELECT} ORDER BY u.is_active DESC, u.name`);
  return rows.map(mapRow);
}

export async function getUserById(id: string): Promise<UserRecord> {
  const { rows } = await pool.query(`${USER_SELECT} WHERE u.id = $1`, [id]);
  if (!rows[0]) throw ApiError.notFound('User not found');
  return mapRow(rows[0]);
}

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  engineerId?: string | null;
}

export interface UpdateUserInput {
  name?: string;
  email?: string;
  role?: UserRole;
  engineerId?: string | null;
  /** Admin-set new password; hashed before storing. */
  password?: string;
  isActive?: boolean;
}

async function assertEmailFree(email: string, exceptId?: string) {
  const { rows } = await pool.query(`SELECT 1 FROM users WHERE email = $1 AND id IS DISTINCT FROM $2`, [email, exceptId ?? null]);
  if (rows[0]) throw ApiError.conflict('A user with this email already exists');
}

/** ENGINEER logins must point at exactly one engineer record, and each engineer can have only one login. */
async function resolveEngineerLink(role: UserRole, engineerId: string | null | undefined, exceptUserId?: string): Promise<string | null> {
  if (role !== 'ENGINEER') return null;
  if (!engineerId) throw ApiError.badRequest('Engineer logins must be linked to an engineer record');
  const eng = await pool.query(`SELECT 1 FROM engineers WHERE id = $1`, [engineerId]);
  if (!eng.rows[0]) throw ApiError.badRequest(`Engineer ${engineerId} does not exist`);
  const taken = await pool.query(`SELECT email FROM users WHERE engineer_id = $1 AND id IS DISTINCT FROM $2`, [engineerId, exceptUserId ?? null]);
  if (taken.rows[0]) throw ApiError.conflict(`Engineer ${engineerId} already has a login (${taken.rows[0].email})`);
  return engineerId;
}

/** Refuses changes that would leave the system with no active ADMIN able to manage users. */
async function assertNotLastAdmin(userId: string) {
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM users WHERE role = 'ADMIN' AND is_active AND id <> $1`,
    [userId],
  );
  if (rows[0].n === 0) throw ApiError.conflict('This is the last active admin. Make another user an admin first.');
}

export async function createUser(input: CreateUserInput): Promise<UserRecord> {
  const email = input.email.toLowerCase();
  await assertEmailFree(email);
  const engineerId = await resolveEngineerLink(input.role, input.engineerId);
  const passwordHash = await bcrypt.hash(input.password, 10);
  const { rows } = await pool.query(
    `INSERT INTO users (name, email, password_hash, role, engineer_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [input.name, email, passwordHash, input.role, engineerId],
  );
  return getUserById(rows[0].id);
}

export async function updateUser(id: string, patch: UpdateUserInput, actorId: string): Promise<UserRecord> {
  const current = await getUserById(id);
  const role = patch.role ?? current.role;

  if (id === actorId && patch.isActive === false) throw ApiError.badRequest('You cannot deactivate your own account');
  if (id === actorId && patch.role && patch.role !== 'ADMIN') throw ApiError.badRequest('You cannot remove your own admin role');
  const losesAdmin = current.role === 'ADMIN' && current.isActive && (role !== 'ADMIN' || patch.isActive === false);
  if (losesAdmin) await assertNotLastAdmin(id);

  const sets: string[] = [];
  const values: any[] = [];
  const set = (col: string, val: unknown) => {
    values.push(val);
    sets.push(`${col} = $${values.length}`);
  };

  if (patch.name !== undefined) set('name', patch.name);
  if (patch.email !== undefined) {
    const email = patch.email.toLowerCase();
    await assertEmailFree(email, id);
    set('email', email);
  }
  if (patch.role !== undefined || patch.engineerId !== undefined) {
    set('role', role);
    const engineerId = patch.engineerId !== undefined ? patch.engineerId : current.engineerId;
    set('engineer_id', await resolveEngineerLink(role, engineerId, id));
  }
  if (patch.password !== undefined) {
    set('password_hash', await bcrypt.hash(patch.password, 10));
    set('password_changed_at', new Date()); // signs the user out everywhere (see requireAuth)
  }
  if (patch.isActive !== undefined) set('is_active', patch.isActive);

  if (sets.length) {
    values.push(id);
    await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = $${values.length}`, values);
  }
  return getUserById(id);
}

/**
 * "Deleting" a user deactivates the login instead of removing the row: user ids are kept on
 * ticket assignments and uploaded attachments, and a deactivated user can be reactivated later.
 * requireAuth re-checks is_active on every request, so existing tokens stop working immediately.
 */
export async function deactivateUser(id: string, actorId: string): Promise<UserRecord> {
  return updateUser(id, { isActive: false }, actorId);
}
