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
const registration={id:'1',nickname:'土豆',token:crypto.getRandomValues(new Uint32Array(4)).join('')}
it('凭证按活动隔离，清掉报名保留发起人',()=>{
const organizerToken=crypto.getRandomValues(new Uint32Array(4)).join('')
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
saveOrganizer('a','o')
expect(identity('a')).toEqual({organizerToken:'o',registration})
saveRegistration('a',{...registration,id:'2'})
expect(identity('a')).toEqual({organizerToken:'o',registration:{...registration,id:'2'}})
expect(identity('b')).toEqual({})
})

it('写入成功返回 true，没有未存下的身份',()=>{
expect(saveOrganizer('ok','o')).toBe(true)
expect(saveRegistration('ok',registration)).toBe(true)
expect(forgetRegistration('ok',registration)).toBe(true)
expect(unsaved('ok')).toEqual({organizer:false,registration:false})
})
it('发起人凭证写不进去：不抛错，返回 false，当前页面里仍然认得，存储里没有',()=>{
blocked=true
expect(saveOrganizer('w1','o')).toBe(false)
expect(identity('w1')).toEqual({organizerToken:'o'})
expect(unsaved('w1')).toEqual({organizer:true,registration:false})
expect(data.has('laibulai:event:w1')).toBe(false)
expect(identity('other')).toEqual({})
})
it('报名凭证写不进去：已存下的发起人凭证不受影响，两种身份都还有效',()=>{
saveOrganizer('w2','o')
blocked=true
expect(saveRegistration('w2',registration)).toBe(false)
expect(identity('w2')).toEqual({organizerToken:'o',registration})
expect(unsaved('w2')).toEqual({organizer:false,registration:true})
expect(JSON.parse(data.get('laibulai:event:w2')!)).toEqual({organizerToken:'o'})
})
it('两种凭证都没存下，取消报名后只剩发起人身份，仍标着没存下',()=>{
blocked=true
saveOrganizer('w3','o')
saveRegistration('w3',registration)
expect(unsaved('w3')).toEqual({organizer:true,registration:true})
expect(forgetRegistration('w3',registration)).toBe(false)
expect(identity('w3')).toEqual({organizerToken:'o'})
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
saveOrganizer('w5','o')
blocked=false
expect(saveRegistration('w5',registration)).toBe(true)
expect(unsaved('w5')).toEqual({organizer:false,registration:false})
expect(JSON.parse(data.get('laibulai:event:w5')!)).toEqual({organizerToken:'o',registration})
})
it('内存里的凭证改不到：拿到的是副本',()=>{
blocked=true
saveRegistration('w6',registration)
const copy=identity('w6')
copy.registration!.token='changed'
delete copy.registration
expect(identity('w6').registration).toEqual(registration)
})
