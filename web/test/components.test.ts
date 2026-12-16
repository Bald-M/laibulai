// @vitest-environment happy-dom
import {expect,it,describe} from 'vitest'
import {nextTick} from 'vue'
import {mount} from '@vue/test-utils'
import EventSeats from '../src/components/EventSeats.vue'
import EventSummary from '../src/components/EventSummary.vue'
import LoadState from '../src/components/LoadState.vue'
import ConfirmSheet from '../src/components/ConfirmSheet.vue'
import {localTime} from '../src/forms'
import {publicEvent,organizerEvent} from './helpers'

describe('EventSeats',()=>{
it('已报的是昵称首字，空位留空，显示还剩几个',()=>{
const seats=mount(EventSeats,{props:{event:publicEvent(5)}})
expect(seats.text()).toContain('已报 5 / 8')
expect(seats.text()).toContain('还剩 3 个')
expect(seats.findAll('.seats span')).toHaveLength(8)
expect(seats.findAll('.seats .taken').map(seat=>seat.text())).toEqual(['土','番','玉','南','茄'])
expect(seats.get('ul[aria-label="报名名单"]').findAll('li').map(tag=>tag.text())).toEqual(['土豆','番茄','玉米','南瓜','茄子'])
})
it('自己的座位和昵称有标记',()=>{
const seats=mount(EventSeats,{props:{event:publicEvent(3,{},'r2')}})
expect(seats.findAll('.seats .mine').map(seat=>seat.text())).toEqual(['番'])
expect(seats.findAll('li').map(tag=>tag.text())).toEqual(['土豆','番茄（你）','玉米'])
expect(seats.findAll('li.mine').map(tag=>tag.text())).toEqual(['番茄（你）'])
})
it.each([{capacity:3,started:false},{capacity:8,started:true}])('报满或开始后保留按报名先后排列的公开标签 %o',overrides=>{
const event=publicEvent(3,overrides)
event.registrations[0]!.nickname='小王、小李'
const seats=mount(EventSeats,{props:{event}})
expect(seats.findAll('li').map(tag=>tag.text())).toEqual(['小王、小李','番茄','玉米'])
expect(seats.find('li.mine').exists()).toBe(false)
})
it('超过 24 人仍显示完整名单，自己的标签跟随报名身份更新',async()=>{
const event=publicEvent(25,{capacity:25},'r25')
event.registrations[24]!.nickname='一二三四五六七八九十甲乙'
const seats=mount(EventSeats,{props:{event}})
expect(seats.findAll('li')).toHaveLength(25)
expect(seats.get('li.mine').text()).toBe('一二三四五六七八九十甲乙（你）')
expect(seats.find('.seats .mine').exists()).toBe(false)
await seats.setProps({event:publicEvent(2)})
expect(seats.findAll('li').map(tag=>tag.text())).toEqual(['土豆','番茄'])
expect(seats.find('.mine').exists()).toBe(false)
})
it('超宽昵称各保留一个完整标签，自己的标记不丢失',()=>{
const event=publicEvent(3,{},'r2')
const dash='\u2e3b'.repeat(12),ligature='\ufdfd'.repeat(12)
event.registrations[0]!.nickname=dash
event.registrations[1]!.nickname=ligature
const list=mount(EventSeats,{props:{event}}).get('ul')
expect(list.findAll('li').map(tag=>tag.text())).toEqual([dash,ligature+'（你）','玉米'])
expect(list.get('li.mine').text()).toBe(ligature+'（你）')
})
it('公开标签只展示昵称，不带手机号或操作入口',()=>{
const event=publicEvent(2)
// 模拟运行时多出私有字段，标签仍只取昵称。
Object.assign(event.registrations[0]!,{phone:'13800000001'})
const list=mount(EventSeats,{props:{event}}).get('ul')
expect(list.findAll('li').map(tag=>tag.text())).toEqual(['土豆','番茄'])
expect(list.html()).not.toContain('1380000')
expect(list.find('a,button,[tabindex]').exists()).toBe(false)
})
it('昵称首字按完整字符取',()=>{
const event=publicEvent(1)
event.registrations[0]!.nickname='🎾球友'
expect(mount(EventSeats,{props:{event}}).find('.taken').text()).toBe('🎾')
})
it('报满或已开始不显示还剩几个',()=>{
expect(mount(EventSeats,{props:{event:publicEvent(8)}}).text()).not.toContain('还剩')
expect(mount(EventSeats,{props:{event:publicEvent(5,{started:true})}}).text()).not.toContain('还剩')
})
it.each([[24,24,false],[25,24,true],[99,24,true]])('名额 %i 显示 %i 个座位',(capacity,count,more)=>{
const seats=mount(EventSeats,{props:{event:publicEvent(2,{capacity})}})
expect(seats.findAll('.seats span')).toHaveLength(count)
expect(seats.text().includes(`还有 ${capacity-24} 个`)).toBe(more)
})
it('发起人视角不显示公开名单，没人报名时有提示',()=>{
const empty=mount(EventSeats,{props:{event:organizerEvent(0)}})
expect(empty.text()).toContain('还没有人报名，把链接发给朋友吧。')
expect(empty.findAll('.seats .taken')).toHaveLength(0)
const some=mount(EventSeats,{props:{event:organizerEvent(2)}})
expect(some.text()).not.toContain('还没有人报名')
expect(some.find('ul').exists()).toBe(false)
expect(some.text()).not.toContain('土豆')
})
it('朋友视角没人报名时不显示发起人的提示',()=>{
const seats=mount(EventSeats,{props:{event:publicEvent(0)}})
expect(seats.text()).not.toContain('还没有人报名')
expect(seats.find('ul').exists()).toBe(false)
})
})

describe('EventSummary',()=>{
it('活动页显示名称、时间、地点和说明',()=>{
const event=publicEvent()
const summary=mount(EventSummary,{props:{event}})
expect(summary.find('h1').text()).toBe(event.title)
expect(summary.text()).toContain(localTime(event.startAt))
expect(summary.text()).toContain(event.location)
expect(summary.text()).toContain(event.description)
expect(summary.text()).not.toContain('名额')
})
it('没有说明时不留空行',()=>{
expect(mount(EventSummary,{props:{event:publicEvent(5,{description:''})}}).find('.description').exists()).toBe(false)
})
it('摘要卡片显示名额，不显示说明',()=>{
const summary=mount(EventSummary,{props:{event:organizerEvent(0),compact:true}})
expect(summary.text()).toContain('名额 8 人')
expect(summary.text()).not.toContain('自带球拍')
})
})

describe('LoadState',()=>{
it('加载中是骨架屏',()=>{
const state=mount(LoadState,{props:{status:'loading'}})
expect(state.find('[role=status]').exists()).toBe(true)
expect(state.find('button').exists()).toBe(false)
})
it('没找到活动没有重试按钮',()=>{
const state=mount(LoadState,{props:{status:'missing'}})
expect(state.text()).toContain('没找到这个活动')
expect(state.text()).toContain('链接可能不完整，找发起人再要一次。')
expect(state.find('button').exists()).toBe(false)
})
it('加载失败可以重新加载',async()=>{
const state=mount(LoadState,{props:{status:'failed'}})
expect(state.text()).toContain('加载失败')
expect(state.text()).toContain('检查网络后再试一次。')
await state.get('button').trigger('click')
expect(state.emitted('retry')).toHaveLength(1)
})
})

describe('ConfirmSheet',()=>{
const props={remove:true,nickname:'土豆',busy:false,failed:false}
it('移除确认的文案和两个按钮',async()=>{
const sheet=mount(ConfirmSheet,{props,attachTo:document.body})
expect(sheet.get('dialog').element.open).toBe(true)
expect(sheet.get('h2').text()).toBe('移除“土豆”？')
const [confirm,dismiss]=sheet.findAll('button')
expect(confirm!.text()).toBe('移除')
expect(dismiss!.text()).toBe('先不移除')
await confirm!.trigger('click')
await dismiss!.trigger('click')
expect(sheet.emitted()).toMatchObject({confirm:[[]],dismiss:[[]]})
sheet.unmount()
})
it('取消报名确认的文案',()=>{
const sheet=mount(ConfirmSheet,{props:{...props,remove:false},attachTo:document.body})
expect(sheet.get('h2').text()).toBe('取消报名？')
expect(sheet.findAll('button').map(button=>button.text())).toEqual(['取消报名','先不取消'])
sheet.unmount()
})
it.each([[true,'正在移除…'],[false,'正在取消…']])('提交中按钮不可点，也不能关掉弹层',async(remove,label)=>{
const sheet=mount(ConfirmSheet,{props:{...props,remove,busy:true},attachTo:document.body})
const [confirm,dismiss]=sheet.findAll('button')
expect(confirm!.text()).toBe(label)
expect(confirm!.element.disabled&&dismiss!.element.disabled).toBe(true)
await sheet.get('dialog').trigger('click')
await sheet.get('dialog').trigger('cancel')
expect(sheet.emitted('dismiss')).toBeUndefined()
sheet.unmount()
})
it.each([[true,'没移除成，再试一次'],[false,'没取消成，再试一次']])('失败提示在确认按钮上方，按钮可以再点',(remove,message)=>{
const sheet=mount(ConfirmSheet,{props:{...props,remove,failed:true},attachTo:document.body})
const alert=sheet.get('[role=alert]')
expect(alert.text()).toBe(message)
expect(alert.element.nextElementSibling).toBe(sheet.findAll('button')[0]!.element)
expect(sheet.findAll('button')[0]!.element.disabled).toBe(false)
sheet.unmount()
})
it('弹层被浏览器直接关掉（连按两次 Esc）时通知页面，之后可以重新打开',async()=>{
const sheet=mount(ConfirmSheet,{props,attachTo:document.body})
sheet.get('dialog').element.close()
await nextTick()
expect(sheet.emitted('dismiss')).toHaveLength(1)
sheet.unmount()
})
it('提交中被浏览器直接关掉：弹层重新打开，不通知关闭，失败提示还看得到',async()=>{
const sheet=mount(ConfirmSheet,{props:{...props,busy:true},attachTo:document.body})
sheet.get('dialog').element.close()
await nextTick()
expect(sheet.get('dialog').element.open).toBe(true)
expect(sheet.emitted('dismiss')).toBeUndefined()
await sheet.setProps({busy:false,failed:true})
expect(sheet.get('[role=alert]').text()).toBe('没移除成，再试一次')
expect(sheet.findAll('button')[0]!.element.disabled).toBe(false)
sheet.unmount()
})
it('页面关掉弹层（卸载）时不会重新打开，也不多发通知',()=>{
const sheet=mount(ConfirmSheet,{props:{...props,busy:true},attachTo:document.body})
const dialog=sheet.get('dialog').element
sheet.unmount()
expect(dialog.open).toBe(false)
expect(sheet.emitted('dismiss')).toBeUndefined()
})
it('点遮罩或按返回键关闭，点面板里面不关',async()=>{
const sheet=mount(ConfirmSheet,{props,attachTo:document.body})
await sheet.get('.panel').trigger('click')
expect(sheet.emitted('dismiss')).toBeUndefined()
await sheet.get('dialog').trigger('click')
await sheet.get('dialog').trigger('cancel')
expect(sheet.emitted('dismiss')).toHaveLength(2)
sheet.unmount()
})
})
