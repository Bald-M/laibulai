import {expect,vi,afterEach,it} from 'vitest'
import {deleteRegistration,getEvent,register,createEvent} from '../src/api/client'
import {TOKEN_HEADERS} from '../../shared/contract.ts'
const input={nickname:'球',phone:'13800000001'}
function respond(body:unknown,status=200){
const fetch=vi.fn().mockResolvedValue(status===204?new Response(null,{status}):Response.json(body,{status}))
vi.stubGlobal('fetch',fetch)
return fetch
}
afterEach(()=>{vi.unstubAllGlobals()})
it('删除凭证只在请求头',async()=>{
const fetch=respond(null,204)
const organizerToken='o'.repeat(43)
await deleteRegistration('demo','abc',{organizerToken})
expect(fetch).toHaveBeenCalledWith('/api/events/demo/registrations/abc',expect.objectContaining({method:'DELETE',headers:{[TOKEN_HEADERS.organizer]:organizerToken}}))
})
it.each([null,'{"error":','不是 JSON','{}'])('发起人移除收到 403，正文为 %j 也立即按拒绝处理',async body=>{
const response=new Response(body,{status:403})
vi.stubGlobal('fetch',vi.fn().mockResolvedValue(response))
await expect(deleteRegistration('demo','r2',{organizerToken})).rejects.toEqual({code:'FORBIDDEN'})
expect(response.bodyUsed).toBe(false)
})
it('移除前发起人凭证已丢失，空正文 403 也按拒绝处理',async()=>{
vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(null,{status:403})))
await expect(deleteRegistration('demo','r2',{organizerToken:''})).rejects.toEqual({code:'FORBIDDEN'})
})
it('本人取消收到空正文 403 仍按普通响应解析失败处理',async()=>{
vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(null,{status:403})))
await expect(deleteRegistration('demo','r2',{registration:{id:'r2',nickname:'番茄',token:registrationToken}})).rejects.toThrow(SyntaxError)
})
it('发起人移除断网时保留原来的网络错误',async()=>{
const offline=new TypeError()
vi.stubGlobal('fetch',vi.fn().mockRejectedValue(offline))
await expect(deleteRegistration('demo','r2',{organizerToken})).rejects.toBe(offline)
})
it('空名额发 null 并保留字段错误',async()=>{
const error={code:'VALIDATION_FAILED',fields:{capacity:'CAPACITY_NOT_INTEGER'}}
const fetch=respond({error},400)
await expect(createEvent({title:'',capacity:null,startAt:'',location:''})).rejects.toEqual(error)
expect(JSON.parse(fetch.mock.calls[0]![1].body).capacity).toBeNull()
})
it.each([{},null,{registration:{},registrationToken:'bad'}])('拒绝格式不对的成功响应 %j',async body=>{
respond(body,201)
await expect(register('demo',input)).rejects.toThrow(TypeError)
})
it.each([[500,{code:'EVENT_FULL'}],[400,{code:'VALIDATION_FAILED',fields:{nickname:'PHONE_INVALID'}}],[400,{code:'VALIDATION_FAILED',fields:{}}],[400,{code:'VALIDATION_FAILED',fields:{title:'TITLE_REQUIRED'}}],[409,{code:'EVENT_STARTED',fields:{}}]] as const)('异常错误响应 %s %j',async(status,error)=>{
respond({error},status)
await expect(register('demo',input)).rejects.toThrow(TypeError)
})
it('区分活动不存在和请求路径不存在',async()=>{
respond({error:{code:'NOT_FOUND'}},404)
await expect(getEvent('demo')).rejects.toEqual({code:'NOT_FOUND'})
})
it('网络失败不会变成业务错误',async()=>{
vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new TypeError()))
await expect(getEvent('demo')).rejects.toThrow(TypeError)
})
function eventBody(phone?:string){
const person={id:'r1',nickname:'土豆',registeredAt:'2029-12-01T00:00:00.000Z',...(phone===undefined?{}:{phone})}
return {slug:'demo',title:'局',startAt:'2030-01-05T06:00:00.000Z',location:'馆',description:'',capacity:8,started:false,registeredCount:1,registrations:[person],viewer:{isOrganizer:phone!==undefined,registrationId:null}}
}
it('看活动带上两种凭证的请求头，不缓存',async()=>{
const fetch=respond(eventBody())
const registration={id:'r9',nickname:'西瓜',token:'r'.repeat(43)}
await getEvent('demo',{organizerToken:'o'.repeat(43),registration})
expect(fetch).toHaveBeenCalledWith('/api/events/demo',expect.objectContaining({cache:'no-store',headers:{[TOKEN_HEADERS.organizer]:'o'.repeat(43),[TOKEN_HEADERS.registration]:'r'.repeat(43)}}))
})
it('发起人结果里的手机号按共享规则检查',async()=>{
respond(eventBody('13800000001'))
await expect(getEvent('demo',{organizerToken:'o'.repeat(43)})).resolves.toMatchObject({registrations:[{phone:'13800000001'}]})
for(const phone of ['1380000000','138000000010','23800000001','1380000000a']){
respond(eventBody(phone))
await expect(getEvent('demo',{organizerToken:'o'.repeat(43)})).rejects.toThrow(TypeError)
}
})
it('公开结果里出现手机号，或没带发起人凭证却说是发起人，都拒绝',async()=>{
respond({...eventBody('13800000001'),viewer:{isOrganizer:false,registrationId:null}})
await expect(getEvent('demo')).rejects.toThrow(TypeError)
respond(eventBody('13800000001'))
await expect(getEvent('demo')).rejects.toThrow(TypeError)
})
it.each([{nickname:'NICKNAME_INVALID_CHAR'},{nickname:'NICKNAME_INVALID_CHAR',phone:'PHONE_INVALID'}])('报名时认得昵称含不能用的字符 %j',async fields=>{
const error={code:'VALIDATION_FAILED',fields}
respond({error},400)
await expect(register('demo',input)).rejects.toEqual(error)
})
it('昵称原文原样放进请求体，换行不丢',async()=>{
const fetch=respond({error:{code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_INVALID_CHAR'}}},400)
await register('demo',{nickname:'土\n豆',phone:'13800000001'}).catch(()=>{})
expect(JSON.parse(fetch.mock.calls[0]![1].body).nickname).toBe('土\n豆')
})
it.each([[{nickname:'NICKNAME_INVALID_CHAR'},400],[{phone:'NICKNAME_INVALID_CHAR'},400],[{nickname:'NICKNAME_INVALID_CHAR'},409]] as const)('这个原因只能出现在报名的昵称上 %j %i',async(fields,status)=>{
respond({error:{code:'VALIDATION_FAILED',fields}},status)
const call=status===400&&'nickname' in fields?createEvent({title:'局',capacity:8,startAt:'',location:'馆'}):register('demo',input)
await expect(call).rejects.toThrow(TypeError)
})
it('取消自己的报名只带报名凭证，不带发起人凭证',async()=>{
const fetch=respond(null,204)
await deleteRegistration('demo','r9',{registration:{id:'r9',nickname:'西瓜',token:'r'.repeat(43)}})
expect(fetch.mock.calls[0]![1].headers).toEqual({[TOKEN_HEADERS.registration]:'r'.repeat(43)})
})

// 合法的成功返回必须能通过检查：检查写严了或写错了，页面会在后端已经成功之后显示失败。
const organizerToken='aZ09-_'+'o'.repeat(37),registrationToken='aZ09-_'+'r'.repeat(37)
const emptyEvent={slug:'k3Fz9QaB1x',title:'周六羽毛球局',startAt:'2030-01-05T06:00:00.000Z',location:'示例体育馆 3 号场',description:'',capacity:8,started:false,registeredCount:0,registrations:[],viewer:{isOrganizer:true,registrationId:null}}
it('建活动：合法的 201 返回原样交给页面',async()=>{
const body={slug:emptyEvent.slug,organizerToken,event:emptyEvent}
const fetch=respond(body,201)
await expect(createEvent({title:'周六羽毛球局',startAt:emptyEvent.startAt,location:'示例体育馆 3 号场',capacity:8,description:''})).resolves.toEqual(body)
expect(fetch).toHaveBeenCalledWith('/api/events',expect.objectContaining({method:'POST'}))
})
it('报名：合法的 201 返回原样交给页面，里面没有手机号',async()=>{
const body={registration:{id:'r8Hd2kLq0z',nickname:'土豆',registeredAt:'2029-12-16T08:00:00.000Z'},registrationToken}
const fetch=respond(body,201)
await expect(register(emptyEvent.slug,input)).resolves.toEqual(body)
expect(fetch).toHaveBeenCalledWith('/api/events/k3Fz9QaB1x/registrations',expect.objectContaining({method:'POST',body:JSON.stringify(input)}))
})
it('带报名身份看活动：合法的返回能通过，认出自己那条报名',async()=>{
const mine={id:'r8Hd2kLq0z',nickname:'土豆',registeredAt:'2029-12-16T08:00:00.000Z'}
const body={...emptyEvent,registeredCount:2,registrations:[mine,{id:'r8Hd2kLq1z',nickname:'番茄',registeredAt:'2029-12-16T09:00:00Z'}],viewer:{isOrganizer:false,registrationId:mine.id}}
respond(body)
await expect(getEvent(emptyEvent.slug,{registration:{id:mine.id,nickname:'土豆',token:registrationToken}})).resolves.toEqual(body)
})
it('同时是发起人和报名人：合法的返回能通过',async()=>{
const mine={id:'r8Hd2kLq0z',nickname:'土豆',registeredAt:'2029-12-16T08:00:00.000Z',phone:'13800000001'}
const body={...emptyEvent,registeredCount:1,registrations:[mine],viewer:{isOrganizer:true,registrationId:mine.id}}
respond(body)
await expect(getEvent(emptyEvent.slug,{organizerToken,registration:{id:mine.id,nickname:'土豆',token:registrationToken}})).resolves.toEqual(body)
})
it.each([['42 位',registrationToken.slice(1)],['44 位',registrationToken+'r'],['带加号',registrationToken.slice(1)+'+']])('报名返回的凭证%s：拒绝',async(_,bad)=>{
respond({registration:{id:'r8Hd2kLq0z',nickname:'土豆',registeredAt:'2029-12-16T08:00:00.000Z'},registrationToken:bad},201)
await expect(register(emptyEvent.slug,input)).rejects.toThrow(TypeError)
})
