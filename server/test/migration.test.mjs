import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openDatabase } from '../src/db.ts'
import { getEvent } from '../src/events.ts'
import { hash, newToken } from '../src/tokens.ts'

function fixture(t) {
  const directory = fs.mkdtempSync(join(tmpdir(), 'migration-'))
  const path = join(directory, 'laibulai.db')
  const db = new DatabaseSync(path)
  t.after(() => {
    if (db.isOpen) db.close()
    fs.rmSync(directory, { recursive: true, force: true })
  })
  return { directory, path, db }
}

function versionOne(t) {
  const files = fixture(t)
  const { db } = files
  // 固定旧版真实结构，避免新版建表逻辑变化影响迁移测试。
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA wal_autocheckpoint = 0;
    PRAGMA user_version = 1;
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      start_at INTEGER NOT NULL,
      location TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 99),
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
    CREATE INDEX registration_time ON registrations(created_at);
    PRAGMA wal_checkpoint(TRUNCATE);
  `)
  const tokens = { organizer: newToken(), registration: newToken() }
  db.prepare("INSERT INTO events VALUES (7, 'example', '茶会', 4102444800000, '月球', 3, '', ?, 1)")
    .run(hash(tokens.organizer))
  db.prepare(`INSERT INTO registrations (rowid, id, event_id, nickname, phone, token_hash, created_at)
    VALUES (9, 'zzzzzzzzzz', 7, '星星', '13800000001', ?, 2),
           (23, 'aaaaaaaaaa', 7, '月亮', '13800000002', ?, 2)`).run(hash(newToken()), hash(tokens.registration))
  return { ...files, tokens }
}

function snapshot(db) {
  return {
    version: db.prepare('PRAGMA user_version').get().user_version,
    schema: db.prepare('SELECT type, name, sql FROM sqlite_schema ORDER BY name').all(),
    foreignKeys: db.prepare('PRAGMA foreign_key_list(registrations)').all(),
    events: db.prepare('SELECT * FROM events ORDER BY id').all(),
    rows: db.prepare('SELECT rowid, * FROM registrations ORDER BY created_at, rowid').all(),
  }
}

function readSnapshot(path) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    return snapshot(db)
  } finally {
    db.close()
  }
}

function backups(directory) {
  return fs.readdirSync(directory).filter(name => name.startsWith('laibulai-v1-') && name.endsWith('.db'))
}

test('迁移包含 WAL 中的报名，保留同毫秒顺序、凭证、索引和独立备份，重开不重复迁移', t => {
  const { directory, path, db, tokens } = versionOne(t)
  const before = snapshot(db)
  assert.equal(before.foreignKeys.length, 1)
  assert.ok(fs.statSync(path + '-wal').size > 0)
  const event = getEvent(db, 'example', tokens)
  const migrated = openDatabase(directory)
  t.after(() => migrated.close())
  const after = snapshot(migrated)
  assert.equal(after.version, 2)
  assert.deepEqual(after.foreignKeys, [])
  assert.deepEqual(after.events, before.events)
  assert.deepEqual(after.rows, before.rows)
  const unchanged = schema => schema.filter(row => row.name !== 'registrations')
  assert.deepEqual(unchanged(after.schema), unchanged(before.schema))
  assert.deepEqual(getEvent(migrated, 'example', tokens), event)
  assert.throws(() => migrated.exec("UPDATE registrations SET nickname = '星星'"), /UNIQUE/)
  assert.throws(() => migrated.exec('UPDATE registrations SET token_hash = (SELECT token_hash FROM registrations LIMIT 1)'), /UNIQUE/)
  const copies = backups(directory)
  assert.equal(copies.length, 1)
  const restored = join(directory, 'restored.db')
  fs.copyFileSync(join(directory, copies[0]), restored)
  assert.deepEqual(readSnapshot(restored), before)
  openDatabase(directory).close()
  assert.deepEqual(backups(directory), copies)
  assert.deepEqual(readSnapshot(path), after)
})

test('备份同步失败时拒绝迁移，不留下假备份', t => {
  const { db, directory, path } = versionOne(t)
  const before = snapshot(db)
  db.close()
  t.mock.method(fs, 'fsyncSync', () => { throw new Error('disk full') })
  assert.throws(() => openDatabase(directory), /disk full/)
  assert.deepEqual(readSnapshot(path), before)
  assert.deepEqual(backups(directory), [])
})

test('删旧表后视图失效导致改名失败，重新打开仍是完整 v1，再试不覆盖备份', t => {
  const { db, directory, path } = versionOne(t)
  db.exec('CREATE VIEW roster AS SELECT nickname FROM registrations')
  const before = snapshot(db)
  db.close()
  assert.throws(() => openDatabase(directory), /roster/)
  assert.deepEqual(readSnapshot(path), before)
  const copies = backups(directory)
  assert.equal(copies.length, 1)
  const retry = new DatabaseSync(path)
  retry.exec('DROP VIEW roster')
  retry.close()
  openDatabase(directory).close()
  assert.equal(backups(directory).length, 2)
  assert.deepEqual(readSnapshot(join(directory, copies[0])), before)
})

for (const version of [0, 3]) {
  test(`拒绝写入已有内容的版本 ${version} 库，保留原文件和日志模式`, t => {
    const { db, directory, path } = fixture(t)
    db.exec('CREATE TABLE untouched (id INTEGER PRIMARY KEY)')
    if (version === 3) db.exec('PRAGMA user_version = 3')
    db.close()
    const original = fs.readFileSync(path)
    assert.throws(() => openDatabase(directory), version === 3 ? /版本 3.*2/ : /版本 0/)
    assert.deepEqual(fs.readFileSync(path), original)
    assert.deepEqual(fs.readdirSync(directory), ['laibulai.db'])
  })
}

for (const [title, sql, expected] of [
  ['超前版本仅在 WAL 中时拒绝启动，主文件和 WAL 不变', 'PRAGMA user_version = 3', /版本 3.*2/],
  ['版本 0 的表仅在 WAL 中时拒绝启动，主文件和 WAL 不变', 'CREATE TABLE untouched (id INTEGER)', /版本 0/],
]) {
  test(title, t => {
    const { db, directory, path } = fixture(t)
    db.exec('PRAGMA journal_mode = WAL')
    db.exec(sql)
    assert.ok(fs.statSync(path + '-wal').size > 0)
    const target = join(directory, 'offline')
    fs.mkdirSync(target)
    const copy = join(target, 'laibulai.db')
    fs.copyFileSync(path, copy)
    fs.copyFileSync(path + '-wal', copy + '-wal')
    assert.throws(() => openDatabase(target), expected)
    for (const suffix of ['', '-wal']) {
      assert.deepEqual(fs.readFileSync(copy + suffix), fs.readFileSync(path + suffix))
    }
  })
}

test('报名表有触发器时明确拒绝迁移，保留完整旧库和触发器', t => {
  const { directory, db, path } = versionOne(t)
  db.exec("CREATE TRIGGER custom BEFORE DELETE ON Registrations BEGIN SELECT RAISE(ABORT, 'stop'); END")
  const before = snapshot(db)
  db.close()
  assert.throws(() => openDatabase(directory), /registrations.*触发器/)
  assert.deepEqual(readSnapshot(path), before)
  assert.deepEqual(backups(directory), [])
})

test('其他表上的触发器引用报名表时，改名失败回滚并保留迁移前备份', t => {
  const { directory, db, path } = versionOne(t)
  db.exec(`CREATE TRIGGER check_roster AFTER INSERT ON events
    BEGIN SELECT count(*) FROM registrations; END`)
  const before = snapshot(db)
  db.close()
  assert.throws(() => openDatabase(directory), /check_roster/)
  assert.deepEqual(readSnapshot(path), before)
  const copies = backups(directory)
  assert.equal(copies.length, 1)
  assert.deepEqual(readSnapshot(join(directory, copies[0])), before)
})

for (const [title, setup, change, expected] of [
  ['版本 0 新增表', fixture, 'CREATE TABLE untouched (id INTEGER)', /版本 0.*已有对象/],
  ['版本 1 新增报名表触发器', versionOne,
    'CREATE TRIGGER custom AFTER INSERT ON registrations BEGIN SELECT 1; END', /registrations.*触发器/],
]) {
  test(`预检后其他连接为${title}，取得写锁后仍须拒绝且不备份`, t => {
    const { directory, db } = setup(t)
    const exec = DatabaseSync.prototype.exec
    const state = () => ({
      version: db.prepare('PRAGMA user_version').get().user_version,
      schema: db.prepare('SELECT name, sql FROM sqlite_schema ORDER BY name').all(),
    })
    // 在只读预检结束、写事务开始前，让另一连接提交结构变更，不靠延时碰运气。
    let afterChange
    t.mock.method(DatabaseSync.prototype, 'exec', function (sql) {
      if (sql === 'BEGIN IMMEDIATE' && !afterChange) {
        exec.call(db, change)
        afterChange = state()
      }
      return exec.call(this, sql)
    })
    assert.throws(() => openDatabase(directory), expected)
    assert.ok(afterChange)
    assert.deepEqual(state(), afterChange)
    assert.deepEqual(backups(directory), [])
  })
}

test('预检和备份读取均允许等待写锁释放', t => {
  const { directory, db } = versionOne(t)
  db.close()
  const prepare = DatabaseSync.prototype.prepare
  const timeouts = []
  t.mock.method(DatabaseSync.prototype, 'prepare', function (sql) {
    if ((!timeouts.length && /^PRAGMA user_version/i.test(sql)) || /^VACUUM INTO/i.test(sql)) {
      timeouts.push(prepare.call(this, 'PRAGMA busy_timeout').get().timeout)
    }
    return prepare.call(this, sql)
  })
  openDatabase(directory).close()
  assert.deepEqual(timeouts, [5000, 5000])
})

test('预检读到版本 0 后其他连接完成初始化，拿锁后按新版本打开', t => {
  const { directory, db } = fixture(t)
  db.exec('PRAGMA journal_mode = WAL')
  db.close()
  const prepare = DatabaseSync.prototype.prepare
  let initialized = false
  t.mock.method(DatabaseSync.prototype, 'prepare', function (sql) {
    const statement = prepare.call(this, sql)
    if (!initialized && /^PRAGMA user_version/i.test(sql)) {
      const get = statement.get.bind(statement)
      t.mock.method(statement, 'get', () => {
        const result = get()
        assert.ok(this.isTransaction)
        assert.equal(result.user_version, 0)
        initialized = true
        openDatabase(directory).close()
        return result
      })
    }
    return statement
  })
  const opened = openDatabase(directory)
  t.after(() => opened.close())
  assert.ok(initialized)
  assert.equal(snapshot(opened).version, 2)
})

test('仅迁移 v1 时清理本目录的未完成备份和旁文件，保留完整备份和无关文件', t => {
  const { directory, db } = versionOne(t)
  db.close()
  const partial = 'laibulai-v1-old.db.partial'
  const stale = ['', '-wal', '-shm', '-journal'].map(suffix => partial + suffix)
  const nested = 'laibulai-v1-folder.db.partial'
  fs.mkdirSync(join(directory, nested))
  const keep = ['laibulai-v1-old.db', 'other.db.partial', 'laibulai-v2-old.db.partial',
    partial + '.notes', partial + '-wal.bak', partial + '-shm2', partial + '-journal.old',
    'laibulai-v1-old.db.notes', join(nested, partial)]
  for (const name of [...stale, ...keep]) fs.writeFileSync(join(directory, name), name)
  openDatabase(directory).close()
  for (const name of stale) assert.equal(fs.existsSync(join(directory, name)), false, name)
  const files = fs.readdirSync(directory, { withFileTypes: true })
  assert.deepEqual(files.filter(entry => entry.isFile() && entry.name.includes('.partial') && !keep.includes(entry.name)), [])
  for (const name of keep) assert.equal(fs.readFileSync(join(directory, name), 'utf8'), name)
  const copies = backups(directory).filter(name => name !== 'laibulai-v1-old.db')
  assert.equal(copies.length, 1)
  if (process.platform !== 'win32') assert.equal(fs.statSync(join(directory, copies[0])).mode & 0o7777, 0o600)
  fs.writeFileSync(join(directory, partial), 'keep')
  openDatabase(directory).close()
  assert.equal(fs.readFileSync(join(directory, partial), 'utf8'), 'keep')
})

test('COMMIT 前表和版本已在同一事务升至 v2，失败后独立重开仍是完整 v1', t => {
  const { directory, db, path } = versionOne(t)
  const before = snapshot(db)
  db.close()
  const exec = DatabaseSync.prototype.exec
  const failure = new Error('模拟提交失败')
  let writer
  t.mock.method(DatabaseSync.prototype, 'exec', function (sql) {
    if (sql === 'BEGIN IMMEDIATE') writer = this
    if (sql === 'COMMIT' && this === writer) {
      assert.equal(this.isTransaction, true)
      const pending = snapshot(this)
      assert.equal(pending.version, 2)
      assert.deepEqual(pending.foreignKeys, [])
      assert.deepEqual(pending.rows, before.rows)
      throw failure
    }
    return exec.call(this, sql)
  })
  assert.throws(() => openDatabase(directory), error => error === failure)
  assert.deepEqual(readSnapshot(path), before)
})
