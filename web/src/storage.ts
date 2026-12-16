import {reactive} from 'vue'
import type {StoredCredentials} from '../../shared/contract.ts'
type Signup=NonNullable<StoredCredentials['registration']>
function key(slug:string){return 'laibulai:event:'+slug}
// 凭证是 32 字节随机数的 base64url 写法，固定 43 位。
export const TOKEN_PATTERN=/^[\w-]{43}$/
const token=(value:unknown):value is string=>typeof value==='string'&&TOKEN_PATTERN.test(value)

// 写不进 localStorage 时（浏览器禁止本地存储，或者存满了），凭证留在内存里：
// 页面没关、没刷新之前身份照常有效；organizer、registration 标出哪一种没存下，页面据此提醒。
const unsavedSlugs=reactive<Record<string,{credentials:StoredCredentials;organizer:boolean;registration:boolean}>>({})

function stored(slug:string):StoredCredentials{
const credentials:StoredCredentials={}
try{
const data=JSON.parse(localStorage.getItem(key(slug))??'{}')
// 格式不对的凭证（贴错、带了换行或中文）当作没有：带着它请求发不出去，页面会一直加载失败。
if(token(data?.organizerToken))credentials.organizerToken=data.organizerToken
const item=data?.registration
if(item && typeof item.id==='string' && typeof item.nickname==='string' && token(item.token)){
credentials.registration={id:item.id,nickname:item.nickname,token:item.token}
}
}catch{
// 损坏或不可访问的记录不能用于授权。
}
return credentials
}
export function identity(slug:string):StoredCredentials{
const kept=unsavedSlugs[slug]?.credentials
if(!kept)return stored(slug)
return {...kept,...(kept.registration&&{registration:{...kept.registration}})}
}
export function unsaved(slug:string){
const kept=unsavedSlugs[slug]
return {organizer:!!kept?.organizer,registration:!!kept?.registration}
}
function write(slug:string,credentials:StoredCredentials,lost:{organizer?:boolean;registration?:boolean}){
try{
localStorage.setItem(key(slug),JSON.stringify(credentials))
delete unsavedSlugs[slug]
return true
}catch{
unsavedSlugs[slug]={credentials,...unsaved(slug),...lost}
return false
}
}

// 三个写入都返回是否存进了浏览器；没存下也不抛错，接口已经成功的操作不能因此当成失败。
export function saveOrganizer(slug:string,organizerToken:string){
return write(slug,{...identity(slug),organizerToken},{organizer:true})
}
export function saveRegistration(slug:string,{id,nickname,token}:Signup){
return write(slug,{...identity(slug),registration:{id,nickname,token}},{registration:true})
}
export function forgetRegistration(slug:string,previous:Signup){
const current=identity(slug)
// 等待响应时另一标签页可能已经重新报名。
if(current.registration?.id!==previous.id || current.registration.token!==previous.token)return true
delete current.registration
return write(slug,current,{registration:false})
}
