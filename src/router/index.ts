import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'
import Library from '../views/Library.vue'
import Echo from '../views/Echo.vue'
import Home from '../views/Home.vue'
import Records from '../views/Records.vue'
import Learn from '../views/Learn.vue'
import PulseCourse from '../views/PulseCourse.vue'

// 打"解压双击就能玩"的离线包时，走 hash 路由，否则 file:// 下刷新和跳转都会失效
const history = import.meta.env.VITE_HASH_ROUTER === '1' ? createWebHashHistory() : createWebHistory()

export const router = createRouter({
  history,
  routes: [
    { path: '/', name: 'home', component: Home },
    { path: '/quick', component: () => import('../views/Quick.vue') },
    { path: '/quick/report/:id', component: () => import('../views/QuickReport.vue') },
    { path: '/learn/L1', component: PulseCourse },
    { path: '/learn/L2', component: PulseCourse, props: { durationUnit: true } },
    { path: '/library', component: Library },
    { path: '/learn/L3', component: Echo },
    { path: '/learn/:id', name: 'learn', component: Learn },
    { path: '/records', name: 'records', component: Records },
    { path: '/admin', name: 'admin', component: () => import('../views/Admin.vue') },
  ],
})
