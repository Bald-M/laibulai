import {shallowRef,ref} from 'vue'
import type {GetEventResponse} from '../../shared/contract.ts'
import {api,failure} from './api'
import {identity,forgetRegistration} from './storage'

export function useEvent(slug:string){
const event=shallowRef<GetEventResponse>()
const status=ref<'loading'|'missing'|'failed'>('loading')
async function read(){
const credentials=identity(slug)
const data=await api.getEvent(slug,credentials)
if(credentials.registration && data.viewer.registrationId!==credentials.registration.id)forgetRegistration(slug,credentials.registration)
return data
}
// 第一次加载和整页重试：读取期间是骨架屏。
async function reload(){
event.value=undefined
status.value='loading'
try{event.value=await read()}
catch(error){status.value=failure(error)?.code==='EVENT_NOT_FOUND'?'missing':'failed'}
}
// 操作之后的刷新：读到新数据才替换，读不到就保留页面上原来的内容。
async function refresh(rejectedCancellationId?:string){
try{
const data={...await read()}
// 取消被拒后，原报名仍在时保留本页的已报名显示和取消入口。
// read 已清理失效凭证，不恢复凭证，也不沿用旧的发起人权限。
if(rejectedCancellationId&&!data.started&&data.viewer.registrationId===null&&data.registrations.some(person=>person.id===rejectedCancellationId)){
data.viewer={...data.viewer,registrationId:rejectedCancellationId}
}
event.value=data
return true
}
catch{return false}
}
void reload()
return {event,status,reload,refresh}
}
