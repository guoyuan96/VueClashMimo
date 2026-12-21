import { createApp } from 'vue'
import App from './App.vue'
// 界面未捕获错误只回传后端写 logs/error.log，界面不弹红框（同错 60 秒一次）
let last='', lastAt=0
function reportError(t){ const m=String(t||'').slice(0,2000); if(!m||(m===last&&Date.now()-lastAt<60000))return; last=m; lastAt=Date.now(); try{ window.api?.invoke('client-error', m).catch(()=>{}) }catch{} }
window.addEventListener('error', e=>reportError(e.message||'界面未捕获错误'))
window.addEventListener('unhandledrejection', e=>reportError(e.reason?.message||e.reason||'界面未处理 Promise 拒绝'))
createApp(App).mount('#app')
