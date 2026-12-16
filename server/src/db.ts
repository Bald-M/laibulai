import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { LIMITS } from '../../shared/contract.ts'

export function openDatabase(directory = process.env.DATA_DIR || fileURLToPath(new URL('../../data', import.meta.url))) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(directory, 'laibulai.db'))
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      start_at INTEGER NOT NULL,
      location TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK(capacity BETWEEN ${LIMITS.capacityMin} AND ${LIMITS.capacityMax}),
      description TEXT NOT NULL DEFAULT '',
      organizer_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY,
      event_id INTEGER NOT NULL REFERENCES events(id),
      nickname TEXT NOT NULL,
      phone TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(event_id, nickname)
    ) STRICT;
  `)
  if (db.prepare('PRAGMA user_version').get()?.user_version === 0) {
    db.exec('PRAGMA user_version = 1')
  }
  return db
}

// 只执行同步 SQL。读取也使用同一快照，避免重载示例时用旧凭证读到新名单。
export function transaction<T>(db: DatabaseSync, work: () => T, mode: 'read' | 'write' = 'write'): T {
  db.exec(mode === 'write' ? 'BEGIN IMMEDIATE' : 'BEGIN')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  }
}
