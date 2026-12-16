import { createApp } from 'vue'
import {createRouter,createWebHistory} from 'vue-router'
import App from './App.vue'
import {routes} from './routes'
import './style.css'

const router=createRouter({history:createWebHistory(),routes,scrollBehavior:()=>({top:0})})
createApp(App).use(router).mount('#app')
