import {it,expect,beforeEach,afterEach,vi,describe} from 'vitest'
import {createEvent,getEvent,register,deleteRegistration} from '../src/api/mock'
const form={title:' 周六羽毛球局 ',location:' 示例场馆 ',startAt:new Date(Date.now()+86400000).toISOString(),capacity:1}
const friend={nickname:' 土豆 ',phone:'13800000001'}
// mock 每次调用都等约 500 毫秒，测试里让它立刻继续。
beforeEach(()=>{vi.stubGlobal('setTimeout',(done:()=>void)=>{queueMicrotask(done);return 0})})
afterEach(()=>{vi.unstubAllGlobals()})
it.each([null,0,100,1.2])('名额越界或非整数 %s',async capacity=>{
await expect(createEvent({...form,capacity})).rejects.toMatchObject({code:'VALIDATION_FAILED',fields:{capacity:Number.isInteger(capacity)?'CAPACITY_OUT_OF_RANGE':'CAPACITY_NOT_INTEGER'}})
})
it('数字字符串不当作名额',async()=>{
// @ts-expect-error 模拟不符合约定的调用
await expect(createEvent({...form,capacity:'8'})).rejects.toMatchObject({code:'BAD_REQUEST'})
})
it('一次返回所有格式错误',async()=>{
await expect(createEvent({...form,title:' ',location:' ',startAt:new Date(0).toISOString()})).rejects.toMatchObject({fields:{title:'TITLE_REQUIRED',location:'LOCATION_REQUIRED',startAt:'START_AT_NOT_FUTURE'}})
})
it('朋友、发起人和报名人的视图隔离',async()=>{
const {slug,organizerToken}=await createEvent(form)
const {registration,registrationToken}=await register(slug,friend)
expect(registration).not.toHaveProperty('phone')
const identity={registration:{...registration,token:registrationToken}}
expect((await getEvent(slug,identity)).viewer.registrationId).toBe(registration.id)
expect((await getEvent(slug,{organizerToken})).registrations[0]?.phone).toBe(friend.phone)
expect(JSON.stringify(await getEvent(slug,{organizerToken:registrationToken}))).not.toContain(friend.phone)
await expect(deleteRegistration(slug,registration.id,{})).rejects.toMatchObject({code:'FORBIDDEN'})
await deleteRegistration(slug,registration.id,identity)
await deleteRegistration(slug,registration.id,{})
expect((await getEvent(slug)).registeredCount).toBe(0)
})
it('报满优先于字段错误',async()=>{await expect(register('demo-full',{nickname:'',phone:''})).rejects.toMatchObject({code:'EVENT_FULL'})})
it('开始优先于删除不存在的报名',async()=>{await expect(deleteRegistration('demo-started','missing',{})).rejects.toMatchObject({code:'EVENT_STARTED'})})
it('格式错误先于重名',async()=>{
const {slug}=await createEvent({...form,capacity:2})
await register(slug,friend)
await expect(register(slug,{...friend,phone:'1'})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{phone:'PHONE_INVALID'}})
await expect(register(slug,{...friend,nickname:'土豆'})).rejects.toMatchObject({fields:{nickname:'NICKNAME_TAKEN'}})
})
it('不存在',async()=>{await expect(getEvent('missing')).rejects.toMatchObject({code:'EVENT_NOT_FOUND'})})
it.each(['','1380000000','138000000010','23800000001','1380000000a','138 0000001','1380000000１'])('手机号边界：“%s”不接受',async phone=>{
await expect(register('demo-open',{nickname:'边界',phone})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{phone:'PHONE_INVALID'}})
})
it('手机号边界：首尾空格去掉后接受，1 开头的 11 位都接受',async()=>{
const {slug,organizerToken}=await createEvent({...form,capacity:2})
await register(slug,{nickname:'甲',phone:' 13800000001 '})
await register(slug,{nickname:'乙',phone:'10000000000'})
expect((await getEvent(slug,{organizerToken})).registrations.map(person=>person.phone)).toEqual(['13800000001','10000000000'])
})
it.each(['土\n豆','土\r\n豆','土\t豆','土\u007f豆','土\u0085豆'])('昵称中间有换行或控制字符 %j：返回不能用的字符，没有报上',async nickname=>{
const {slug}=await createEvent(form)
await expect(register(slug,{nickname,phone:friend.phone})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_INVALID_CHAR'}})
expect((await getEvent(slug)).registeredCount).toBe(0)
})
it('不能用的字符是格式错误：和手机号错误一起返回，排在重名之前，报满时仍先报满',async()=>{
const {slug}=await createEvent(form)
await expect(register(slug,{nickname:'土\n豆',phone:'1'})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_INVALID_CHAR',phone:'PHONE_INVALID'}})
await register(slug,friend)
await expect(register(slug,{nickname:'土\n豆',phone:friend.phone})).rejects.toMatchObject({code:'EVENT_FULL'})
})
it('改掉不能用的字符后能报上',async()=>{
const {slug}=await createEvent(form)
await expect(register(slug,{nickname:'西\n瓜',phone:friend.phone})).rejects.toMatchObject({fields:{nickname:'NICKNAME_INVALID_CHAR'}})
expect((await register(slug,{nickname:'西瓜',phone:friend.phone})).registration.nickname).toBe('西瓜')
})
it('发起人自己报名：两个凭证都带时同时认出发起人和报名人，取消只凭报名凭证',async()=>{
const {slug,organizerToken}=await createEvent({...form,capacity:3})
await register(slug,friend)
const {registration,registrationToken}=await register(slug,{nickname:'西瓜',phone:'13800000009'})
const both={organizerToken,registration:{...registration,token:registrationToken}}
const seen=await getEvent(slug,both)
expect(seen.viewer).toEqual({isOrganizer:true,registrationId:registration.id})
expect(seen.registrations.map(person=>person.phone)).toEqual(['13800000001','13800000009'])
expect((await getEvent(slug,{registration:both.registration})).viewer).toEqual({isOrganizer:false,registrationId:registration.id})
await deleteRegistration(slug,registration.id,{registration:both.registration})
const after=await getEvent(slug,both)
expect(after.viewer).toEqual({isOrganizer:true,registrationId:null})
expect(after.registrations.map(person=>person.nickname)).toEqual(['土豆'])
})
it('报名不按凭证去重：同一个人换昵称再报会多占一个名额',async()=>{
const {slug}=await createEvent({...form,capacity:3})
await register(slug,{nickname:'西瓜',phone:'13800000009'})
await register(slug,{nickname:'西瓜二',phone:'13800000009'})
expect((await getEvent(slug)).registeredCount).toBe(2)
})

describe('昵称按共享的 normalizeNickname 处理',()=>{
const signup=async(nickname:string,capacity=3)=>{
const {slug}=await createEvent({...form,capacity})
return {slug,result:register(slug,{nickname,phone:friend.phone})}
}
it.each(['土豆\n','\n土豆','\t土豆','土豆\r\n','土\n豆','土\u2028豆','土豆\u2029','\u0001土豆','土\u009f豆'])('首尾或中间有换行、控制字符 %j：不能用的字符',async nickname=>{
const {slug,result}=await signup(nickname)
await expect(result).rejects.toEqual({code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_INVALID_CHAR'}})
expect((await getEvent(slug)).registeredCount).toBe(0)
})
it.each(['','   ','　','\u200b\u200b','\u200d','\ufe0f',' \u2800 '])('空或只有空白、看不见的字符 %j：请填写昵称',async nickname=>{
await expect((await signup(nickname)).result).rejects.toEqual({code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_REQUIRED'}})
})
it('看不见的字符被去掉、首尾空白被去掉后入库和判重',async()=>{
const {slug,result}=await signup(' 　土\u200b豆\ufeff 　')
expect((await result).registration.nickname).toBe('土豆')
await expect(register(slug,{nickname:'土\u00ad豆',phone:'13800000002'})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_TAKEN'}})
expect((await register(slug,{nickname:'土\u200d豆',phone:'13800000002'})).registration.nickname).toBe('土\u200d豆')
})
it('长度按清理后的字数算：12 个可以，13 个太长',async()=>{
const {slug,result}=await signup('一二三四五六\u200b七八九十甲乙')
expect(Array.from((await result).registration.nickname)).toHaveLength(12)
await expect(register(slug,{nickname:'一二三四五六七八九十甲乙丙',phone:'13800000002'})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_TOO_LONG'}})
})
it('昵称只报最先命中的一个原因，同时带上手机号的原因',async()=>{
const {result}=await signup('一二三四五六七八九十甲乙丙\n')
await expect(result).rejects.toMatchObject({fields:{nickname:'NICKNAME_INVALID_CHAR'}})
const {slug}=await createEvent(form)
await expect(register(slug,{nickname:' ',phone:'1'})).rejects.toEqual({code:'VALIDATION_FAILED',fields:{nickname:'NICKNAME_REQUIRED',phone:'PHONE_INVALID'}})
})
it('含 NUL 是请求格式错误，孤立代理项换成替换字符',async()=>{
await expect((await signup('土\u0000豆')).result).rejects.toEqual({code:'BAD_REQUEST'})
expect((await (await signup('土\ud800豆')).result).registration.nickname).toBe('土\ufffd豆')
expect((await (await signup('🎾球友')).result).registration.nickname).toBe('🎾球友')
})
})
it('检查顺序：已开始先于已报满；报满先于字段类型不对；类型不对先于格式错误',async()=>{
// @ts-expect-error 模拟不符合约定的调用
await expect(register('demo-full',{nickname:1,phone:''})).rejects.toEqual({code:'EVENT_FULL'})
// @ts-expect-error 模拟不符合约定的调用
await expect(register('demo-open',{nickname:1,phone:''})).rejects.toEqual({code:'BAD_REQUEST'})
const {slug}=await createEvent(form)
await register(slug,friend)
vi.useFakeTimers({toFake:['Date'],now:Date.now()+2*86400000})
await expect(register(slug,{nickname:'',phone:''})).rejects.toEqual({code:'EVENT_STARTED'})
vi.useRealTimers()
})
