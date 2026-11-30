import { readFileSync, existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'

if (existsSync('.env')) {
  const env = readFileSync('.env', 'utf8')
  for (const line of env.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '')
    }
  }
}

const { initDatabase, readDB, saveDB, pool } = await import('./database.js')

try {
  await initDatabase()

  const source = JSON.parse(await readFile('data/users.json', 'utf8'))
  if (!Array.isArray(source.users)) {
    throw new Error('Formato inesperado em data/users.json')
  }

  const current = await readDB()
  if (!Array.isArray(current.users)) {
    throw new Error('Formato inesperado no banco Supabase.')
  }

  if (current.users.length > 0) {
    throw new Error('O Supabase já contém usuários. Migração interrompida para proteger os dados.')
  }

  await saveDB(source)
  const verified = await readDB()

  if (verified.users.length !== source.users.length) {
    throw new Error('A verificação após a migração não confirmou os dados.')
  }

  console.log('Migração concluída e verificada.')
  console.log(`Usuários migrados: ${verified.users.length}`)
} catch (error) {
  console.error('Falha na migração:', error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
