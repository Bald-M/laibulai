import {LIMITS,PHONE_PATTERN,normalizeNickname,type ApiError,type FormatErrors,type CreateEventResponse,type GetEventResponse,type RegisterRequest,type RegisterResponse,type StoredCredentials,type OrganizerRegistration} from '../../../shared/contract.ts'
import type {CreateInput} from '../forms'

function random(size=32){
return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(size)))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
}

interface Activity {
details: Pick<GetEventResponse,'slug'|'title'|'startAt'|'location'|'description'|'capacity'>
organizerToken:string
people:Map<string,OrganizerRegistration>
}

const events=new Map<string,Activity>()
function add(details:Activity['details']){
const activity:Activity={details,organizerToken:random(),people:new Map()}
events.set(details.slug,activity)
return activity
}
function join(activity:Activity,{nickname,phone}:RegisterRequest){
const token=random()
const registration={id:random(8).slice(0,10),nickname,registeredAt:new Date().toISOString()}
activity.people.set(token,{...registration,phone})
return {registration,registrationToken:token}
}
for(const [state,count] of Object.entries({open:5,full:8,empty:0,started:6})){
const activity=add({slug:'demo-'+state,title:'周六羽毛球局',startAt:new Date(Date.now()+(state==='started'?-1:72)*3600000).toISOString(),location:'示例体育馆 3 号场',capacity:8,description:'自带球拍，场地费到场平摊。'})
;['土豆','番茄','玉米','南瓜','茄子','西瓜','冬瓜','芋头'].slice(0,count).forEach((nickname,i)=>join(activity,{nickname,phone:'1380000000'+(i+1)}))
}

async function delay(){
await new Promise(resolve=>setTimeout(resolve,500))
if(navigator.onLine===false)throw new TypeError()
}
function fail(error:ApiError):never{throw error}
function find(slug:string,writing=false){
const activity=events.get(slug)
if(!activity)fail({code:'EVENT_NOT_FOUND'})
if(writing && Date.parse(activity.details.startAt)<=Date.now())fail({code:'EVENT_STARTED'})
return activity
}
function check(errors:FormatErrors){
if(Object.keys(errors).length)fail({code:'VALIDATION_FAILED',fields:errors})
}
// 和接口一样：缺少算空串，类型不对或含 NUL 是请求格式错误，孤立代理项换成替换字符。
function raw(value:string){
if(value==null)return ''
if(typeof value!=='string'||value.includes('\u0000'))fail({code:'BAD_REQUEST'})
return value.toWellFormed()
}
function text(value:string){
return raw(value).trim()
}
function checkObject(value:unknown){
if(!value||typeof value!=='object'||Array.isArray(value))fail({code:'BAD_REQUEST'})
}

export async function createEvent(input:CreateInput):Promise<CreateEventResponse>{
await delay()
checkObject(input)
const {capacity,startAt}=input
if((capacity!=null&&typeof capacity!=='number')||(startAt!=null&&typeof startAt!=='string'))fail({code:'BAD_REQUEST'})
const title=text(input.title),location=text(input.location),description=text(input.description??'')
const fields:FormatErrors={}
if(!title)fields.title='TITLE_REQUIRED'
else if(Array.from(title).length>LIMITS.titleMax)fields.title='TITLE_TOO_LONG'
if(!location)fields.location='LOCATION_REQUIRED'
else if(Array.from(location).length>LIMITS.locationMax)fields.location='LOCATION_TOO_LONG'
if(Array.from(description).length>LIMITS.descriptionMax)fields.description='DESCRIPTION_TOO_LONG'
if(!startAt)fields.startAt='START_AT_REQUIRED'
else if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(startAt)||!Number.isFinite(Date.parse(startAt))||new Date(startAt).toISOString()!==startAt.replace(/(\d\d:\d\d:\d\d)Z$/,'$1.000Z'))fields.startAt='START_AT_INVALID'
else if(Date.parse(startAt)<=Date.now())fields.startAt='START_AT_NOT_FUTURE'
if(capacity==null||!Number.isInteger(capacity))fields.capacity='CAPACITY_NOT_INTEGER'
else if(capacity<LIMITS.capacityMin||capacity>LIMITS.capacityMax)fields.capacity='CAPACITY_OUT_OF_RANGE'
check(fields)
const slug=random(8).slice(0,10)
const {organizerToken,details}=add({slug,title,location,description,startAt,capacity:capacity!})
return {slug,organizerToken,event:{...details,started:false,registeredCount:0,registrations:[],viewer:{isOrganizer:true,registrationId:null}}}
}
export async function getEvent(slug:string,identity:StoredCredentials={}):Promise<GetEventResponse>{
await delay()
const {details,organizerToken,people}=find(slug)
const registrationId=people.get(identity.registration?.token??'')?.id??null
const data={...details,registeredCount:people.size,started:Date.parse(details.startAt)<=Date.now()}
const registrations=[...people.values()]
if(identity.organizerToken===organizerToken)return {...data,registrations,viewer:{isOrganizer:true,registrationId}}
return {...data,registrations:registrations.map(({id,nickname,registeredAt})=>({id,nickname,registeredAt})),viewer:{isOrganizer:false,registrationId}}
}
export async function register(slug:string,input:RegisterRequest):Promise<RegisterResponse>{
await delay()
checkObject(input)
const activity=find(slug,true)
if(activity.people.size>=activity.details.capacity)fail({code:'EVENT_FULL'})
// 昵称不预先去首尾空白，交给共享的 normalizeNickname，和接口同一套规则。
const {value:nickname,error}=normalizeNickname(raw(input.nickname)),phone=text(input.phone)
const fields:FormatErrors={}
if(error)fields.nickname=error
else if(Array.from(nickname).length>LIMITS.nicknameMax)fields.nickname='NICKNAME_TOO_LONG'
if(!PHONE_PATTERN.test(phone))fields.phone='PHONE_INVALID'
check(fields)
if([...activity.people.values()].some(person=>person.nickname===nickname))fail({code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_TAKEN'}})
return join(activity,{nickname,phone})
}
export async function deleteRegistration(slug:string,id:string,identity:StoredCredentials){
await delay()
const {people,organizerToken}=find(slug,true)
for(const [token,person] of people){
if(person.id!==id)continue
if(identity.organizerToken!==organizerToken && identity.registration?.token!==token)fail({code:'FORBIDDEN'})
people.delete(token)
return
}
}
