import type {RouteRecordRaw} from 'vue-router'
import CreatePage from './pages/CreatePage.vue'
import CreatedPage from './pages/CreatedPage.vue'
import EventPage from './pages/EventPage.vue'
import LoadState from './components/LoadState.vue'

export const routes:RouteRecordRaw[]=[
{path:'/',component:CreatePage},
{path:'/e/:slug/created',component:CreatedPage,props:true},
{path:'/e/:slug',component:EventPage,props:true},
// 不完整或不认识的地址（比如 /e/）也给出“没找到这个活动”，不留一张空白页。
{path:'/:pathMatch(.*)*',component:LoadState,props:{status:'missing'}}
]
