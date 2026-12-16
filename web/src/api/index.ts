import type {ApiError} from '../../../shared/contract.ts'
export const api=import.meta.env.MODE==='mock'?await import('./mock'):await import('./client')
export function failure(error:unknown){
return error && typeof error==='object' && 'code' in error ? error as ApiError : undefined
}
