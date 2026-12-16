import express from 'express'
import type { Request, RequestHandler, ErrorRequestHandler } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { ERROR_STATUS, TOKEN_HEADERS } from '../../shared/contract.ts'
import type { ApiError } from '../../shared/contract.ts'
import { ApiFailure, createEvent, deleteRegistration, getEvent, register } from './events.ts'

function credentials(req: Request) {
  return {
    organizer: req.get(TOKEN_HEADERS.organizer) ?? '',
    registration: req.get(TOKEN_HEADERS.registration) ?? '',
  }
}

const parse = express.json({
  verify(_req, _res, buffer) {
    // express.json 默认把空请求体当作 {}。
    if (!buffer.length) throw new ApiFailure({ code: 'BAD_REQUEST' })
  },
})
const jsonObject: RequestHandler = (req, res, next) => {
  parse(req, res, error => {
    if (error || !req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return next(new ApiFailure({ code: 'BAD_REQUEST' }))
    }
    next()
  })
}

const ROUTES = {
  events: '/api/events',
  event: '/api/events/:slug',
  registrations: '/api/events/:slug/registrations',
  registration: '/api/events/:slug/registrations/:id',
} as const
// 只记录注册过的路由模板，异常字段和实际请求路径都可能含敏感数据。
const API_ROUTES = new Set<string>(Object.values(ROUTES))

function sqliteErrorCode(cause: unknown) {
  // node:sqlite 把两个字段直接写在 Error 上。只读自有数据属性，避免调用异常对象的 getter。
  if (!(cause instanceof Error) || Object.getOwnPropertyDescriptor(cause, 'code')?.value !== 'ERR_SQLITE_ERROR') {
    return undefined
  }
  const value: unknown = Object.getOwnPropertyDescriptor(cause, 'errcode')?.value
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffff) {
    return value
  }
}

const handleError: ErrorRequestHandler = (cause, req, res, _next) => {
  const error: ApiError = cause instanceof ApiFailure ? cause.error :
    { code: cause instanceof URIError ? 'BAD_REQUEST' : 'INTERNAL' }
  if (error.code === 'INTERNAL') {
    const route = req.route?.path
    console.error(JSON.stringify({
      code: 'API_INTERNAL',
      route: API_ROUTES.has(route) ? route : '/api',
      errcode: sqliteErrorCode(cause),
    }))
  }
  res.status(ERROR_STATUS[error.code]).json({ error })
}

export function createApp(db: DatabaseSync, dist = fileURLToPath(new URL('../../web/dist/', import.meta.url))) {
  const app = express()
  app.disable('x-powered-by')
  app.disable('etag')
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.post(ROUTES.events, jsonObject, (req, res) => {
    res.status(201).json(createEvent(db, req.body))
  })
  app.get(ROUTES.event, (req, res) => {
    res.json(getEvent(db, req.params.slug, credentials(req)))
  })
  app.post<{ slug: string }>(ROUTES.registrations, jsonObject, (req, res) => {
    res.status(201).json(register(db, req.params.slug, req.body))
  })
  app.delete(ROUTES.registration, (req, res) => {
    deleteRegistration(db, req.params.slug, req.params.id, credentials(req))
    res.status(204).end()
  })
  app.use('/api', (_req, _res, next) => next(new ApiFailure({ code: 'NOT_FOUND' })))
  app.use('/api', handleError)

  app.use(express.static(dist))
  app.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: dist }))
  const pageError: ErrorRequestHandler = (cause, _req, res, _next) => {
    const status = cause.status ?? cause.statusCode
    const code = Number.isInteger(status) && status >= 400 && status < 600 ? status : 500
    if (code >= 500) console.error(JSON.stringify({ code: 'PAGE_INTERNAL' }))
    if (!res.headersSent) res.status(code)
    res.end()
  }
  app.use(pageError)
  return app
}
