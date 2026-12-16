/// <reference lib="es2024.string" />
import type { DatabaseSync } from 'node:sqlite'
import { LIMITS, PHONE_PATTERN, normalizeNickname } from '../../shared/contract.ts'
import type {
  ApiError, CreateEventResponse, FormatErrors, GetEventResponse,
  OrganizerRegistration, PublicRegistration, RegisterResponse,
} from '../../shared/contract.ts'
import { transaction } from './db.ts'
import { hash, newId, newToken } from './tokens.ts'

type Body = Record<string, unknown>
type Credentials = { organizer: string; registration: string }
type EventRow = {
  id: number
  slug: string
  title: string
  start_at: number
  location: string
  capacity: number
  description: string
  organizer_hash: string
}

export class ApiFailure extends Error {
  error: ApiError
  constructor(error: ApiError) {
    super(error.code)
    this.error = error
  }
}

function stringValue(value: unknown) {
  if (value == null) return ''
  if (typeof value !== 'string' || value.includes('\u0000')) throw new ApiFailure({ code: 'BAD_REQUEST' })
  return value.toWellFormed()
}

function validate(fields: FormatErrors) {
  if (Object.keys(fields).length) throw new ApiFailure({ code: 'VALIDATION_FAILED', fields })
}

function eventDetails(event: EventRow) {
  return {
    slug: event.slug, title: event.title, location: event.location,
    description: event.description, capacity: event.capacity,
    startAt: new Date(event.start_at).toISOString(), started: event.start_at <= Date.now(),
  }
}

export function createEvent(db: DatabaseSync, body: Body): CreateEventResponse {
  const title = stringValue(body.title).trim()
  const location = stringValue(body.location).trim()
  const description = stringValue(body.description).trim()
  const startAt = stringValue(body.startAt)
  const capacity = body.capacity ?? NaN
  if (typeof capacity !== 'number') throw new ApiFailure({ code: 'BAD_REQUEST' })

  const fields: FormatErrors = {}
  if (!title) fields.title = 'TITLE_REQUIRED'
  else if (Array.from(title).length > LIMITS.titleMax) fields.title = 'TITLE_TOO_LONG'
  if (!location) fields.location = 'LOCATION_REQUIRED'
  else if (Array.from(location).length > LIMITS.locationMax) fields.location = 'LOCATION_TOO_LONG'
  if (Array.from(description).length > LIMITS.descriptionMax) fields.description = 'DESCRIPTION_TOO_LONG'
  if (!Number.isInteger(capacity)) fields.capacity = 'CAPACITY_NOT_INTEGER'
  else if (capacity < LIMITS.capacityMin || capacity > LIMITS.capacityMax) fields.capacity = 'CAPACITY_OUT_OF_RANGE'

  // 回转比较，拒绝 Date.parse 自动进位的日期和 24 点。
  const timestamp = Date.parse(startAt)
  const now = Date.now()
  if (!startAt) fields.startAt = 'START_AT_REQUIRED'
  else if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(startAt) ||
    !Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== startAt.replace(/(T\d\d:\d\d:\d\d)Z$/, '$1.000Z')) {
    fields.startAt = 'START_AT_INVALID'
  } else if (timestamp <= now) fields.startAt = 'START_AT_NOT_FUTURE'
  validate(fields)

  const organizerToken = newToken()
  const slug = newId()
  db.prepare(`INSERT INTO events (slug, title, start_at, location, capacity, description, organizer_hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(slug, title, timestamp, location, capacity, description, hash(organizerToken), now)
  return {
    slug, organizerToken,
    event: {
      slug, title, location, capacity, description, startAt: new Date(timestamp).toISOString(),
      started: false, registeredCount: 0, registrations: [], viewer: { isOrganizer: true, registrationId: null },
    },
  }
}

function findEvent(db: DatabaseSync, slug: string): EventRow {
  const event = db.prepare('SELECT * FROM events WHERE slug = ?').get(slug)
  if (!event) throw new ApiFailure({ code: 'EVENT_NOT_FOUND' })
  return event as EventRow
}

function unlockedEvent(db: DatabaseSync, slug: string) {
  const event = findEvent(db, slug)
  if (event.start_at <= Date.now()) throw new ApiFailure({ code: 'EVENT_STARTED' })
  return event
}

type RegistrationRow = { id: string; nickname: string; created_at: number; phone?: string }

function registration(row: RegistrationRow, isOrganizer: true): OrganizerRegistration
function registration(row: RegistrationRow, isOrganizer: false): PublicRegistration
function registration(row: RegistrationRow, isOrganizer: boolean) {
  const result = { id: row.id, nickname: row.nickname, registeredAt: new Date(row.created_at).toISOString() }
  return isOrganizer ? { ...result, phone: row.phone } : result
}

export function getEvent(db: DatabaseSync, slug: string, tokens: Credentials): GetEventResponse {
  return transaction<GetEventResponse>(db, () => {
    const event = findEvent(db, slug)
    const isOrganizer = hash(tokens.organizer) === event.organizer_hash
    const rows = db.prepare(`SELECT id, nickname, created_at, token_hash ${isOrganizer ? ', phone' : ''}
      FROM registrations WHERE event_id = ? ORDER BY created_at, rowid`).all(event.id) as
      (RegistrationRow & { token_hash: string })[]
    const tokenHash = hash(tokens.registration)
    const registrationId = rows.find(row => row.token_hash === tokenHash)?.id ?? null
    const details = { ...eventDetails(event), registeredCount: rows.length }
    if (isOrganizer) {
      return { ...details, viewer: { isOrganizer, registrationId }, registrations: rows.map(row => registration(row, true)) }
    }
    return { ...details, viewer: { isOrganizer, registrationId }, registrations: rows.map(row => registration(row, false)) }
  }, 'read')
}

export function register(db: DatabaseSync, slug: string, body: Body): RegisterResponse {
  return transaction(db, () => {
    const event = unlockedEvent(db, slug)
    // 必须先报满，再检查字段。写入时仍由 SQL 独立保证不超卖。
    const count = db.prepare('SELECT count(*) AS n FROM registrations WHERE event_id = ?').get(event.id)
    if (Number(count?.n) >= event.capacity) throw new ApiFailure({ code: 'EVENT_FULL' })

    const rawNickname = stringValue(body.nickname)
    const phone = stringValue(body.phone).trim()
    const fields: FormatErrors = {}
    const { value: nickname, error } = normalizeNickname(rawNickname)
    if (error) fields.nickname = error
    else if (Array.from(nickname).length > LIMITS.nicknameMax) fields.nickname = 'NICKNAME_TOO_LONG'
    if (!PHONE_PATTERN.test(phone)) fields.phone = 'PHONE_INVALID'
    validate(fields)

    const id = newId()
    const now = Date.now()
    const registrationToken = newToken()
    try {
      const result = db.prepare(`INSERT INTO registrations (id, event_id, nickname, phone, token_hash, created_at)
        SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM registrations WHERE event_id = ?) < ?`)
        .run(id, event.id, nickname, phone, hash(registrationToken), now, event.id, event.capacity)
      if (!result.changes) throw new ApiFailure({ code: 'EVENT_FULL' })
    } catch (error) {
      if (error instanceof Error && 'errcode' in error && error.errcode === 2067 &&
        /\bregistrations\.event_id,\s*registrations\.nickname$/.test(error.message)) {
        throw new ApiFailure({ code: 'VALIDATION_FAILED', fields: { nickname: 'NICKNAME_TAKEN' } })
      }
      throw error
    }
    return { registration: registration({ id, nickname, created_at: now }, false), registrationToken }
  })
}

export function deleteRegistration(db: DatabaseSync, slug: string, id: string, tokens: Credentials) {
  transaction(db, () => {
    const event = unlockedEvent(db, slug)
    const row = db.prepare('SELECT token_hash FROM registrations WHERE event_id = ? AND id = ?').get(event.id, id)
    if (!row) return
    if (hash(tokens.organizer) !== event.organizer_hash && hash(tokens.registration) !== row.token_hash) {
      throw new ApiFailure({ code: 'FORBIDDEN' })
    }
    db.prepare('DELETE FROM registrations WHERE event_id = ? AND id = ?').run(event.id, id)
  })
}
