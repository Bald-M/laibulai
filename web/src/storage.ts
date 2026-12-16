import type {StoredCredentials} from '../../shared/contract.ts'
type Signup=NonNullable<StoredCredentials['registration']>
function key(slug:string){return 'laibulai:event:'+slug}

export function identity(slug:string):StoredCredentials{
const credentials:StoredCredentials={}
try{
const data=JSON.parse(localStorage.getItem(key(slug))??'{}')
if(typeof data?.organizerToken==='string')credentials.organizerToken=data.organizerToken
const item=data?.registration
if(item && typeof item.id==='string' && typeof item.nickname==='string' && typeof item.token==='string'){
credentials.registration={id:item.id,nickname:item.nickname,token:item.token}
}
}catch{
// 损坏或不可访问的记录不能用于授权。
}
return credentials
}

export function saveOrganizer(slug:string,organizerToken:string){
localStorage.setItem(key(slug),JSON.stringify({...identity(slug),organizerToken}))
}
export function saveRegistration(slug:string,{id,nickname,token}:Signup){
localStorage.setItem(key(slug),JSON.stringify({...identity(slug),registration:{id,nickname,token}}))
}
export function forgetRegistration(slug:string,previous:Signup){
const current=identity(slug)
// 等待响应时另一标签页可能已经重新报名。
if(current.registration?.id===previous.id && current.registration.token===previous.token){
delete current.registration
localStorage.setItem(key(slug),JSON.stringify(current))
}
}
