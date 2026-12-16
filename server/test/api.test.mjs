import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createApp } from '../src/app.ts'
import { openDatabase } from '../src/db.ts'

const valid = { title: '星际茶会', startAt: '2099-01-01T00:00:00Z', location: '月球', capacity: 8 }
const guest = { nickname: '土豆', phone: '13800000001' }
const organizer = token => ({ 'X-Organizer-Token': token })
const member = token => ({ 'X-Registration-Token': token })

async function fixture(t, directory = mkdtempSync(join(tmpdir(), 'events-'))) {
  const db = openDatabase(directory)
  const server = createApp(db).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/api'
  t.after(() => {
    server.close()
    if (db.isOpen) db.close()
    rmSync(directory, { recursive: true, force: true })
  })

  async function request(path, status, options = {}) {
    const response = await fetch(base + path, options)
    if (Array.isArray(status)) assert.ok(status.includes(response.status))
    else assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    if (status === 204) return assert.equal(await response.text(), '')
    const body = await response.json()
    return Array.isArray(status) ? { status: response.status, body } : body
  }
  const post = (path, data, status) => request(path, status, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
  return {
    db, directory, request,
    create: (data = {}, status = 201) => post('/events', { ...valid, ...data }, status),
    read: (slug, headers = {}, status = 200) => request('/events/' + slug, status, { headers }),
    register: (slug, data = guest, status = 201) => post('/events/' + slug + '/registrations', data, status),
    remove: (slug, id, headers = {}, status = 204) =>
      request('/events/' + slug + '/registrations/' + id, status, { method: 'DELETE', headers }),
  }
}

function failure(result, code, fields) {
  if (code === 'VALIDATION_FAILED') {
    assert.ok(Object.keys(result.error.fields).length > 0)
    assert.deepEqual(result, { error: { code, fields } })
  } else {
    assert.deepEqual(result, { error: { code } })
  }
}

test('建活动去空白、按码点计数、忽略额外字段，返回发起人视角', async t => {
  const { create, read } = await fixture(t)
  const title = '🌙'.repeat(30)
  const { slug, organizerToken, event } = await create({
    title: ' ' + title, location: ' 月球 ', description: ' 茶点 ', ignored: true, capacity: 99,
  })
  assert.match(slug, /^[\w-]{10}$/)
  assert.match(organizerToken, /^[\w-]{43}$/)
  assert.deepEqual(event, {
    slug, title, location: '月球', description: '茶点', capacity: 99,
    startAt: '2099-01-01T00:00:00.000Z', registeredCount: 0, started: false,
    registrations: [], viewer: { isOrganizer: true, registrationId: null },
  })
  assert.deepEqual(await read(slug, organizer(organizerToken)), event)
  assert.equal((await create({ description: null })).event.description, '')
})

test('建活动先判类型，格式错误一次返回，拒绝不存在的日期和非 UTC 时间', async t => {
  const { create } = await fixture(t)
  for (const data of [{ capacity: '8', title: '' }, { startAt: 1 }, { description: [] }, { location: false }, { title: {} }]) {
    failure(await create(data, 400), 'BAD_REQUEST')
  }
  failure(await create({ title: ' ', location: null, startAt: '', capacity: null }, 400), 'VALIDATION_FAILED', {
    title: 'TITLE_REQUIRED', location: 'LOCATION_REQUIRED', startAt: 'START_AT_REQUIRED', capacity: 'CAPACITY_NOT_INTEGER',
  })
  failure(await create({
    title: '星'.repeat(31), location: '星'.repeat(41), description: '星'.repeat(201),
    startAt: '2000-01-01T00:00:00.000Z', capacity: 1.5,
  }, 400), 'VALIDATION_FAILED', {
    title: 'TITLE_TOO_LONG', location: 'LOCATION_TOO_LONG', description: 'DESCRIPTION_TOO_LONG',
    startAt: 'START_AT_NOT_FUTURE', capacity: 'CAPACITY_NOT_INTEGER',
  })
  for (const capacity of [0, 100]) {
    failure(await create({ capacity }, 400), 'VALIDATION_FAILED', { capacity: 'CAPACITY_OUT_OF_RANGE' })
  }
  for (const startAt of ['2099-02-29T00:00:00Z', '2099-01-01', '2099-01-01T00:00:00',
    '2099-01-01T00:00:00+08:00', '2099-01-01T24:00:00Z', '2099-01-01T00:00:00.1Z']) {
    failure(await create({ startAt }, 400), 'VALIDATION_FAILED', { startAt: 'START_AT_INVALID' })
  }
})

test('请求解析先于查活动，未知路由和活动不存在分别处理', async t => {
  const { request, read, register, remove } = await fixture(t)
  for (const body of ['{', '[]', 'null', '1', '""', '', Buffer.from('{}')]) {
    const headers = typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}
    failure(await request('/events', 400, { method: 'POST', body, headers }), 'BAD_REQUEST')
    failure(await request('/events/missing/registrations', 400, { method: 'POST', body, headers }), 'BAD_REQUEST')
  }
  failure(await request('/missing', 404), 'NOT_FOUND')
  failure(await read('missing', {}, 404), 'EVENT_NOT_FOUND')
  failure(await register('missing', { phone: [] }, 404), 'EVENT_NOT_FOUND')
  failure(await register('missing', { ...guest, nickname: '\u0000' }, 404), 'EVENT_NOT_FOUND')
  failure(await remove('missing', 'absent', {}, 404), 'EVENT_NOT_FOUND')
})

test('昵称追加 NUL 和后缀不能创建显示同名的第二条报名', async t => {
  const { create, register, read } = await fixture(t)
  const { slug } = await create()
  const { registration } = await register(slug, guest)
  failure(await register(slug, { ...guest, nickname: '土豆\u0000x' }, 400), 'BAD_REQUEST')
  assert.deepEqual((await read(slug)).registrations, [registration])
})

test('仅含 NUL 的昵称不能写入名单', async t => {
  const { create, register, read } = await fixture(t)
  const { slug } = await create()
  failure(await register(slug, { ...guest, nickname: '\u0000' }, 400), 'BAD_REQUEST')
  assert.deepEqual((await read(slug)).registrations, [])
})

test('仅含 NUL 的活动名称不能写入数据库', async t => {
  const { create, db } = await fixture(t)
  failure(await create({ title: '\u0000' }, 400), 'BAD_REQUEST')
  assert.equal(db.prepare('SELECT count(*) AS n FROM events').get().n, 0)
})

test('孤立代理项替换为 U+FFFD，汉字和合法代理对在写入和读取时保持一致', async t => {
  const { create, register, read } = await fixture(t)
  const { slug, event } = await create({ title: '星\ud800🌙' })
  assert.equal(event.title, '星\ufffd🌙')
  const { registration } = await register(slug, { ...guest, nickname: '🌙\udc00星' })
  assert.equal(registration.nickname, '🌙\ufffd星')
  const saved = await read(slug)
  assert.equal(saved.title, event.title)
  assert.deepEqual(saved.registrations, [registration])
})

test('手机号拒绝可隐式转为合法号码的数字和数组，只对字符串去空白', async t => {
  const { create, register, read } = await fixture(t)
  const { slug, organizerToken } = await create()
  for (const phone of [13800000001, ['13800000001']]) {
    failure(await register(slug, { ...guest, phone }, 400), 'BAD_REQUEST')
  }
  failure(await register(slug, { ...guest, phone: null }, 400), 'VALIDATION_FAILED', { phone: 'PHONE_INVALID' })
  await register(slug, { ...guest, phone: '  13800000001  ' })
  const event = await read(slug, organizer(organizerToken))
  assert.deepEqual(event.registrations.map(row => row.phone), ['13800000001'])
})

test('报名类型、格式、重名按顺序处理，满 8 人后拒绝任何字段组合', async t => {
  const { create, register, read } = await fixture(t)
  const { slug } = await create()
  await register(slug)
  failure(await register(slug, { nickname: [], phone: '' }, 400), 'BAD_REQUEST')
  failure(await register(slug, { nickname: '', phone: 1 }, 400), 'BAD_REQUEST')
  failure(await register(slug, { nickname: null, phone: null }, 400), 'VALIDATION_FAILED',
    { nickname: 'NICKNAME_REQUIRED', phone: 'PHONE_INVALID' })
  failure(await register(slug, { ...guest, nickname: '🌙'.repeat(13) }, 400),
    'VALIDATION_FAILED', { nickname: 'NICKNAME_TOO_LONG' })
  for (const phone of ['23800000001', '1380000000', '1380000000a']) {
    failure(await register(slug, { ...guest, phone }, 400), 'VALIDATION_FAILED', { phone: 'PHONE_INVALID' })
  }
  failure(await register(slug, { ...guest, nickname: ' 土豆 ' }, 400), 'VALIDATION_FAILED', { nickname: 'NICKNAME_TAKEN' })
  for (let i = 1; i < 8; i++) await register(slug, { ...guest, nickname: '星' + i })
  for (const data of [{}, { nickname: '' }, { phone: [] }, { nickname: '\u0000' }, guest, { ...guest, nickname: '第九位' }]) {
    failure(await register(slug, data, 409), 'EVENT_FULL')
  }
  assert.equal((await read(slug)).registeredCount, 8)
})

test('即使预检少计一人，格式错误仍先返回，条件插入也先于重名拒绝满员报名', async t => {
  const { create, register, read, db } = await fixture(t)
  const { slug } = await create({ capacity: 1 })
  await register(slug)
  // 正常事务内不会出现这个窗口。只模拟预检漏计，保留真实 SQLite 插入和唯一约束。
  const prepare = db.prepare.bind(db)
  t.mock.method(db, 'prepare', sql =>
    /^SELECT count\(\*\) AS n/i.test(sql) ? prepare('SELECT 0 AS n WHERE ? IS NOT NULL') : prepare(sql))
  failure(await register(slug, { ...guest, phone: '' }, 400), 'VALIDATION_FAILED', { phone: 'PHONE_INVALID' })
  failure(await register(slug, guest, 409), 'EVENT_FULL')
  failure(await register(slug, { ...guest, nickname: '星星' }, 409), 'EVENT_FULL')
  assert.equal((await read(slug)).registeredCount, 1)
})

test('10 个并发请求抢最后一席，只有一个成功', async t => {
  const { create, read, request } = await fixture(t)
  const { slug } = await create({ capacity: 1 })
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) =>
    request('/events/' + slug + '/registrations', [201, 409], {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...guest, nickname: '星' + i }),
    })))
  const successes = results.filter(r => r.status === 201)
  assert.equal(successes.length, 1)
  assert.ok(successes[0].body.registrationToken)
  const errors = results.filter(r => r.status === 409)
  assert.equal(errors.length, 9)
  for (const result of errors) failure(result.body, 'EVENT_FULL')
  assert.equal((await read(slug)).registeredCount, 1)
})

test('重开数据库后名单有序，只有发起人能看手机号，凭证仅存摘要', async t => {
  const { create, register, db, directory } = await fixture(t)
  const { slug, organizerToken } = await create()
  const first = await register(slug, { nickname: ' 土豆 ', phone: ' 13800000001 ' })
  const second = await register(slug, { nickname: '🌙'.repeat(12), phone: '13800000002' })
  assert.match(first.registrationToken, /^[\w-]{43}$/)
  assert.match(first.registration.id, /^[\w-]{10}$/)
  assert.equal(first.registration.nickname, '土豆')
  assert.equal(new Date(first.registration.registeredAt).toISOString(), first.registration.registeredAt)
  assert.doesNotMatch(JSON.stringify(first), /phone|\d{11}/)
  const digest = token => createHash('sha256').update(token).digest('hex')
  assert.equal(db.prepare('SELECT organizer_hash FROM events').get().organizer_hash, digest(organizerToken))
  assert.equal(db.prepare('SELECT token_hash FROM registrations WHERE id = ?').get(first.registration.id).token_hash,
    digest(first.registrationToken))
  db.close()
  const { read } = await fixture(t, directory)
  for (const headers of [{}, organizer('wrong'), member(first.registrationToken)]) {
    const event = await read(slug, headers)
    assert.doesNotMatch(JSON.stringify(event), /phone|\d{11}/)
    assert.deepEqual(event.registrations, [first.registration, second.registration])
    assert.deepEqual(event.viewer, { isOrganizer: false, registrationId: headers['X-Registration-Token'] ? first.registration.id : null })
  }
  const owner = await read(slug, { ...organizer(organizerToken), ...member(second.registrationToken) })
  assert.deepEqual(owner.viewer, { isOrganizer: true, registrationId: second.registration.id })
  assert.deepEqual(owner.registrations.map(r => r.phone), ['13800000001', '13800000002'])
})

test('跨活动删除返回 204 且保留另一活动的报名', async t => {
  const { create, register, read, remove } = await fixture(t)
  const a = await create()
  const b = await create()
  const { registration, registrationToken } = await register(b.slug)
  await remove(a.slug, registration.id, organizer(a.organizerToken))
  assert.equal((await read(a.slug, member(registrationToken))).viewer.registrationId, null)
  const event = await read(b.slug, organizer(a.organizerToken))
  assert.equal(event.registeredCount, 1)
  assert.deepEqual(event.registrations, [registration])
})

test('不存在先于鉴权，取消和移除可重复，立即释放名额和昵称', async t => {
  const { create, register, read, remove } = await fixture(t)
  const { slug, organizerToken } = await create({ capacity: 1 })
  await remove(slug, 'absent')
  const first = await register(slug)
  const id = first.registration.id
  for (const headers of [{}, member('wrong'), organizer('wrong')]) {
    failure(await remove(slug, id, headers, 403), 'FORBIDDEN')
  }
  assert.equal((await read(slug)).registeredCount, 1)
  for (let i = 0; i < 2; i++) await remove(slug, id, member(first.registrationToken))
  assert.equal((await read(slug)).registeredCount, 0)
  const second = await register(slug)
  failure(await remove(slug, second.registration.id, member(first.registrationToken), 403), 'FORBIDDEN')
  for (let i = 0; i < 2; i++) await remove(slug, second.registration.id, organizer(organizerToken))
  const event = await read(slug, member(second.registrationToken))
  assert.equal(event.registeredCount, 0)
  assert.equal(event.viewer.registrationId, null)
  await register(slug)
})

test('开始优先于满员、报名不存在和凭证错误，取消和移除也锁定', async t => {
  const { create, register, read, remove, db } = await fixture(t)
  const { slug, organizerToken } = await create({ capacity: 1 })
  const { registration, registrationToken } = await register(slug)
  db.exec('UPDATE events SET start_at = 0')
  failure(await register(slug, guest, 409), 'EVENT_STARTED')
  failure(await register(slug, { ...guest, nickname: '\u0000' }, 409), 'EVENT_STARTED')
  failure(await remove(slug, 'absent', {}, 409), 'EVENT_STARTED')
  for (const headers of [member('wrong'), member(registrationToken), organizer(organizerToken)]) {
    failure(await remove(slug, registration.id, headers, 409), 'EVENT_STARTED')
  }
  const event = await read(slug)
  assert.equal(event.started, true)
  assert.equal(event.registeredCount, 1)
})

test('重复载入只重置四个示例，换发凭证；中途失败回滚', async t => {
  const { create, read, register, directory, db } = await fixture(t)
  const { slug } = await create()
  await register(slug)
  function seed() {
    const output = execFileSync(process.execPath, ['src/seed.ts'], {
      cwd: new URL('../', import.meta.url), env: { ...process.env, DATA_DIR: directory }, stdio: 'pipe', encoding: 'utf8',
    })
    return output.match(/"organizerToken":"([\w-]{43})"/)[1]
  }
  const old = seed()
  await register('demo-empty')
  const current = seed()
  assert.equal(db.prepare(`SELECT count(*) AS n FROM registrations r
    LEFT JOIN events e ON e.id = r.event_id WHERE e.id IS NULL`).get().n, 0)
  const open = await read('demo-open', organizer(current))
  assert.ok(open.registeredCount > 0 && open.registeredCount < open.capacity)
  assert.equal(open.viewer.isOrganizer, true)
  assert.equal((await read('demo-open', organizer(old))).viewer.isOrganizer, false)
  const full = await read('demo-full')
  assert.equal(full.registeredCount, full.capacity)
  assert.equal((await read('demo-empty')).registeredCount, 0)
  assert.equal((await read('demo-started')).started, true)
  assert.equal((await read(slug)).registeredCount, 1)
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'stop'); END")
  assert.throws(seed)
  assert.deepEqual(await read('demo-open', organizer(current)), open)
})

test('两个凭证头忽略大小写，识别身份、保护手机号并授权删除', async t => {
  const { create, read, register, remove } = await fixture(t)
  const { slug, organizerToken } = await create()
  for (const adapt of [s => s.toLowerCase(), s => s.toUpperCase()]) {
    const { registration, registrationToken } = await register(slug)
    const owner = { [adapt('X-Organizer-Token')]: organizerToken }
    const self = { [adapt('X-Registration-Token')]: registrationToken }
    const event = await read(slug, { ...owner, ...self })
    assert.deepEqual(event.viewer, { isOrganizer: true, registrationId: registration.id })
    assert.equal(event.registrations[0].phone, guest.phone)
    const wrong = { [adapt('X-Organizer-Token')]: 'wrong', [adapt('X-Registration-Token')]: 'wrong' }
    const publicEvent = await read(slug, wrong)
    assert.deepEqual(publicEvent.viewer, { isOrganizer: false, registrationId: null })
    assert.doesNotMatch(JSON.stringify(publicEvent), /phone|\d{11}/)
    failure(await remove(slug, registration.id, wrong, 403), 'FORBIDDEN')
    await remove(slug, registration.id, self)
    const next = await register(slug)
    await remove(slug, next.registration.id, owner)
    assert.equal((await read(slug)).registeredCount, 0)
  }
})

test('甲不能取消同活动乙的报名，其他活动发起人也不能移除，名单保持报名顺序', async t => {
  const { create, register, remove, read } = await fixture(t)
  const a = await create()
  const b = await create()
  const first = await register(b.slug, { ...guest, nickname: 'C' })
  const second = await register(b.slug, { ...guest, nickname: 'B' })
  const third = await register(b.slug, { ...guest, nickname: 'A' })
  for (const headers of [member(first.registrationToken), organizer(a.organizerToken)]) {
    failure(await remove(b.slug, second.registration.id, headers, 403), 'FORBIDDEN')
    const event = await read(b.slug)
    assert.equal(event.registeredCount, 3)
    assert.deepEqual(event.registrations, [first.registration, second.registration, third.registration])
  }
})

test('接受 40 字地点、200 字说明和毫秒时间，六个文字字段均拒绝 NUL', async t => {
  const { create, register, read } = await fixture(t)
  const data = { location: '星'.repeat(40), description: '🌙'.repeat(200), startAt: '2099-01-01T00:00:00.123Z' }
  const { slug } = await create(data)
  const event = await read(slug)
  for (const [key, value] of Object.entries(data)) assert.equal(event[key], value)
  for (const key of ['title', 'startAt', 'location', 'description']) {
    failure(await create({ [key]: 'x\u0000' }, 400), 'BAD_REQUEST')
  }
  for (const key of ['nickname', 'phone']) {
    failure(await register(slug, { ...guest, [key]: 'x\u0000' }, 400), 'BAD_REQUEST')
  }
})

test('超限、非 JSON 媒体类型和非法路径编码仅返回 BAD_REQUEST，内部异常才记录错误', async t => {
  const { request, read, db } = await fixture(t)
  const log = t.mock.method(console, 'error', () => {})
  for (const [type, body] of [['application/json', JSON.stringify({ extra: 'x'.repeat(102400) })], ['text/plain', '{}']]) {
    failure(await request('/events', 400, { method: 'POST', headers: { 'Content-Type': type }, body }), 'BAD_REQUEST')
  }
  failure(await read('%zz', {}, 400), 'BAD_REQUEST')
  assert.equal(log.mock.callCount(), 0)
  db.close()
  failure(await read('missing', organizer('test-only-token'), 500), 'INTERNAL')
  assert.equal(log.mock.callCount(), 1)
  assert.deepEqual(log.mock.calls[0].arguments, ['{"code":"API_INTERNAL","route":"/api/events/:slug"}'])
})

for (const [title, code, errcode] of [
  ['非数据库异常带普通整数', 'ERR_OTHER', 8],
  ['模拟数据库异常带 11 位整数', 'ERR_SQLITE_ERROR', 13800000001],
]) {
  test(`${title}时，完整日志只含分类和路由模板`, async t => {
    const { db, read } = await fixture(t)
    const log = t.mock.method(console, 'error', () => {})
    t.mock.method(db, 'prepare', () => {
      throw Object.assign(new Error('private-message'), { code, errcode })
    })
    failure(await read('private-path', organizer('test-only-token'), 500), 'INTERNAL')
    assert.deepEqual(log.mock.calls.map(call => call.arguments), [
      ['{"code":"API_INTERNAL","route":"/api/events/:slug"}'],
    ])
  })
}

test('建活动失败时仅记录路由模板和错误分类、数据库错误编号', async t => {
  const { create, db } = await fixture(t)
  const log = t.mock.method(console, 'error', () => {})
  db.exec('PRAGMA query_only = ON')
  failure(await create({}, 500), 'INTERNAL')
  assert.deepEqual(log.mock.calls.map(call => call.arguments), [
    ['{"code":"API_INTERNAL","route":"/api/events","errcode":8}'],
  ])
})

test('同文案的触发器错误和其他唯一约束都不能误报昵称重复', async t => {
  const { create, register, db } = await fixture(t)
  const { slug } = await create()
  const log = t.mock.method(console, 'error', () => {})
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON registrations BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: registrations.event_id, registrations.nickname'); END")
  failure(await register(slug, guest, 500), 'INTERNAL')
  db.exec('DROP TRIGGER fail; CREATE UNIQUE INDEX single_event ON registrations(event_id)')
  await register(slug)
  failure(await register(slug, { ...guest, nickname: '星' }, 500), 'INTERNAL')
  assert.deepEqual(log.mock.calls.map(call => call.arguments), [
    ['{"code":"API_INTERNAL","route":"/api/events/:slug/registrations","errcode":1811}'],
    ['{"code":"API_INTERNAL","route":"/api/events/:slug/registrations","errcode":2067}'],
  ])
})

test('昵称先拒绝控制字符，再判空和计长，字段类型优先且格式错误聚合', async t => {
  const { create, register, read } = await fixture(t)
  const { slug } = await create()
  failure(await register(slug, { nickname: '土豆\n', phone: [] }, 400), 'BAD_REQUEST')
  for (const nickname of ['土豆\n', '\t', '\u0085', '\u2028', '\u2029', '星'.repeat(13) + '\r']) {
    failure(await register(slug, { nickname, phone: '' }, 400), 'VALIDATION_FAILED',
      { nickname: 'NICKNAME_INVALID_CHAR', phone: 'PHONE_INVALID' })
  }
  for (const nickname of [' \u200b ', '\u200d', '\u200d \ufe0f'.repeat(5)]) {
    failure(await register(slug, { ...guest, nickname }, 400), 'VALIDATION_FAILED', { nickname: 'NICKNAME_REQUIRED' })
  }
  assert.equal((await read(slug)).registeredCount, 0)
})

test('清理后的昵称用于判重、持久化和返回，完整保留组合表情', async t => {
  const { create, register, read, db } = await fixture(t)
  const { slug } = await create()
  await register(slug, { ...guest, nickname: '土豆' })
  for (const nickname of ['\u202e土豆', '　土豆　']) {
    failure(await register(slug, { ...guest, nickname }, 400), 'VALIDATION_FAILED', { nickname: 'NICKNAME_TAKEN' })
  }
  const duplicate = { ...guest, nickname: '土\u200b豆' }
  failure(await register(slug, duplicate, 400), 'VALIDATION_FAILED', { nickname: 'NICKNAME_TAKEN' })
  failure(await register(slug, { ...duplicate, phone: '' }, 400), 'VALIDATION_FAILED', { phone: 'PHONE_INVALID' })
  const names = ['土豆', '👨‍👩‍👧‍👦', '🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}', '1️⃣', '星'.repeat(12), 'A', 'a', '星\u2065']
  for (const name of names.slice(1)) {
    const result = await register(slug, { ...guest, nickname: '\u202e　' + name + '　\u200b' })
    assert.equal(result.registration.nickname, name)
  }
  assert.deepEqual((await read(slug)).registrations.map(row => row.nickname), names)
  assert.deepEqual(db.prepare('SELECT nickname FROM registrations ORDER BY rowid').all().map(row => row.nickname), names)
})

test('不可见昵称不能占名额，保留字符仍参与有正文昵称的判重', async t => {
  const { create, register, read } = await fixture(t)
  const { slug } = await create()
  for (const nickname of ['\u{e0001}', '\u180b', '\u{e0100}', '\u{e0067}\u{e0062}', '\u2065', '\u2800', ' \u200d\u2065　\ufe0f\u{e0100}\u{e007f}\u2800']) {
    failure(await register(slug, { ...guest, nickname }, 400), 'VALIDATION_FAILED', { nickname: 'NICKNAME_REQUIRED' })
  }
  const names = ['土豆', '土豆\ufe0f', '土\u200d豆', '\u200d 土豆', '👨‍👩‍👧‍👦', '👍🏽', '土豆\u180b', '土豆\u{e0001}']
  for (const nickname of names) await register(slug, { ...guest, nickname })
  assert.deepEqual((await read(slug)).registrations.map(row => row.nickname), names)
})
