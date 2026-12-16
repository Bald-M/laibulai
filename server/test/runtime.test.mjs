import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../src/app.ts'
import { openDatabase } from '../src/db.ts'

function temporaryDirectory(t) {
  const directory = mkdtempSync(join(tmpdir(), 'runtime-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return directory
}

test('初始化数据库版本为 1，重开不降低较高版本', t => {
  const directory = temporaryDirectory(t)
  const db = openDatabase(directory)
  t.after(() => { if (db.isOpen) db.close() })
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1)
  db.exec('PRAGMA user_version = 2')
  db.close()
  const reopened = openDatabase(directory)
  t.after(() => reopened.close())
  assert.equal(reopened.prepare('PRAGMA user_version').get().user_version, 2)
})

test('仅新建数据目录设置私有权限', { skip: process.platform === 'win32' }, t => {
  const directory = join(temporaryDirectory(t), 'new')
  openDatabase(directory).close()
  assert.equal(statSync(directory).mode & 0o777, 0o700)
  chmodSync(directory, 0o750)
  openDatabase(directory).close()
  assert.equal(statSync(directory).mode & 0o777, 0o750)
})

test('点目录中的活动页能回退到首页，缺少首页和错误编码不暴露路径', async t => {
  const root = join(temporaryDirectory(t), '.project')
  const db = openDatabase(join(root, 'data'))
  const server = createApp(db, join(root, 'web/dist')).listen(0, '127.0.0.1')
  t.after(() => { server.close(); db.close() })
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  for (const [path, status] of [['/e/example', 404], ['/e/%zz', 400]]) {
    const response = await fetch(base + path)
    assert.equal(response.status, status)
    assert.equal(await response.text(), '')
  }
  mkdirSync(join(root, 'web/dist'), { recursive: true })
  writeFileSync(join(root, 'web/dist/index.html'), 'home')
  const response = await fetch(base + '/e/example')
  assert.equal(response.status, 200)
  assert.equal(await response.text(), 'home')
})
