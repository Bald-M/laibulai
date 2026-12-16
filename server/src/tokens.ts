import { createHash, randomBytes } from 'node:crypto'

export const newToken = () => randomBytes(32).toString('base64url')
export const newId = () => randomBytes(8).toString('base64url').slice(0, 10)
export const hash = (token: string) => createHash('sha256').update(token).digest('hex')
