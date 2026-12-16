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
async function refresh(){
try{event.value=await read();return true}
catch{return false}
}
void reload()
return {event,status,reload,refresh}
}
