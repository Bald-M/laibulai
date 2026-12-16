// 前端的接口层（src/api/client.ts）直接调真实后端：后端在本进程里启动，只监听 127.0.0.1 的临时端口，
// 数据库在系统临时目录里，跑完删掉；不连任何外部地址，不动默认的 data/。
import {afterAll,beforeAll,expect,it,vi} from 'vitest'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createApp} from '../../server/src/app.ts'
import {openDatabase} from '../../server/src/db.ts'
import {createEvent,getEvent,register,deleteRegistration} from '../src/api/client.ts'

let directory,db,server
beforeAll(async()=>{
directory=mkdtempSync(join(tmpdir(),'laibulai-web-test-'))
db=openDatabase(directory)
server=createApp(db).listen(0,'127.0.0.1')
await new Promise(done=>server.once('listening',done))
const origin='http://127.0.0.1:'+server.address().port
const real=globalThis.fetch
// 浏览器里是同源的相对地址；这里补上本机地址，并拒绝其他任何地址。
vi.stubGlobal('fetch',(path,options)=>{
if(typeof path!=='string'||!path.startsWith('/api/'))throw new Error('只允许调本机接口')
return real(origin+path,options)
})
})
afterAll(async()=>{
vi.unstubAllGlobals()
// 启动中途失败时也要把临时目录删掉。
if(server?.listening)await new Promise(done=>server.close(done))
db?.close()
if(directory)rmSync(directory,{recursive:true,force:true})
})

const soon=()=>new Date(Date.now()+3*86400000).toISOString()
const create=(capacity=3)=>createEvent({title:' 周六羽毛球局 ',startAt:soon(),location:'示例体育馆 3 号场',capacity,description:''})
const credentials=({registration,registrationToken})=>({registration:{id:registration.id,nickname:registration.nickname,token:registrationToken}})

it('建活动、报名、带各种身份看活动：真实返回都能通过前端的检查',async()=>{
const {slug,organizerToken,event}=await create()
expect(event).toMatchObject({title:'周六羽毛球局',registeredCount:0,viewer:{isOrganizer:true,registrationId:null}})
const first=await register(slug,{nickname:' 土豆 ',phone:' 13800000001 '})
expect(first.registration.nickname).toBe('土豆')
expect(first.registration).not.toHaveProperty('phone')
const second=await register(slug,{nickname:'番茄',phone:'13800000002'})

const visitor=await getEvent(slug)
expect(visitor.viewer).toEqual({isOrganizer:false,registrationId:null})
expect(JSON.stringify(visitor)).not.toMatch(/phone|1380000/)

const friend=await getEvent(slug,credentials(first))
expect(friend.viewer).toEqual({isOrganizer:false,registrationId:first.registration.id})
expect(JSON.stringify(friend)).not.toMatch(/phone|1380000/)

const organizer=await getEvent(slug,{organizerToken})
expect(organizer.registrations.map(person=>person.phone)).toEqual(['13800000001','13800000002'])

const both=await getEvent(slug,{organizerToken,...credentials(second)})
expect(both.viewer).toEqual({isOrganizer:true,registrationId:second.registration.id})
})
it('失败原因按接口约定原样交给页面',async()=>{
await expect(createEvent({title:'',startAt:'',location:'',capacity:null})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{title:'TITLE_REQUIRED',startAt:'START_AT_REQUIRED',location:'LOCATION_REQUIRED',capacity:'CAPACITY_NOT_INTEGER'}})
await expect(createEvent({title:'局',startAt:'20266-01-01T10:00',location:'馆',capacity:100})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{startAt:'START_AT_INVALID',capacity:'CAPACITY_OUT_OF_RANGE'}})
await expect(getEvent('not-exist')).rejects.toEqual({code:'EVENT_NOT_FOUND'})
const {slug}=await create(1)
await expect(register(slug,{nickname:'土\n豆',phone:'1'})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_INVALID_CHAR',phone:'PHONE_INVALID'}})
await expect(register(slug,{nickname:'土豆\n',phone:'13800000001'})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_INVALID_CHAR'}})
await register(slug,{nickname:'土豆',phone:'13800000001'})
await expect(register(slug,{nickname:'',phone:''})).rejects.toEqual({code:'EVENT_FULL'})
const roomy=await create(2)
await register(roomy.slug,{nickname:'土豆',phone:'13800000001'})
await expect(register(roomy.slug,{nickname:'土豆',phone:'13800000002'})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_TAKEN'}})
})
it('取消和移除：各用各的凭证，凭证不对被拒绝，重复删除按成功',async()=>{
const {slug,organizerToken}=await create()
const mine=await register(slug,{nickname:'土豆',phone:'13800000001'})
const other=await register(slug,{nickname:'番茄',phone:'13800000002'})
await expect(deleteRegistration(slug,other.registration.id,{})).rejects.toEqual({code:'FORBIDDEN'})
await expect(deleteRegistration(slug,other.registration.id,credentials(mine))).rejects.toEqual({code:'FORBIDDEN'})
await expect(deleteRegistration(slug,other.registration.id,{organizerToken:organizerToken.split('').reverse().join('')})).rejects.toEqual({code:'FORBIDDEN'})
await deleteRegistration(slug,mine.registration.id,credentials(mine))
await deleteRegistration(slug,mine.registration.id,credentials(mine))
await deleteRegistration(slug,other.registration.id,{organizerToken})
expect((await getEvent(slug,{organizerToken})).registeredCount).toBe(0)
expect((await getEvent(slug,credentials(mine))).viewer.registrationId).toBeNull()
})
