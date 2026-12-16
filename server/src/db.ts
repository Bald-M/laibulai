import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { LIMITS } from '../../shared/contract.ts'

const CREATE_EVENTS = `
    CREATE TABLE events (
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
`

function registrationTable(name: 'registrations' | 'registrations_v2') {
  return `
    CREATE TABLE ${name} (
      id TEXT PRIMARY KEY,
      event_id INTEGER NOT NULL,
      nickname TEXT NOT NULL,
      phone TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(event_id, nickname)
    ) STRICT;
  `
}

// 主连接已持有写锁。另一连接读取同一份已提交数据，包含尚未写回主文件的 WAL。
function backupVersionOne(path: string, directory: string) {
  // 写锁保证没有其他迁移正在生成备份。只清理上次中断留下的普通文件。
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isFile() && /^laibulai-v1-.+\.db\.partial(?:-wal|-shm|-journal)?$/.test(entry.name)) {
      fs.unlinkSync(join(directory, entry.name))
    }
  }
  const destination = join(directory, `laibulai-v1-${randomUUID()}.db`)
  const temporary = destination + '.partial'
  const reader = new DatabaseSync(path, { readOnly: true, timeout: 5000 })
  try {
    const file = fs.openSync(temporary, 'wx', 0o600)
    try {
      reader.prepare('VACUUM INTO ?').run(temporary)
      fs.fsyncSync(file)
      // 同目录硬链接只发布完整文件，目标已存在时不会覆盖。
      fs.linkSync(temporary, destination)
      if (process.platform !== 'win32') {
        const parent = fs.openSync(directory, 'r')
        try {
          fs.fsyncSync(parent)
        } finally {
          fs.closeSync(parent)
        }
      }
    } finally {
      fs.closeSync(file)
      fs.unlinkSync(temporary)
    }
  } finally {
    reader.close()
  }
}

function migrateVersionOne(db: DatabaseSync) {
  // 唯一约束的索引随建表恢复，另存显式创建的索引。
  const indexes = db.prepare(`SELECT sql FROM sqlite_schema
    WHERE type = 'index' AND tbl_name = 'registrations' AND sql IS NOT NULL`).all()
  db.exec(`
    ${registrationTable('registrations_v2')}
    INSERT INTO registrations_v2 (rowid, id, event_id, nickname, phone, token_hash, created_at)
      SELECT rowid, id, event_id, nickname, phone, token_hash, created_at FROM registrations;
    DROP TABLE registrations;
    ALTER TABLE registrations_v2 RENAME TO registrations;
  `)
  for (const index of indexes) db.prepare(String(index.sql)).run()
}

function supportedVersion(db: DatabaseSync) {
  const version = db.prepare('PRAGMA user_version').get()?.user_version
  if (version !== 0 && version !== 1 && version !== 2) {
    throw new Error(`不支持数据库版本 ${version}，当前最高支持版本 2，请检查程序版本`)
  }
  if (version === 0 && db.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()) {
    throw new Error('数据库版本 0 但已有对象，拒绝初始化')
  }
  if (version === 1 && db.prepare(`SELECT 1 FROM sqlite_schema
    WHERE type = 'trigger' AND tbl_name = 'registrations' COLLATE NOCASE LIMIT 1`).get()) {
    throw new Error('registrations 表存在自定义触发器，拒绝迁移，请先核查触发器')
  }
  return version
}

export function openDatabase(directory = process.env.DATA_DIR || fileURLToPath(new URL('../../data', import.meta.url))) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 })
  const path = join(directory, 'laibulai.db')
  // 读写连接关闭时可能把 WAL 写回主文件。先在同一只读快照检查版本和对象，拿锁后再复查。
  if (fs.existsSync(path)) {
    const reader = new DatabaseSync(path, { readOnly: true, timeout: 5000 })
    try {
      transaction(reader, () => supportedVersion(reader), 'read')
    } finally {
      reader.close()
    }
  }
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA busy_timeout = 5000')
    transaction(db, () => {
      const version = supportedVersion(db)
      if (version === 2) return
      if (version === 0) {
        db.exec(CREATE_EVENTS)
        db.exec(registrationTable('registrations'))
      } else {
        backupVersionOne(path, directory)
        migrateVersionOne(db)
      }
      db.exec('PRAGMA user_version = 2')
    })
    db.exec('PRAGMA journal_mode = WAL')
    return db
  } catch (error) {
    db.close()
    throw error
  }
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
