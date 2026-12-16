// 接口的时间字段均为 ISO 8601 UTC 字符串，详见 docs/api.md。
export const LIMITS = {
  titleMax: 30,
  locationMax: 40,
  descriptionMax: 200,
  capacityMin: 1,
  capacityMax: 99,
  nicknameMax: 12,
  phoneLength: 11,
} as const

// 调用前先按接口约定去掉首尾空白。
export const PHONE_PATTERN = /^1[0-9]{10}$/

// 调用方先处理类型、NUL 和孤立代理项，保留原串首尾的控制字符供检查。
export function normalizeNickname(raw: string): {
  value: string
  error?: 'NICKNAME_INVALID_CHAR' | 'NICKNAME_REQUIRED'
} {
  if (/[\u0001-\u001f\u007f-\u009f\u2028\u2029]/u.test(raw)) {
    return { value: '', error: 'NICKNAME_INVALID_CHAR' }
  }
  // 保留组合表情所需的连接符和变体选择符，U+2065 也不在删除范围内。
  const invisible = /[\u00ad\u034f\u061c\u115f\u1160\u3164\uffa0\u180e\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\ufff9-\ufffb]/gu
  const value = raw.replace(invisible, '').trim()
  if (/^[\s\u200d\ufe00-\ufe0f\u{e0100}-\u{e01ef}\u{e0020}-\u{e007f}\u2065\u2800]*$/u.test(value)) return { value: '', error: 'NICKNAME_REQUIRED' }
  return { value }
}

// Node 将 req.headers 的键转为小写。Express 中用 req.get(TOKEN_HEADERS.organizer) 等读取。
export const TOKEN_HEADERS = {
  organizer: 'X-Organizer-Token',
  registration: 'X-Registration-Token',
} as const

export type TokenHeaders = Partial<Record<typeof TOKEN_HEADERS[keyof typeof TOKEN_HEADERS], string>>

export interface StoredCredentials {
  organizerToken?: string
  registration?: { id: string; token: string; nickname: string }
}

export const ERROR_STATUS = {
  BAD_REQUEST: 400,
  VALIDATION_FAILED: 400,
  FORBIDDEN: 403,
  EVENT_NOT_FOUND: 404,
  NOT_FOUND: 404,
  EVENT_FULL: 409,
  EVENT_STARTED: 409,
  INTERNAL: 500,
} as const

export const FIELD_ERRORS = {
  title: ['TITLE_REQUIRED', 'TITLE_TOO_LONG'],
  startAt: ['START_AT_REQUIRED', 'START_AT_INVALID', 'START_AT_NOT_FUTURE'],
  location: ['LOCATION_REQUIRED', 'LOCATION_TOO_LONG'],
  capacity: ['CAPACITY_NOT_INTEGER', 'CAPACITY_OUT_OF_RANGE'],
  description: ['DESCRIPTION_TOO_LONG'],
  nickname: ['NICKNAME_INVALID_CHAR', 'NICKNAME_REQUIRED', 'NICKNAME_TOO_LONG', 'NICKNAME_TAKEN'],
  phone: ['PHONE_INVALID'],
} as const

export type ErrorCode = keyof typeof ERROR_STATUS
export type Field = keyof typeof FIELD_ERRORS
export type FieldErrorCode = typeof FIELD_ERRORS[Field][number]

// 重名只能在格式校验通过后单独返回。
export type FormatErrors = {
  [K in Field]?: Exclude<typeof FIELD_ERRORS[K][number], 'NICKNAME_TAKEN'>
}
export type FieldErrors = FormatErrors | (
  { nickname: 'NICKNAME_TAKEN' } & { [K in Exclude<Field, 'nickname'>]?: never }
)

export type ApiError =
  | { code: 'VALIDATION_FAILED'; fields: FieldErrors }
  | { code: Exclude<ErrorCode, 'VALIDATION_FAILED'>; fields?: never }

export interface ErrorResponse {
  error: ApiError
}

export interface CreateEventRequest {
  title: string
  startAt: string
  location: string
  capacity: number
  description?: string
}

export interface RegisterRequest {
  nickname: string
  phone: string
}

interface Registration {
  id: string
  nickname: string
  registeredAt: string
}

export type PublicRegistration = Registration & { phone?: never }
export type OrganizerRegistration = Registration & { phone: string }

interface EventDetails extends Required<CreateEventRequest> {
  slug: string
  registeredCount: number
  started: boolean
}

export interface PublicEvent extends EventDetails {
  viewer: { isOrganizer: false; registrationId: string | null }
  registrations: PublicRegistration[]
}

export interface OrganizerEvent extends EventDetails {
  viewer: { isOrganizer: true; registrationId: string | null }
  registrations: OrganizerRegistration[]
}

export type GetEventResponse = PublicEvent | OrganizerEvent

export function isOrganizerEvent(event: GetEventResponse): event is OrganizerEvent {
  return event.viewer.isOrganizer
}

export interface CreateEventResponse {
  slug: string
  organizerToken: string
  event: OrganizerEvent & {
    viewer: { isOrganizer: true; registrationId: null }
    registrations: []
    registeredCount: 0
  }
}

export interface RegisterResponse {
  registration: PublicRegistration
  registrationToken: string
}

export type DeleteRegistrationResponse = void
