import fs from 'fs';
import path from 'path';
import { pool } from '../config/db';

async function migrate() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');

  console.log('Running schema.sql against', process.env.DATABASE_URL?.replace(/:[^:@]+@/, ':****@'));
  const client = await pool.connect();
  try {
    await client.query(sql);
    console.log('✔ Schema applied successfully.');
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error('✘ Migration failed:', err.message);
  process.exit(1);
});
