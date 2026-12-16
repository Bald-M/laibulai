import { createApp } from 'vue'
import {createRouter,createWebHistory} from 'vue-router'
import App from './App.vue'
import CreatePage from './pages/CreatePage.vue'
import CreatedPage from './pages/CreatedPage.vue'
import EventPage from './pages/EventPage.vue'
import './style.css'

const router=createRouter({history:createWebHistory(),routes:[
{path:'/',component:CreatePage},
{path:'/e/:slug/created',component:CreatedPage,props:true},
{path:'/e/:slug',component:EventPage,props:true}
],scrollBehavior:()=>({top:0})})
createApp(App).use(router).mount('#app')
