// @vitest-environment happy-dom
import {beforeEach,expect,it,vi} from 'vitest'
import {flushPromises} from '@vue/test-utils'
import {useEvent} from '../src/useEvent'
import {api} from '../src/api'
import {identity,saveOrganizer,saveRegistration} from '../src/storage'
import {publicEvent,token,breakStorage} from './helpers'

vi.mock('../src/api',async original=>({...await original<typeof import('../src/api')>(),api:{getEvent:vi.fn()}}))
const getEvent=vi.mocked(api.getEvent)
const registration={id:'r1',nickname:'土豆',token}
beforeEach(()=>{localStorage.clear();getEvent.mockReset()})

it('先是加载中，读到后给出活动，并带上本地凭证',async()=>{
saveOrganizer('demo',token)
getEvent.mockResolvedValue(publicEvent())
const {event,status}=useEvent('demo')
expect(status.value).toBe('loading')
expect(event.value).toBeUndefined()
await flushPromises()
expect(event.value?.title).toBe('周六羽毛球局')
expect(getEvent).toHaveBeenCalledWith('demo',{organizerToken:token})
})
it('活动不存在是没找到，其他失败是加载失败',async()=>{
getEvent.mockRejectedValueOnce({code:'EVENT_NOT_FOUND'})
const missing=useEvent('demo')
await flushPromises()
expect(missing.status.value).toBe('missing')
for(const error of [{code:'INTERNAL'},{code:'NOT_FOUND'},new TypeError()]){
getEvent.mockRejectedValueOnce(error)
const failed=useEvent('demo')
await flushPromises()
expect(failed.status.value).toBe('failed')
expect(failed.event.value).toBeUndefined()
}
})
it('重新加载先回到加载中，成功后恢复',async()=>{
getEvent.mockRejectedValueOnce(new TypeError())
const {event,status,reload}=useEvent('demo')
await flushPromises()
getEvent.mockResolvedValue(publicEvent())
const again=reload()
expect(status.value).toBe('loading')
await again
expect(event.value?.slug).toBe('demo')
})
it('报名已被移除时清掉本地报名，保留发起人凭证',async()=>{
saveOrganizer('demo',token)
saveRegistration('demo',registration)
getEvent.mockResolvedValue(publicEvent(5,{},null))
useEvent('demo')
await flushPromises()
expect(identity('demo')).toEqual({organizerToken:token})
})
it('报名还在或读取失败时不清本地报名',async()=>{
saveRegistration('demo',registration)
getEvent.mockResolvedValueOnce(publicEvent(5,{},'r1'))
useEvent('demo')
await flushPromises()
getEvent.mockRejectedValueOnce({code:'EVENT_NOT_FOUND'})
useEvent('demo')
await flushPromises()
getEvent.mockRejectedValueOnce(new TypeError())
useEvent('demo')
await flushPromises()
expect(identity('demo').registration).toEqual(registration)
})
it('操作后的刷新：读到才替换，读不到保留原来的活动，不回到骨架屏',async()=>{
getEvent.mockResolvedValue(publicEvent(5))
const {event,status,refresh}=useEvent('demo')
await flushPromises()
getEvent.mockRejectedValueOnce(new TypeError())
const failed=refresh()
expect(event.value?.registeredCount).toBe(5)
expect(await failed).toBe(false)
expect(event.value?.registeredCount).toBe(5)
expect(status.value).toBe('loading')
getEvent.mockRejectedValueOnce({code:'EVENT_NOT_FOUND'})
expect(await refresh()).toBe(false)
expect(event.value?.registeredCount).toBe(5)
getEvent.mockResolvedValue(publicEvent(6))
expect(await refresh()).toBe(true)
expect(event.value?.registeredCount).toBe(6)
})
it('清本地报名时存储写不进去，读取照常成功',async()=>{
saveRegistration('demo',registration)
const restore=breakStorage()
getEvent.mockResolvedValue(publicEvent(5,{},null))
const {event,status}=useEvent('demo')
await flushPromises()
expect(event.value?.slug).toBe('demo')
expect(status.value).toBe('loading')
expect(identity('demo')).toEqual({})
restore()
})
