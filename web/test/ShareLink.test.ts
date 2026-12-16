// @vitest-environment happy-dom
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {mount,flushPromises,RouterLinkStub} from '@vue/test-utils'
import ShareLink from '../src/components/ShareLink.vue'

const link=location.origin+'/e/demo'
function share(compact=false){
return mount(ShareLink,{props:{slug:'demo',compact},attachTo:document.body,global:{stubs:{RouterLink:RouterLinkStub}}})
}
// 局域网 http 下没有 navigator.clipboard。
function clipboard(writeText?:(text:string)=>Promise<void>){
vi.stubGlobal('navigator',{clipboard:writeText&&{writeText}})
}
beforeEach(()=>{
vi.useFakeTimers()
document.execCommand=vi.fn(()=>false)
})
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();document.body.innerHTML=''})

it('显示只读的报名链接和查看活动页',()=>{
const view=share()
const field=view.get('input')
expect(field.element.value).toBe(link)
expect(field.element.readOnly).toBe(true)
expect(view.getComponent(RouterLinkStub).props('to')).toBe('/e/demo')
expect(view.text()).not.toContain('你是发起人')
})
it('复制成功显示已复制，2 秒后恢复',async()=>{
const writeText=vi.fn().mockResolvedValue(undefined)
clipboard(writeText)
const view=share()
await view.get('button').trigger('click')
await flushPromises()
expect(writeText).toHaveBeenCalledWith(link)
expect(view.get('button').text()).toBe('已复制')
await vi.advanceTimersByTimeAsync(1999)
expect(view.get('button').text()).toBe('已复制')
await vi.advanceTimersByTimeAsync(1)
expect(view.get('button').text()).toBe('复制链接')
})
it('连点两次从第二次起重新计 2 秒',async()=>{
clipboard(vi.fn().mockResolvedValue(undefined))
const view=share()
await view.get('button').trigger('click')
await flushPromises()
await vi.advanceTimersByTimeAsync(1500)
await view.get('button').trigger('click')
await flushPromises()
await vi.advanceTimersByTimeAsync(1500)
expect(view.get('button').text()).toBe('已复制')
await vi.advanceTimersByTimeAsync(500)
expect(view.get('button').text()).toBe('复制链接')
})
it.each([['没有 clipboard',undefined],['clipboard 被拒绝',()=>Promise.reject(new Error('denied'))]])('%s 时退回 execCommand',async(_,writeText)=>{
clipboard(writeText)
const copy=vi.fn(()=>true)
document.execCommand=copy
const view=share()
await view.get('button').trigger('click')
await flushPromises()
expect(copy).toHaveBeenCalledWith('copy')
expect(view.get('button').text()).toBe('已复制')
expect(document.querySelectorAll('textarea')).toHaveLength(0)
})
it('都复制不了时让链接可以长按选中',async()=>{
clipboard()
const view=share()
await view.get('button').trigger('click')
await flushPromises()
expect(view.get('button').text()).toBe('复制链接')
expect(view.text()).toContain('长按选中并复制链接')
expect(document.activeElement).toBe(view.get('input').element)
})
it('execCommand 抛错也算复制失败',async()=>{
clipboard()
document.execCommand=vi.fn(()=>{throw new Error('unsupported')})
const view=share()
await view.get('button').trigger('click')
await flushPromises()
expect(view.text()).toContain('长按选中并复制链接')
})
it('发起人提示条平时不显示链接框，复制不了才显示',async()=>{
clipboard()
const view=share(true)
expect(view.text()).toContain('你是发起人')
expect(view.find('input').exists()).toBe(false)
expect(view.findComponent(RouterLinkStub).exists()).toBe(false)
await view.get('button').trigger('click')
await flushPromises()
expect(view.get('input').element.value).toBe(link)
})
it('卸载后不再改状态',async()=>{
clipboard(vi.fn().mockResolvedValue(undefined))
const view=share()
await view.get('button').trigger('click')
await flushPromises()
view.unmount()
expect(vi.getTimerCount()).toBe(0)
})
