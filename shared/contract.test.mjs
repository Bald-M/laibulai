import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ERROR_STATUS, FIELD_ERRORS, LIMITS, PHONE_PATTERN, TOKEN_HEADERS, isOrganizerEvent } from './contract.ts'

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
    nickname: ['NICKNAME_REQUIRED', 'NICKNAME_TOO_LONG', 'NICKNAME_TAKEN'],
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
