import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createApp } from '../src/app.ts'
import { openDatabase } from '../src/db.ts'

function temporaryDirectory(t) {
  const directory = mkdtempSync(join(tmpdir(), 'runtime-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  return directory
}

test('新库直接使用版本 2，无物理外键，重开保持版本', t => {
  const directory = temporaryDirectory(t)
  const db = openDatabase(directory)
  t.after(() => { if (db.isOpen) db.close() })
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_list(registrations)').all(), [])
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

function runNode(cwd, args, env) {
  const result = spawnSync(process.execPath, ['--no-warnings', ...args], {
    cwd, env, encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL',
  })
  if (result.error) throw result.error
  return result
}

test('端口被占用时启动进程报告 EADDRINUSE 并退出 1', async t => {
  const directory = temporaryDirectory(t)
  const blocker = createServer().listen(0, '0.0.0.0')
  await once(blocker, 'listening')
  try {
    const main = fileURLToPath(new URL('../src/main.ts', import.meta.url))
    const result = runNode(directory, [main], {
      ...process.env, DATA_DIR: directory, PORT: String(blocker.address().port),
    })
    assert.equal(result.status, 1)
    assert.match(result.stderr, /EADDRINUSE/)
  } finally {
    blocker.close()
    await once(blocker, 'close')
  }
})

test('未设置 DATA_DIR 时数据库位于模块对应的项目目录，与启动目录无关', t => {
  const root = temporaryDirectory(t)
  const project = join(root, 'project')
  const cwd = join(root, 'other', 'cwd')
  mkdirSync(cwd, { recursive: true })
  for (const path of ['server/src/db.ts', 'shared/contract.ts']) {
    const target = join(project, path)
    mkdirSync(dirname(target), { recursive: true })
    copyFileSync(new URL('../../' + path, import.meta.url), target)
  }
  const env = { ...process.env }
  delete env.DATA_DIR
  const result = runNode(cwd, ['--input-type=module', '-e',
    "import { openDatabase } from '../../project/server/src/db.ts'; openDatabase().close()"], env)
  assert.equal(result.status, 0, result.stderr)
  assert.ok(statSync(join(project, 'data/laibulai.db')).isFile())
  assert.equal(existsSync(join(root, 'other/data')), false)
})

test('非 API 页面 500 记录错误对象，响应不含错误详情', t => {
  const directory = temporaryDirectory(t)
  // 首页指向自身，读取时稳定触发 ELOOP，无需修改文件权限。
  symlinkSync('index.html', join(directory, 'index.html'))
  const appUrl = new URL('../src/app.ts', import.meta.url)
  const result = runNode(directory, ['--input-type=module', '-e', `
    import { createApp } from ${JSON.stringify(appUrl.href)}
    import { DatabaseSync } from 'node:sqlite'
    import { once } from 'node:events'
    import assert from 'node:assert/strict'
    const db = new DatabaseSync(':memory:')
    const server = createApp(db, process.cwd()).listen(0, '127.0.0.1')
    await once(server, 'listening')
    const log = console.error
    console.error = error => {
      assert.ok(error instanceof Error)
      log(error)
    }
    try {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/e/example')
      assert.equal(response.status, 500)
      assert.equal(await response.text(), '')
    } finally {
      server.close()
      db.close()
    }
  `], process.env)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stderr, /ELOOP/)
})
