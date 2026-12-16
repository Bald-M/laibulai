import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ERROR_STATUS, FIELD_ERRORS, LIMITS, PHONE_PATTERN, TOKEN_HEADERS, isOrganizerEvent, normalizeNickname } from './contract.ts'

test('两种凭证使用独立的请求头', () => {
  assert.deepEqual(TOKEN_HEADERS, {
    organizer: 'X-Organizer-Token', registration: 'X-Registration-Token',
  })
})

test('活动和报名的字段边界与接口约定一致', () => {
  assert.deepEqual(LIMITS, {
    titleMax: 30, locationMax: 40, descriptionMax: 200,
    capacityMin: 1, capacityMax: 99, nicknameMax: 12, phoneLength: 11,
  })
})

test('失败原因映射到约定的 HTTP 状态', () => {
  assert.deepEqual(ERROR_STATUS, {
    BAD_REQUEST: 400, VALIDATION_FAILED: 400, FORBIDDEN: 403,
    EVENT_NOT_FOUND: 404, NOT_FOUND: 404, EVENT_FULL: 409,
    EVENT_STARTED: 409, INTERNAL: 500,
  })
})

test('每个输入框只接收对应的字段原因', () => {
  assert.deepEqual(FIELD_ERRORS, {
    title: ['TITLE_REQUIRED', 'TITLE_TOO_LONG'],
    startAt: ['START_AT_REQUIRED', 'START_AT_INVALID', 'START_AT_NOT_FUTURE'],
    location: ['LOCATION_REQUIRED', 'LOCATION_TOO_LONG'],
    capacity: ['CAPACITY_NOT_INTEGER', 'CAPACITY_OUT_OF_RANGE'],
    description: ['DESCRIPTION_TOO_LONG'],
    nickname: ['NICKNAME_INVALID_CHAR', 'NICKNAME_REQUIRED', 'NICKNAME_TOO_LONG', 'NICKNAME_TAKEN'],
    phone: ['PHONE_INVALID'],
  })
})

test('空名单也按查看者身份区分发起人和公众', () => {
  const event = {
    slug: 'demo-empty', title: '纸飞机大赛', location: '示例公园', description: '',
    capacity: 8, startAt: '2030-01-01T00:00:00Z', started: false,
    registeredCount: 0, registrations: [],
  }
  for (const isOrganizer of [true, false]) {
    const viewer = { isOrganizer, registrationId: null }
    assert.equal(isOrganizerEvent({ ...event, viewer }), isOrganizer)
  }
})

test('手机号去掉首尾空白后必须是 1 开头的 11 位数字', () => {
  assert.ok(PHONE_PATTERN.test(' 13800000001 '.trim()))
  assert.ok(PHONE_PATTERN.test('10000000000'))
  for (const value of ['', '1380000000', '138000000010', '23800000001', '1380000000a', '138 0000001', '1380000000１']) {
    assert.equal(PHONE_PATTERN.test(value), false, value)
  }
})

test('昵称先拒绝控制字符和换行，清理后只剩空白、连接符或变体选择符视为未填', () => {
  for (const [start, end] of [[1, 31], [127, 159], [0x2028, 0x2029]]) {
    for (let cp = start; cp <= end; cp++) {
      assert.deepEqual(normalizeNickname('土豆' + String.fromCodePoint(cp)), { value: '', error: 'NICKNAME_INVALID_CHAR' })
    }
  }
  for (const raw of ['', ' \u200b ', '\u200d', '\ufe00 \u200d　\ufe0f']) {
    assert.deepEqual(normalizeNickname(raw), { value: '', error: 'NICKNAME_REQUIRED' })
  }
})

test('昵称仅移除约定码位，保留表情序列、大小写和内部空格', () => {
  const removed = [
    0xad, 0x34f, 0x61c, 0x115f, 0x1160, 0x3164, 0xffa0, 0x180e, 0x200b, 0x200c, 0x200e, 0x200f,
    0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064,
    0x2066, 0x2067, 0x2068, 0x2069, 0x206a, 0x206b, 0x206c, 0x206d, 0x206e, 0x206f,
    0xfeff, 0xfff9, 0xfffa, 0xfffb,
  ]
  for (const cp of removed) {
    const c = String.fromCodePoint(cp)
    assert.deepEqual(normalizeNickname(c + '　土' + c + '豆　' + c), { value: '土豆' })
  }
  for (const [start, end] of [[0xfe00, 0xfe0f], [0xe0100, 0xe01ef], [0x1f3fb, 0x1f3ff], [0xe0020, 0xe007f]]) {
    for (let cp = start; cp <= end; cp++) {
      const value = '星' + String.fromCodePoint(cp)
      assert.deepEqual(normalizeNickname(value), { value })
    }
  }
  for (const value of ['👨‍👩‍👧‍👦', '🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}', '1️⃣', 'a A\u2065', '星'.repeat(13)]) {
    assert.deepEqual(normalizeNickname(value), { value })
  }
})

test('仅由保留的不可见字符和空白组成的昵称视为未填，有正文时原样保留', () => {
  const empty = [
    '\u{e0100}', '\u{e01ef}', '\u{e0020}\u{e0067}\u{e007f}', '\u2065', '\u2800',
    '　\u200d \ufe0f\u{e0100}\u{e007f}\u2065\u2800　',
  ]
  for (const raw of empty) {
    assert.deepEqual(normalizeNickname(raw), { value: '', error: 'NICKNAME_REQUIRED' })
  }
  for (const value of ['土豆\ufe0f', '土\u200d豆', '\u200d 土豆', '星\u2800', '👨‍👩‍👧‍👦']) {
    assert.deepEqual(normalizeNickname(value), { value })
  }
})
