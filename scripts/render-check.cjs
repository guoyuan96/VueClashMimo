// 启动自检 / 渲染测试（2026-12-21 首页空白复盘后加）：
// 单测和 vite build 都证明不了界面真能打开（mode 未声明那次单测 58/58、build 通过，
// 首页照样空白）。本脚本用 Electron 真加载 renderer-dist/index.html（show:false 隐藏窗），
// 收集 console error / 未捕获错误，断言 DOM 含首页关键文字；空白、报错、出现全局错误
// 弹框、加载失败，任一发生都 exit 非 0。
//
// 用法：npm run build && npm run test:render
//       node scripts/render-check.cjs [index.html 路径]   // 默认 renderer-dist/index.html
//
// 跨平台：本文件双模式——
//   node 直接跑 = 启动器：Linux 无 DISPLAY 时用 xvfb-run 包一层（Mac/Windows 没有
//     xvfb，也不需用，直接起 Electron）；Linux 有 DISPLAY 或 Mac/Windows 直接起。
//   Electron 里跑（process.versions.electron）= 真正的检查。
// 注意：无 preload 加载（window.api 不存在），App 本就该在接口未加载时仍渲染首页
// 骨架并把业务错误只写 log，所以这里查到关键文字 + 无 console error 才算过；
// 真机数据（订阅/节点）不在本测试范围。
'use strict'
const path = require('path')
const fs = require('fs')

const KEYWORDS = ['ClashMimoV1', '系统代理', '当前节点']
const projectRoot = path.join(__dirname, '..')
// Electron 模式 argv 含开关和本脚本路径（[electron, --no-sandbox, ..., 本文件, 参数]），
// 必须排除本文件本身，否则会把脚本源码当页面加载、源码里的关键词造成假 PASS（实测踩过）
const argvCandidates = process.argv.slice(2).filter(a => !a.startsWith('-') && path.resolve(a) !== __filename)
const indexArg = argvCandidates.find(a => /\.html?$/i.test(a)) || argvCandidates[argvCandidates.length - 1]
const indexHtml = indexArg
  ? path.resolve(indexArg)
  : path.join(projectRoot, 'renderer-dist', 'index.html')

if (!process.versions.electron) {
  // ---------- 启动器模式（node） ----------
  const { spawn, spawnSync } = require('child_process')
  let electronBin
  try { electronBin = require('electron') } catch {}
  if (typeof electronBin !== 'string' || !fs.existsSync(electronBin)) {
    console.error('[render-check] 找不到 Electron，先在工程目录跑 npm install')
    process.exit(2)
  }
  if (!fs.existsSync(indexHtml)) {
    console.error('[render-check] 找不到 ' + indexHtml + '，先跑 npm run build')
    process.exit(2)
  }
  // Linux 无显示器才需要 xvfb；Mac/Windows 直接跑（xvfb 在 Mac 上不存在）
  const needXvfb = process.platform === 'linux' && !process.env.DISPLAY
  const electronArgs = []
  if (process.platform === 'linux') electronArgs.push('--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage')
  electronArgs.push(__filename)
  if (indexArg) electronArgs.push(indexArg)

  let cmd = electronBin
  let args = electronArgs
  if (needXvfb) {
    const hasXvfb = spawnSync('sh', ['-c', 'command -v xvfb-run'], { encoding: 'utf8' }).stdout.trim()
    if (!hasXvfb) {
      console.error('[render-check] Linux 无 DISPLAY 且没有 xvfb-run，装 xvfb 或设 DISPLAY 后再跑')
      process.exit(2)
    }
    cmd = 'xvfb-run'
    args = ['-a', electronBin, ...electronArgs]
  }
  const child = spawn(cmd, args, { stdio: 'inherit', env: process.env })
  child.on('error', e => { console.error('[render-check] 启动失败：' + e.message); process.exit(2) })
  child.on('exit', (code, signal) => {
    if (signal) { console.error('[render-check] 被信号终止：' + signal); process.exit(2) }
    process.exit(code == null ? 2 : code)
  })
} else {
  // ---------- 检查模式（Electron 主进程） ----------
  const { app, BrowserWindow } = require('electron')
  app.disableHardwareAcceleration()

  const errors = []    // console error / 未捕获 / 加载失败，任一即失败
  const warnings = []  // console warning 只记录不判失败
  let finished = false
  const finish = (code, lines) => {
    if (finished) return
    finished = true
    for (const l of lines || []) console.log(l)
    app.exit(code)
  }
  // 总超时兜底：卡住也必须非 0 退出，不能让 CI/交付流程挂死
  setTimeout(() => finish(2, ['[render-check] FAIL 超时（30 秒内没完成检查）']), 30000).unref?.()

  app.whenReady().then(async () => {
    if (!fs.existsSync(indexHtml)) {
      finish(2, ['[render-check] FAIL 找不到 ' + indexHtml + '，先跑 npm run build'])
      return
    }
    const win = new BrowserWindow({
      show: false,
      width: 1120,
      height: 740,
      webPreferences: {
        backgroundThrottling: false, // 隐藏窗也不节流，rAF/定时器照常跑，自检才真实
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    const wc = win.webContents
    // console-message 两种签名都接：旧 (event, level, message, line, sourceId)，
    // 新版 details 对象 { level, message, lineNumber, sourceId }；level 3/'error' 判失败
    wc.on('console-message', (event, level, message, line, sourceId) => {
      let lv = level, msg = message, src = sourceId, ln = line
      if (level && typeof level === 'object') { lv = level.level; msg = level.message; src = level.sourceId; ln = level.lineNumber }
      const where = src ? ' (' + src + (ln ? ':' + ln : '') + ')' : ''
      if (lv === 3 || lv === 'error') errors.push('console error: ' + msg + where)
      else if (lv === 2 || lv === 'warning') warnings.push('console warning: ' + msg + where)
    })
    wc.on('did-fail-load', (_e, code, desc, url) => {
      if (code !== -3) errors.push('did-fail-load ' + code + ' ' + desc + ' ' + url) // -3 是主动中断，不算
    })
    wc.on('render-process-gone', (_e, details) => errors.push('render-process-gone: ' + (details?.reason || '')))
    wc.on('preload-error', (_e, p, err) => errors.push('preload-error ' + p + ': ' + (err?.message || err)))

    try {
      await win.loadFile(indexHtml)
    } catch (e) {
      errors.push('loadFile 失败：' + (e?.message || e))
    }

    // 轮询 DOM：等关键文字出现（最多 10 秒）；出现后多等 1.5 秒收迟到的未捕获错误
    // （挂载后定时器/异步拒绝），再做最终判定
    const deadline = Date.now() + 10000
    let snapshot = { text: '', appText: '', modal: false, modalText: '' }
    const readDom = async () => {
      try {
        snapshot = await wc.executeJavaScript(`(() => {
          const m = document.getElementById('global-error-modal')
          const appEl = document.getElementById('app')
          return {
            text: (document.body && document.body.innerText) || '',
            appText: (appEl && appEl.innerText) || '',
            modal: !!m,
            modalText: m ? (m.innerText || '').slice(0, 500) : ''
          }
        })()`)
      } catch (e) {
        errors.push('读 DOM 失败：' + (e?.message || e))
      }
      return snapshot
    }
    while (Date.now() < deadline) {
      await readDom()
      if (KEYWORDS.every(k => snapshot.appText.includes(k))) break
      if (errors.length) break // 已报错不用等满 10 秒
      await new Promise(r => setTimeout(r, 250))
    }
    await new Promise(r => setTimeout(r, 1500))
    await readDom()

    const missing = KEYWORDS.filter(k => !snapshot.appText.includes(k))
    const lines = []
    for (const w of warnings) lines.push('[render-check] ' + w)
    if (snapshot.modal) errors.push('出现全局错误弹框：' + snapshot.modalText.replace(/\s+/g, ' ').slice(0, 300))
    if (missing.length) {
      errors.push('DOM 缺首页关键文字：' + missing.join('、') +
        '（#app 文本 ' + snapshot.appText.trim().length + ' 字' +
        (snapshot.appText.trim() ? '，开头：' + snapshot.appText.trim().replace(/\s+/g, ' ').slice(0, 200) : '，#app 空白') + '）')
    }
    if (errors.length) {
      lines.push('[render-check] FAIL ' + indexHtml)
      for (const e of errors) lines.push('[render-check]   ' + e)
      finish(1, lines)
    } else {
      lines.push('[render-check] PASS 首页关键文字齐全（' + KEYWORDS.join(' / ') +
        '），无 console error、无全局错误弹框，#app 文本 ' + snapshot.appText.trim().length + ' 字')
      finish(0, lines)
    }
  }).catch(e => finish(2, ['[render-check] FAIL Electron 启动失败：' + (e?.message || e)]))
}
