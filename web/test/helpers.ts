import {vi} from 'vitest'
import type {OrganizerEvent,PublicEvent} from '../../shared/contract.ts'
import {saveOrganizer} from '../src/storage'

const details={slug:'demo',title:'周六羽毛球局',startAt:'2030-01-05T06:00:00.000Z',location:'示例体育馆 3 号场',description:'自带球拍，场地费到场平摊。',capacity:8,started:false}
const nicknames=['土豆','番茄','玉米','南瓜','茄子','西瓜','冬瓜','芋头']
function people(count:number){
return Array.from({length:count},(_,i)=>({id:'r'+(i+1),nickname:nicknames[i]??'朋友'+i,registeredAt:'2029-12-01T00:00:00.000Z'}))
}

// 朋友视角；mine 是自己那条报名的 id。
export function publicEvent(count=5,overrides:Partial<PublicEvent>={},mine:string|null=null):PublicEvent{
return {...details,registeredCount:count,registrations:people(count),viewer:{isOrganizer:false,registrationId:mine},...overrides}
}
export function organizerEvent(count=5,overrides:Partial<OrganizerEvent>={}):OrganizerEvent{
return {...details,registeredCount:count,registrations:people(count).map((person,i)=>({...person,phone:'1380000000'+(i+1)})),viewer:{isOrganizer:true,registrationId:null},...overrides}
}
// 一个可以手动结束的请求，用来停在“提交中”。
export function pending<T>(){
let resolve!:(value:T)=>void,reject!:(reason:unknown)=>void
const promise=new Promise<T>((yes,no)=>{resolve=yes;reject=no})
return {promise,resolve,reject}
}
export const token='t'.repeat(43)
// 模拟浏览器禁止写本地存储。返回的函数恢复写入，并清掉这期间留在内存里的凭证。
export function breakStorage(slug='demo'){
const setItem=vi.spyOn(localStorage,'setItem').mockImplementation(()=>{throw new DOMException('denied','QuotaExceededError')})
return ()=>{
setItem.mockRestore()
saveOrganizer(slug,'')
localStorage.removeItem('laibulai:event:'+slug)
}
}
