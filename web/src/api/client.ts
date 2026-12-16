import { ERROR_STATUS, FIELD_ERRORS, TOKEN_HEADERS, LIMITS, PHONE_PATTERN, type ErrorCode, type Field, type GetEventResponse, type CreateEventResponse, type RegisterRequest, type RegisterResponse, type StoredCredentials,type TokenHeaders } from '../../../shared/contract.ts'
import type {CreateInput} from '../forms'
import {TOKEN_PATTERN} from '../storage'

function headers(identity:StoredCredentials){
const result:TokenHeaders={}
if(identity.organizerToken)result[TOKEN_HEADERS.organizer]=identity.organizerToken
if(identity.registration)result[TOKEN_HEADERS.registration]=identity.registration.token
return result
}
function object(value:unknown):value is Record<string,unknown>{
return !!value && typeof value==='object'&&!Array.isArray(value)
}
function valid(ok:unknown):asserts ok{
if(!ok)throw new TypeError('接口返回格式不正确')
}
function checkError(body:unknown,status:number,allowed:Field[]){
valid(object(body)&&object(body.error))
const {code,fields}=body.error
valid(typeof code==='string' && ERROR_STATUS[code as ErrorCode]===status)
if(code==='VALIDATION_FAILED'){
valid(object(fields)&&Object.keys(fields).length)
for(const [field,reason] of Object.entries(fields)){
valid(allowed.includes(field as Field) && typeof reason==='string' && (FIELD_ERRORS[field as Field] as readonly string[]).includes(reason))
}
valid(fields.nickname!=='NICKNAME_TAKEN'||Object.keys(fields).length===1)
}else valid(fields===undefined)
throw body.error
}
async function request(path:string,{removing,...options}:RequestInit & {removing?:boolean},status:number,allowed:Field[]=[]):Promise<unknown>{
const response=await fetch('/api/events'+path,{...options,cache:'no-store',redirect:'error'})
// 移除被拒时必须立即撤下管理信息，不能等错误正文读完或解析成功。
if(removing&&response.status===403)throw {code:'FORBIDDEN'}
if(!response.ok)checkError(await response.json(),response.status,allowed)
valid(response.status===status)
if(status!==204)return response.json()
}
function post(input:CreateInput|RegisterRequest):RequestInit{
return {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}
}
function time(value:unknown){
return typeof value==='string'&&value.endsWith('Z')&&Number.isFinite(Date.parse(value))
}
function token(value:unknown){
return typeof value==='string'&&TOKEN_PATTERN.test(value)
}
function checkRegistration(item:unknown,organizer:boolean){
valid(object(item)&&typeof item.id==='string'&&/^[\w-]+$/.test(item.id)&&typeof item.nickname==='string'&&item.nickname.trim()&&time(item.registeredAt))
valid(organizer?typeof item.phone==='string'&&PHONE_PATTERN.test(item.phone):!('phone' in item))
}
function checkEvent(data:unknown,slug:string,identity:StoredCredentials):asserts data is GetEventResponse{
valid(object(data)&&data.slug===slug&&typeof data.title==='string'&&data.title.trim()&&time(data.startAt)&&typeof data.location==='string'&&data.location.trim()&&typeof data.description==='string')
valid(typeof data.capacity==='number'&&Number.isInteger(data.capacity)&&data.capacity>=LIMITS.capacityMin&&data.capacity<=LIMITS.capacityMax&&typeof data.started==='boolean')
valid(Array.isArray(data.registrations)&&data.registeredCount===data.registrations.length&&data.registeredCount<=data.capacity)
valid(object(data.viewer))
const {isOrganizer,registrationId}=data.viewer
valid(typeof isOrganizer==='boolean'&&(!isOrganizer||identity.organizerToken))
for(const person of data.registrations)checkRegistration(person,isOrganizer)
valid(registrationId===null || (identity.registration && data.registrations.some(item=>item.id===registrationId)))
}
export async function createEvent(input:CreateInput):Promise<CreateEventResponse>{
const data=await request('',post(input),201,['title','startAt','location','capacity','description'])
valid(object(data)&&typeof data.slug==='string'&&/^[\w-]+$/.test(data.slug)&&token(data.organizerToken))
checkEvent(data.event,data.slug,{organizerToken:String(data.organizerToken)})
valid(data.event.viewer.isOrganizer&&data.event.registeredCount===0)
return data as unknown as CreateEventResponse
}
export async function getEvent(slug:string,identity:StoredCredentials={}):Promise<GetEventResponse>{
const data=await request('/'+encodeURIComponent(slug),{headers:headers(identity)},200)
checkEvent(data,slug,identity)
return data
}
export async function register(slug:string,input:RegisterRequest):Promise<RegisterResponse>{
const data=await request('/'+encodeURIComponent(slug)+'/registrations',post(input),201,['nickname','phone'])
valid(object(data)&&token(data.registrationToken))
checkRegistration(data.registration,false)
return data as unknown as RegisterResponse
}
export async function deleteRegistration(slug:string,id:string,identity:StoredCredentials){
// 发起人凭证丢失时页面仍传空串，不能靠请求头是否非空区分移除和本人取消。
await request('/'+encodeURIComponent(slug)+'/registrations/'+encodeURIComponent(id),{method:'DELETE',headers:headers(identity),removing:'organizerToken' in identity},204)
}
