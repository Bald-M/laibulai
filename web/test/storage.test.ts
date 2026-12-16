import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {identity,saveOrganizer,saveRegistration,forgetRegistration,unsaved} from '../src/storage'
const data=new Map<string,string>()
let blocked=false
beforeEach(()=>{
blocked=false
data.clear()
vi.stubGlobal('localStorage',{getItem:(key:string)=>data.get(key),setItem:(key:string,value:string)=>{
if(blocked)throw new DOMException('denied','QuotaExceededError')
data.set(key,value)
}})
})
afterEach(()=>{vi.unstubAllGlobals()})
// 凭证是 43 位 base64url（32 字节），和接口发下来的格式一致。
const O='o-_'+'A'.repeat(40),R='r'.repeat(43)
const registration={id:'1',nickname:'土豆',token:R}
it('凭证按活动隔离，清掉报名保留发起人',()=>{
const organizerToken=O
saveOrganizer('a',organizerToken)
saveRegistration('a',{...registration,...{phone:'13800000001'}})
expect(data.get('laibulai:event:a')).not.toContain('phone')
expect(identity('b')).toEqual({})
forgetRegistration('a',registration)
expect(identity('a')).toEqual({organizerToken})
})
it('延迟的响应不清理另一标签页的新报名',()=>{
saveRegistration('a',registration)
forgetRegistration('a',{...registration,id:'2'})
expect(identity('a').registration).toEqual(registration)
})
it('忽略损坏的记录',()=>{
data.set('laibulai:event:a','{')
expect(identity('a')).toEqual({})
})
it('发起人自己报名：两种凭证合并存在同一个活动下，先后顺序不影响',()=>{
saveRegistration('a',registration)
saveOrganizer('a',O)
expect(identity('a')).toEqual({organizerToken:O,registration})
saveRegistration('a',{...registration,id:'2'})
expect(identity('a')).toEqual({organizerToken:O,registration:{...registration,id:'2'}})
expect(identity('b')).toEqual({})
})

it('写入成功返回 true，没有未存下的身份',()=>{
expect(saveOrganizer('ok',O)).toBe(true)
expect(saveRegistration('ok',registration)).toBe(true)
expect(forgetRegistration('ok',registration)).toBe(true)
expect(unsaved('ok')).toEqual({organizer:false,registration:false})
})
it('发起人凭证写不进去：不抛错，返回 false，当前页面里仍然认得，存储里没有',()=>{
blocked=true
expect(saveOrganizer('w1',O)).toBe(false)
expect(identity('w1')).toEqual({organizerToken:O})
expect(unsaved('w1')).toEqual({organizer:true,registration:false})
expect(data.has('laibulai:event:w1')).toBe(false)
expect(identity('other')).toEqual({})
})
it('报名凭证写不进去：已存下的发起人凭证不受影响，两种身份都还有效',()=>{
saveOrganizer('w2',O)
blocked=true
expect(saveRegistration('w2',registration)).toBe(false)
expect(identity('w2')).toEqual({organizerToken:O,registration})
expect(unsaved('w2')).toEqual({organizer:false,registration:true})
expect(JSON.parse(data.get('laibulai:event:w2')!)).toEqual({organizerToken:O})
})
it('两种凭证都没存下，取消报名后只剩发起人身份，仍标着没存下',()=>{
blocked=true
saveOrganizer('w3',O)
saveRegistration('w3',registration)
expect(unsaved('w3')).toEqual({organizer:true,registration:true})
expect(forgetRegistration('w3',registration)).toBe(false)
expect(identity('w3')).toEqual({organizerToken:O})
expect(unsaved('w3')).toEqual({organizer:true,registration:false})
})
it('清掉报名时写不进去：不抛错，当前页面不再带旧的报名凭证',()=>{
saveRegistration('w4',registration)
blocked=true
expect(forgetRegistration('w4',registration)).toBe(false)
expect(identity('w4')).toEqual({})
expect(unsaved('w4')).toEqual({organizer:false,registration:false})
})
it('之后又能写了：下一次写入把全部凭证存下，提醒条件消失',()=>{
blocked=true
saveOrganizer('w5',O)
blocked=false
expect(saveRegistration('w5',registration)).toBe(true)
expect(unsaved('w5')).toEqual({organizer:false,registration:false})
expect(JSON.parse(data.get('laibulai:event:w5')!)).toEqual({organizerToken:O,registration})
})
it('内存里的凭证改不到：拿到的是副本',()=>{
blocked=true
saveRegistration('w6',registration)
const copy=identity('w6')
copy.registration!.token='changed'
delete copy.registration
expect(identity('w6').registration).toEqual(registration)
})

const put=(slug:string,value:unknown)=>data.set('laibulai:event:'+slug,JSON.stringify(value))
it.each([['42 位',O.slice(1)],['44 位',O+'A'],['空串',''],['带换行',O.slice(1)+'\n'],['换行在中间',O.slice(0,20)+'\n'+O.slice(21)],['带中文',O.slice(1)+'豆'],['带空格',' '+O.slice(1)],['带加号',O.slice(1)+'+'],['带等号',O.slice(1)+'=']])('存着的发起人凭证格式不对（%s）：当作没有，报名身份照常',(_,organizerToken)=>{
put('f1',{organizerToken,registration})
expect(identity('f1')).toEqual({registration})
})
it.each([['42 位',R.slice(1)],['44 位',R+'r'],['带换行',R.slice(1)+'\n'],['带中文',R.slice(1)+'豆'],['带斜杠',R.slice(1)+'/']])('存着的报名凭证格式不对（%s）：当作没有，发起人身份照常',(_,token)=>{
put('f2',{organizerToken:O,registration:{...registration,token}})
expect(identity('f2')).toEqual({organizerToken:O})
})
it('两种凭证都合法：都读得出来（字母、数字、减号、下划线）',()=>{
const token='aZ09-_'+'b'.repeat(37)
put('f3',{organizerToken:token,registration:{...registration,token}})
expect(identity('f3')).toEqual({organizerToken:token,registration:{...registration,token}})
})
it('凭证类型不对或缺字段：当作没有',()=>{
put('f4',{organizerToken:123,registration:{id:'1',nickname:'土豆'}})
expect(identity('f4')).toEqual({})
put('f4',{organizerToken:[O],registration:{id:1,nickname:'土豆',token:R}})
expect(identity('f4')).toEqual({})
})
