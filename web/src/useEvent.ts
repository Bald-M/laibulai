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
async function reload(){
event.value=undefined
status.value='loading'
try{event.value=await read()}
catch(error){status.value=failure(error)?.code==='EVENT_NOT_FOUND'?'missing':'failed'}
}
void reload()
return {event,status,reload,read}
}
