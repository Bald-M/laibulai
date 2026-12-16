import { isOrganizerEvent } from './contract.ts'
import type {
  ApiError, CreateEventRequest, CreateEventResponse, GetEventResponse,
  RegisterResponse, RegisterRequest, DeleteRegistrationResponse,
  OrganizerEvent, PublicEvent, TokenHeaders, ErrorResponse,
} from './contract.ts'

const request: CreateEventRequest = {
  title: '纸飞机大赛', location: '示例公园', capacity: 8, startAt: '2030-01-01T00:00:00Z',
}
const event = {
  ...request, slug: 'demo-empty', description: '', started: false, registeredCount: 0,
  viewer: { isOrganizer: true, registrationId: null }, registrations: [],
} satisfies CreateEventResponse['event']

const created: CreateEventResponse = { slug: event.slug, organizerToken: 'example', event }
const signup: RegisterRequest = { nickname: '纸飞机', phone: '13800000001' }
const registration = { id: 'example', nickname: signup.nickname, registeredAt: request.startAt }
const result: RegisterResponse = { registration, registrationToken: 'example' }
const contact = { ...registration, phone: signup.phone }
const organizer: GetEventResponse = { ...event, registeredCount: 1, registrations: [contact] }
const viewer = { isOrganizer: false, registrationId: registration.id } as const
const visible: GetEventResponse = { ...organizer, viewer, registrations: [registration] }

// @ts-expect-error 公开名单不能包含手机号，即使条目来自已有变量
const leaked: GetEventResponse = { ...visible, registrations: [contact] }
// @ts-expect-error 报名成功也不返回手机号
const echoed: RegisterResponse = { ...result, registration: contact }
// @ts-expect-error 发起人名单必须有手机号
const incomplete: GetEventResponse = { ...organizer, registrations: [registration] }
// @ts-expect-error 删除成功没有响应体
const deleted: DeleteRegistrationResponse = {}
// @ts-expect-error 名额不能是数字字符串
const invalid: CreateEventRequest = { ...request, capacity: '8' }

const duplicate: ApiError = { code: 'VALIDATION_FAILED', fields: { nickname: 'NICKNAME_TAKEN' } }
// @ts-expect-error 非校验错误不能附带字段原因
const full: ApiError = { code: 'EVENT_FULL', fields: {} }
// @ts-expect-error 校验失败必须返回字段原因
const missing: ApiError = { code: 'VALIDATION_FAILED' }
// @ts-expect-error 不能把手机号错误标在昵称上
const misplaced: ApiError = { code: 'VALIDATION_FAILED', fields: { nickname: 'PHONE_INVALID' } }
// @ts-expect-error 重名只在没有其他字段错误时单独返回
const mixed: ApiError = { code: 'VALIDATION_FAILED', fields: { nickname: 'NICKNAME_TAKEN', phone: 'PHONE_INVALID' } }

const headers: TokenHeaders = { 'X-Registration-Token': result.registrationToken }
// @ts-expect-error 凭证请求头必须使用契约中的名称
const unknownHeader: TokenHeaders = { 'X-Token': created.organizerToken }

function checkViewer(response: GetEventResponse) {
  if (isOrganizerEvent(response)) {
    response satisfies OrganizerEvent
    response.registrations.map(entry => entry.phone satisfies string)
  } else {
    response satisfies PublicEvent
    // @ts-expect-error 公开名单不能把手机号当成字符串使用
    response.registrations.map(entry => entry.phone satisfies string)
  }
}

const failure: ErrorResponse = { error: duplicate }
// @ts-expect-error 凭证不能作为请求体字段
const misplacedToken: RegisterRequest = { ...signup, organizerToken: created.organizerToken }

const invalidNickname: ApiError = {
  code: 'VALIDATION_FAILED', fields: { nickname: 'NICKNAME_INVALID_CHAR', phone: 'PHONE_INVALID' },
}
