import {expect,it} from 'vitest'
import {createRouter,createMemoryHistory} from 'vue-router'
import {routes} from '../src/routes'
import CreatePage from '../src/pages/CreatePage.vue'
import CreatedPage from '../src/pages/CreatedPage.vue'
import EventPage from '../src/pages/EventPage.vue'
import LoadState from '../src/components/LoadState.vue'

const router=createRouter({history:createMemoryHistory(),routes})
const page=(path:string)=>router.resolve(path).matched[0]
it.each([['/',CreatePage],['/e/abc',EventPage],['/e/abc/created',CreatedPage]])('%s 进对应页面',(path,component)=>{
expect(page(path)?.components?.default).toBe(component)
})
it.each(['/e/','/e','/e/abc/created/more','/nothing','/e/abc/other'])('不完整或不认识的地址 %s 显示没找到这个活动',path=>{
expect(page(path)?.components?.default).toBe(LoadState)
expect(page(path)?.props.default).toEqual({status:'missing'})
})
