import pg from 'pg'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const { Pool } = pg
const localDir = join(process.cwd(), 'data')
const localFile = join(localDir, 'users.json')

mkdirSync(localDir, { recursive: true })

if (!existsSync(localFile)) {
  writeFileSync(localFile, '{"users":[]}', { mode: 0o600 })
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL || undefined,
  ssl: process.env.DATABASE_URL
    ? { rejectUnauthorized: false }
    : undefined,
  max: 5,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000
})

export async function initDatabase() {
  if (!process.env.DATABASE_URL) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('DATABASE_URL obrigatória em produção.')
    }
    console.log('[FTube] Usando banco local durante desenvolvimento.')
    return
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ftube_app_state (
      id SMALLINT PRIMARY KEY CHECK (id = 1),
      data JSONB NOT NULL DEFAULT '{"users":[]}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)

  await pool.query(`
    INSERT INTO ftube_app_state (id, data)
    VALUES (1, '{"users":[]}'::jsonb)
    ON CONFLICT (id) DO NOTHING
  `)

  console.log('[FTube] Banco PostgreSQL conectado e preparado.')
}

export async function readDB() {
  if (!process.env.DATABASE_URL) {
    return JSON.parse(readFileSync(localFile, 'utf8'))
  }

  const result = await pool.query(
    'SELECT data FROM ftube_app_state WHERE id = 1'
  )
  return result.rows[0]?.data || { users: [] }
}

export async function saveDB(db) {
  if (!process.env.DATABASE_URL) {
    writeFileSync(localFile, JSON.stringify(db, null, 2), { mode: 0o600 })
    return
  }

  await pool.query(
    `UPDATE ftube_app_state
     SET data = $1::jsonb, updated_at = NOW()
     WHERE id = 1`,
    [JSON.stringify(db)]
  )
}
