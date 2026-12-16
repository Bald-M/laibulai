import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {identity,saveOrganizer,saveRegistration,forgetRegistration} from '../src/storage'
const data=new Map<string,string>()
beforeEach(()=>{data.clear();vi.stubGlobal('localStorage',{getItem:(key:string)=>data.get(key),setItem:(key:string,value:string)=>data.set(key,value)})})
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
