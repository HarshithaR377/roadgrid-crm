import bcrypt from 'bcryptjs';
import { pool } from '../config/db';
import { ApiError } from '../utils/ApiError';
import { signToken } from '../middleware/auth';
import type { AuthUser, UserRole } from '../types';

export async function login(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const { rows } = await pool.query(
    `SELECT id, name, email, password_hash, role, engineer_id, is_active FROM users WHERE email = $1`,
    [email.toLowerCase()],
  );
  const row = rows[0];
  if (!row || !row.is_active) throw ApiError.unauthorized('Invalid email or password');

  const valid = await bcrypt.compare(password, row.password_hash);
  if (!valid) throw ApiError.unauthorized('Invalid email or password');

  const user: AuthUser = { id: row.id, name: row.name, email: row.email, role: row.role, engineerId: row.engineer_id };
  return { token: signToken(user), user };
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  engineerId?: string | null;
}

export async function register(input: RegisterInput): Promise<AuthUser> {
  const existing = await pool.query(`SELECT id FROM users WHERE email = $1`, [input.email.toLowerCase()]);
  if (existing.rows[0]) throw ApiError.badRequest('A user with this email already exists');

  const passwordHash = await bcrypt.hash(input.password, 10);
  const { rows } = await pool.query(
    `INSERT INTO users (name, email, password_hash, role, engineer_id) VALUES ($1,$2,$3,$4,$5)
     RETURNING id, name, email, role, engineer_id`,
    [input.name, input.email.toLowerCase(), passwordHash, input.role, input.engineerId ?? null],
  );
  const row = rows[0];
  return { id: row.id, name: row.name, email: row.email, role: row.role, engineerId: row.engineer_id };
}

export async function getMe(userId: string): Promise<AuthUser> {
  const { rows } = await pool.query(`SELECT id, name, email, role, engineer_id FROM users WHERE id = $1`, [userId]);
  if (!rows[0]) throw ApiError.notFound('User not found');
  const row = rows[0];
  return { id: row.id, name: row.name, email: row.email, role: row.role, engineerId: row.engineer_id };
}
