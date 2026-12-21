import { createApp } from 'vue'
import App from './App.vue'

// 错误分两类（2026-12-21 首页空白复盘后定）：
// 1) 普通业务错误（App.vue 里 err/logErr 处理的，如接口未加载、查询失败）只回传后端写
//    logs/error.log，界面不弹框、不闪——这条规矩不变，本文件不碰 logErr。
// 2) 影响全局的未捕获错误（mount/setup 抛错、window error、unhandledrejection、
//    Vue errorHandler、挂载后自检发现界面空白）不能再只写 log 让用户对着白屏猜：
//    直接用原生 DOM 弹框把错误信息显示出来（Vue 已挂不上去时弹框也不能靠 Vue 渲染），
//    同时照旧回传 client-error 写 error.log。
// reportError 去重不变：同一错误 60 秒内只回传一次写 log；弹框不走这个去重，
// 免得 log 去重把弹框也吞掉（弹框自身只更新同一块，不叠多个）。
let last = '', lastAt = 0
function reportError(t) {
  const m = String(t || '').slice(0, 2000)
  if (!m || (m === last && Date.now() - lastAt < 60000)) return
  last = m; lastAt = Date.now()
  try { window.api?.invoke('client-error', m).catch(() => {}) } catch {}
}

function errorText(e, fallback) {
  const raw = e?.stack || e?.message || e || fallback
  return String(raw).slice(0, 2000)
}

// 原生 DOM 弹框：内联样式（App 的 CSS 可能根本没加载/没挂载），错误文本一律 textContent
// 写入不拼 innerHTML，错误内容里带什么都不会被当 HTML 解析。弹框函数自身绝不抛错，
// 否则 window error 监听里再抛会循环。
function showGlobalError(text) {
  try {
    const msg = String(text || '未知错误').slice(0, 2000)
    const render = () => {
      try {
        let box = document.getElementById('global-error-modal')
        if (box) { // 已有弹框：更新为最新错误，不叠新框
          const pre = box.querySelector('[data-global-error-text]')
          if (pre) pre.textContent = msg
          return
        }
        box = document.createElement('div')
        box.id = 'global-error-modal'
        box.setAttribute('role', 'alertdialog')
        box.setAttribute('aria-label', '界面出错')
        box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei UI",sans-serif'
        const card = document.createElement('div')
        card.style.cssText = 'max-width:min(640px,92vw);max-height:86vh;overflow:auto;background:#fff;color:#1a1a1a;border-radius:14px;padding:20px 22px;box-shadow:0 18px 50px rgba(0,0,0,.35)'
        const title = document.createElement('div')
        title.textContent = '界面出错了'
        title.style.cssText = 'font-size:17px;font-weight:700;margin-bottom:10px'
        const pre = document.createElement('pre')
        pre.setAttribute('data-global-error-text', '')
        pre.textContent = msg
        pre.style.cssText = 'margin:0;white-space:pre-wrap;word-break:break-word;font-size:13px;line-height:1.55;background:#fdf2f2;border:1px solid #f3c2c2;border-radius:10px;padding:12px 14px'
        const hint = document.createElement('div')
        hint.textContent = '错误已尝试写入 error.log。点「重新加载」可重试；还不行就把上面这段截图发出来。'
        hint.style.cssText = 'font-size:13px;color:#555;margin:12px 0 16px;line-height:1.5'
        const row = document.createElement('div')
        row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end'
        const mkBtn = (label, primary, onClick) => {
          const b = document.createElement('button')
          b.type = 'button'
          b.textContent = label
          b.style.cssText = 'border:0;border-radius:999px;padding:8px 20px;font-size:14px;cursor:pointer;' +
            (primary ? 'background:#2563eb;color:#fff' : 'background:#eef0f3;color:#1a1a1a')
          b.addEventListener('click', onClick)
          return b
        }
        row.append(
          mkBtn('关闭', false, () => { try { box.remove() } catch {} }),
          mkBtn('重新加载', true, () => { try { location.reload() } catch {} })
        )
        card.append(title, pre, hint, row)
        box.append(card)
        document.body.append(box)
      } catch {}
    }
    if (document.body) render()
    else document.addEventListener('DOMContentLoaded', render, { once: true })
  } catch {}
}

// 全局错误统一入口：先回传写 error.log（去重在 reportError 内），再弹框。
function handleGlobalError(e, fallback) {
  const text = errorText(e, fallback)
  reportError(text)
  showGlobalError(text)
}

window.addEventListener('error', e => {
  // 图片等资源加载失败的 error 事件 target 是元素本身，不影响全局：只写 log 不弹框。
  if (e.target && e.target !== window) { reportError(e.message || '资源加载失败'); return }
  handleGlobalError(e.error || e.message, '界面未捕获错误')
})
window.addEventListener('unhandledrejection', e => {
  handleGlobalError(e.reason, '界面未处理 Promise 拒绝')
})

try {
  const app = createApp(App)
  // Vue 内部（setup/渲染/生命周期）抛错走这里；普通业务错误在 App.vue 已被
  // err/logErr 接住，不会到这儿，所以这里弹框不会把业务提示变成弹框。
  app.config.errorHandler = (err, _instance, info) => {
    handleGlobalError(err, '界面渲染错误' + (info ? '（' + info + '）' : ''))
  }
  app.mount('#app')
  // 启动自检：挂载后下一帧查首页关键文字，真空白（setup 抛错被 errorHandler 接住、
  // 模板没渲染等）就弹框明说，不让用户对着白屏。弹框文案不含被查的关键词，
  // 免得渲染测试把弹框文字误判成首页已渲染。
  // 不只靠 rAF：窗口隐藏时 rAF 可能被暂停，
  // setTimeout 兜底，两者谁先到谁查、只查一次。
  let selfChecked = false
  const selfCheck = () => {
    if (selfChecked) return
    selfChecked = true
    try {
      const text = document.getElementById('app')?.textContent || ''
      if (!text.includes('ClashMimoV1') || !text.includes('系统代理') || !text.includes('当前节点')) {
        handleGlobalError('界面没有渲染出来（首页空白），挂载后自检没找到首页关键文字。')
      }
    } catch {}
  }
  requestAnimationFrame(selfCheck)
  setTimeout(selfCheck, 300)
} catch (e) {
  handleGlobalError(e, '界面挂载失败')
}
