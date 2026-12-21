const { app, BrowserWindow, ipcMain, shell, dialog, clipboard } = require('electron')
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http'), https = require('https'), dns = require('dns'), tls = require('tls')
const { spawn, execFile } = require('child_process')
const net = require('net')
const YAML = require('yaml')

let win = null, core = null, corePid = 0, coreStartedAt = 0, coreElevated = false, pollTimer = null, quitting = false, coreStopping = false, coreStarting = null
const logs = []
let logWriteCount = 0 // pushLog 落盘计数，配合 core.log 轮转检查
function safeSend(ch, data) { try { if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) win.webContents.send(ch, data) } catch {} } // 窗口已销毁时 send 会抛 Object has been destroyed 崩溃
let weSetProxy=false, prevProxySnapshot=null, desiredRunning=false, watchdogTimer=null, watchdogBusy=false
let lastTotals = { up: 0, down: 0, t: 0 }, speed = { up: 0, down: 0 }, lastProxySpeed = null
let ipCheckPort = 44618 // 代理 IP 专用入口端口（随机段，避开常用端口；启动时探活换空闲口）

// 数据目录统一（2026-12-21）：V1 自己的目录 ~/Library/Application Support/VueClashMimo/（单层）。
// 为何以前是 proxy-app/proxy-app 双层：最初工程名 proxy-app，Electron userData=appData/proxy-app，
// 代码又在 userData 下再建一层 proxy-app 放 state/logs；后来多次改名（代理上网/畅行/ChangXing/
// ClashData/VueMiMo/VueClashMimo），为防订阅丢失一直把 userData 钉回旧 proxy-app，双层就留下了。
// 现一次性迁移：旧目录（各旧名/proxy-app/ 及旧 userData 的 Local Storage）的订阅 state 合并、
// traffic-stats/logs/mihomo 复制到新目录，旧目录原样保留不删（当备份）；标记文件保证只迁一次，
// 之后删订阅不会被旧目录复活。V2 是独立的 VueClashMimoV2 目录，互不影响。
const DATA_DIR_NAME = 'VueClashMimo'
const USERDATA_NAMES = ['proxy-app', '代理上网', '畅行', 'ChangXing', 'ClashData', 'VueMiMo', 'VueClashMimo']
let recoveredFrom = []
function migrateDataDir(appData) {
  const canonDir = path.join(appData, DATA_DIR_NAME)
  const marker = path.join(canonDir, '.data-dir-migrated.json')
  const done = { dir: canonDir, recoveredFrom: [], migrated: false }
  try { fs.mkdirSync(canonDir, { recursive: true }) } catch { return done }
  if (fs.existsSync(marker)) return done
  // 旧数据根：每个旧名下的嵌套 proxy-app/，外加旧名本身（万一某版直接放 state.json）
  const legacyRoots = []
  for (const name of USERDATA_NAMES) {
    legacyRoots.push({ name, dir: path.join(appData, name, 'proxy-app') })
    if (name !== DATA_DIR_NAME) legacyRoots.push({ name, dir: path.join(appData, name) })
  }
  const readState = f => { try { const st = JSON.parse(fs.readFileSync(f, 'utf8')); return { st, subs: Array.isArray(st.subscriptions) ? st.subscriptions : [], mtime: fs.statSync(f).mtimeMs } } catch { return null } }
  const canonState = readState(path.join(canonDir, 'state.json'))
  const found = legacyRoots.map(x => ({ ...x, ...(readState(path.join(x.dir, 'state.json')) || {}) })).filter(x => x.st)
  const withSubs = found.filter(x => x.subs.length)
  // 订阅合并：新目录已有订阅时以新目录为底，只补旧目录里不重复的（按 url/id 去重），不覆盖
  const pool = [...(canonState?.subs.length ? [{ name: DATA_DIR_NAME, ...canonState }] : []), ...withSubs]
  if (pool.length) {
    pool.sort((a, b) => (a.name === DATA_DIR_NAME ? -1 : b.name === DATA_DIR_NAME ? 1 : b.subs.length - a.subs.length || b.mtime - a.mtime))
    const base = { ...pool[0].st, subscriptions: [...pool[0].subs] }
    for (const x of pool.slice(1)) for (const sub of x.subs)
      if (!base.subscriptions.some(y => (sub.url && y.url === sub.url) || y.id === sub.id)) base.subscriptions.push(sub)
    if (!base.subscriptions.some(x => x.id === base.currentSubId)) base.currentSubId = base.subscriptions[0]?.id || null
    const tmpF = path.join(canonDir, 'state.json.tmp')
    fs.writeFileSync(tmpF, JSON.stringify(base, null, 2)); fs.renameSync(tmpF, path.join(canonDir, 'state.json'))
    done.recoveredFrom = withSubs.map(x => `${x.name}(${x.subs.length}条订阅)`)
  } else if (!canonState && found.length) {
    // 没订阅但有旧设置：带最新一份设置过来，不让端口/模式等重置
    found.sort((a, b) => b.mtime - a.mtime)
    fs.writeFileSync(path.join(canonDir, 'state.json'), JSON.stringify(found[0].st, null, 2))
    done.recoveredFrom = [`${found[0].name}(设置)`]
  }
  // 其余文件：traffic-stats 取最新一份（新目录已有不覆盖）；logs 复制缺失、两边都有则旧的追加进新的（只迁一次不重复）；
  // mihomo/ 只补缺失（config 本来就会重生成，geo/cache 不丢）；旧 userData 的 Local/Session Storage 补缺失（timeout 计数/代理IP缓存）
  const copyIfMissing = (src, dst) => { try { if (fs.existsSync(src) && !fs.existsSync(dst)) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.cpSync(src, dst, { recursive: true }); return true } } catch {} return false }
  const legacyDataRoots = [...new Set(found.map(x => x.dir).concat(legacyRoots.filter(x => x.dir.endsWith('proxy-app')).map(x => x.dir)))]
  for (const root of legacyDataRoots) {
    copyIfMissing(path.join(root, 'traffic-stats.json'), path.join(canonDir, 'traffic-stats.json'))
    for (const f of ['core.log', 'core.log.1', 'error.log', 'traffic.log']) {
      const src = path.join(root, 'logs', f), dst = path.join(canonDir, 'logs', f)
      try {
        if (!fs.existsSync(src) || !fs.statSync(src).size) continue
        if (!fs.existsSync(dst) || !fs.statSync(dst).size) copyIfMissing(src, dst)
        else if (fs.readFileSync(src).compare(fs.readFileSync(dst)) !== 0)
          fs.appendFileSync(dst, `\n----- 以下为旧目录 ${root} 迁移合并的 ${f} -----\n` + fs.readFileSync(src, 'utf8'))
      } catch {}
    }
    try { for (const f of fs.readdirSync(path.join(root, 'mihomo'))) copyIfMissing(path.join(root, 'mihomo', f), path.join(canonDir, 'mihomo', f)) } catch {}
  }
  for (const name of USERDATA_NAMES) for (const d of ['Local Storage', 'Session Storage'])
    copyIfMissing(path.join(appData, name, d), path.join(canonDir, d))
  try { fs.writeFileSync(marker, JSON.stringify({ migratedAt: new Date().toISOString(), from: done.recoveredFrom }, null, 2)) } catch {}
  done.migrated = true
  return done
}
try {
  const r = migrateDataDir(app.getPath('appData'))
  recoveredFrom = r.recoveredFrom
  app.setPath('userData', r.dir)
} catch {}
const dataDir = () => app.getPath('userData')
const stateFile = () => path.join(dataDir(), 'state.json')
// 支持的节点协议集合与 type 归一（详见 buildConfig 前注释；放顶部是因为 migrateState 启动时就要用）
const AVOID_PORTS = new Set([7897,17897,45617,19091,1054,46619,19090,1053,3306,6379,11211,2375,5432,27017,8080,8000,5050,22,80,443,53,25,110,143,993,995,587,465,1433,1521,9200,5601,5672,15672,9092,2181,8848,3000,5000,5173,8888,9000])
const RESERVED_GROUP_NAMES = new Set(['PROXY','GLOBAL','DIRECT','REJECT','全球智能','香港智能','AI专用'])
function validatePort(v) { const n = Number(v); if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new Error('端口要在 1024–65535 之间'); if (AVOID_PORTS.has(n)) throw new Error(n + ' 是常用端口（Clash/数据库/Redis 等），会冲突，换一个'); return n }
const SUPPORTED_PROXY_TYPES = new Set(['vless','vmess','trojan','ss','hysteria2','tuic','wireguard','anytls','http','socks5'])
const normalizeProxyType = t => { const x = String(t || '').toLowerCase(); return x === 'shadowsocks' ? 'ss' : x }
const countProxyTypes = proxies => { const types = {}; for (const n of proxies || []) { const ty = normalizeProxyType(n?.type) || '无type'; types[ty] = (types[ty] || 0) + 1 } return types }
function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')) } catch { return {} }
}
function saveState(s) { fs.mkdirSync(dataDir(), { recursive: true }); fs.writeFileSync(stateFile(), JSON.stringify(s, null, 2)) }
let state = { port: 44617, ignoredAlerts: [], mode: 'rule', customRules: [], disabledRules: [], selectedGroup: null, selectedNode: '全球智能', forcedProxyApps: [], subscriptions: [], currentSubId: null, autostart: false, tun: false, allowLan: false, logLevel: 'warning', dnsOverride: '', ipv6: false }
// 多订阅：每条 {id,name,url,raw,count,updated,used,total,expire}，互不覆盖；currentSubId 是当前用的那条
function migrateState() {
  if (!state.port || AVOID_PORTS.has(Number(state.port)) || (45618 <= Number(state.port) && Number(state.port) <= 45637)) state.port = 44617 // 随机端口，避开 Clash/数据库/Redis/Memcached/Docker 等常用端口
  if (!Array.isArray(state.ignoredAlerts)) state.ignoredAlerts = []
  if (!Array.isArray(state.customRules)) state.customRules = []
  if (!Array.isArray(state.disabledRules)) state.disabledRules = []
  if (!state.selectedNode) state.selectedNode = '全球智能'
  if (!Array.isArray(state.forcedProxyApps)) state.forcedProxyApps = []
  if (!['debug','info','warning','error'].includes(state.logLevel)) state.logLevel = 'warning'
  if (!state.ruleDefaultApplied) { state.mode = 'rule'; state.ruleDefaultApplied = true } // 默认规则，旧存档直连迁回
  if (!['rule','global','direct'].includes(state.mode)) state.mode = 'rule'
  if (!Array.isArray(state.subscriptions)) state.subscriptions = []
  if (state.subscription?.raw) { // 旧版单订阅迁移，不丢
    const old = { id: 'sub-' + Date.now(), name: state.subscription.name || '我的订阅', ...state.subscription }
    if (!state.subscriptions.some(s => s.url === old.url)) state.subscriptions.push(old)
    if (!state.currentSubId) state.currentSubId = old.id
  }
  delete state.subscription
  for (const s of state.subscriptions) if (!s.types && s.raw) { s.types = countProxyTypes(parseSubscription(s)?.proxies) } // 旧存档补协议构成，订阅卡直接显示
  for (const s of state.subscriptions) { if (RESERVED_GROUP_NAMES.has(s.name)) s.name += '订阅'; while (state.subscriptions.some(x => x !== s && x.name === s.name)) s.name += '·' }
  if (!state.subscriptions.some(s => s.id === state.currentSubId)) state.currentSubId = state.subscriptions[0]?.id || null
}
try { state = { ...state, ...loadState() }; migrateState() } catch {} // 启动即加载，IPC 不等 whenReady 也有订阅/分组
const currentSub = () => state.subscriptions.find(s => s.id === state.currentSubId) || state.subscriptions[0] || null
const subGroupName = s => s.name // 订阅组只显示订阅名（如 JHelp），不加前缀
// 自动选最快优先美国节点：日本等节点再快，AI/Netflix 也打不开；没美国节点才退回全部
const isUSNode = name => /美国|🇺🇸|洛杉矶|纽约|硅谷|西雅图|芝加哥|达拉斯|凤凰城|圣何塞|波特兰|丹佛|亚特兰大|迈阿密|United States|\bUSA\b|\bUS\b|Los Angeles|New York|Seattle|Chicago|Dallas|San Jose|Phoenix|Portland|Denver|Atlanta|Miami|Ashburn/i.test(String(name || '').replace(/^\[[^\]]+\]\s*/, ''))
const sanitizeSub = s => s ? { ...s, raw: undefined, url: undefined } : null
// 订阅 YAML 解析缓存：规则页/节点详情/刷新每 3 秒都要用，原文没变不重复 parse（大订阅 parse 一次几十 ms）
const subParseCache = new Map()
function parseSubscription(sub) {
  if (!sub?.raw) return null
  const key = sub.id + ':' + sub.raw.length + ':' + (sub.updated || '')
  const hit = subParseCache.get(key)
  if (hit && hit.raw === sub.raw) return hit.doc
  let doc = null; try { doc = YAML.parse(sub.raw) } catch {}
  if (subParseCache.size > 20) subParseCache.clear()
  subParseCache.set(key, { raw: sub.raw, doc })
  return doc
}

// ---- 下载流量收集/统计（2026-12-21）：主进程按内核 downloadTotal 差分记账，不靠界面定时器（关窗口也记）。
// 每小时整点把上一小时下载量追加写入 logs/traffic.log（append，只追加不覆盖）；
// 凌晨 0 点把昨日 00:00–23:59 全天下载量追加写入同一日志；App 凌晨没开着，次日开机自动补算补写。
// 账本存 traffic-stats.json（与 state.json 分开，避免每分钟保存时重写订阅原文）；内核重启 downloadTotal 归零按新累计计，不倒扣。
const trafficStatsFile = () => path.join(dataDir(), 'traffic-stats.json')
const trafficLogFile = () => path.join(dataDir(), 'logs', 'traffic.log')
const pad2 = x => String(x).padStart(2, '0')
const trafficDateKey = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
const trafficHourKey = d => trafficDateKey(d) + ' ' + pad2(d.getHours())
const trafficStamp = d => trafficDateKey(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds())
function fmtTrafficBytes(v) { const u = ['B','KB','MB','GB','TB']; let i = 0, n = Math.max(0, Number(v) || 0); while (n >= 1024 && i < u.length - 1) { n /= 1024; i++ } return (i === 0 ? String(Math.round(n)) : n.toFixed(2)) + ' ' + u[i] }
let trafficStats = null, trafficStatsDirty = false, trafficStatsSavedAt = 0
function loadTrafficStats(now = new Date()) {
  if (trafficStats) return trafficStats
  try { trafficStats = JSON.parse(fs.readFileSync(trafficStatsFile(), 'utf8')) } catch { trafficStats = null }
  if (!trafficStats || typeof trafficStats !== 'object') trafficStats = { startedAt: now.toISOString(), hours: {}, days: {}, loggedHours: {}, summarizedDays: {}, lastDownTotal: null, lastSampleAt: null }
  for (const k of ['hours','days','loggedHours','summarizedDays']) if (!trafficStats[k] || typeof trafficStats[k] !== 'object') trafficStats[k] = {}
  if (!trafficStats.startedAt) trafficStats.startedAt = now.toISOString()
  return trafficStats
}
function saveTrafficStats(force) {
  if (!trafficStats || (!trafficStatsDirty && !force)) return
  try {
    fs.mkdirSync(dataDir(), { recursive: true })
    const f = trafficStatsFile(), tmp = f + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(trafficStats, null, 2)); fs.renameSync(tmp, f)
    trafficStatsDirty = false; trafficStatsSavedAt = Date.now()
  } catch (e) { try { pushLog('level=warning 流量账本保存失败：' + e.message) } catch {} }
}
function appendTrafficLog(line) { // 追加模式：只 appendFileSync，永不覆盖/清空
  const f = trafficLogFile(); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, line + '\n')
}
function pruneTrafficStats(now) { // 账本封顶：小时保留 62 天、每日保留 400 天，日志文件是长期记录
  const hourCut = trafficHourKey(new Date(now.getTime() - 62 * 864e5)), dayCut = trafficDateKey(new Date(now.getTime() - 400 * 864e5))
  for (const k of Object.keys(trafficStats.hours)) if (k < hourCut) { delete trafficStats.hours[k]; delete trafficStats.loggedHours[k] }
  for (const k of Object.keys(trafficStats.days)) if (k < dayCut) { delete trafficStats.days[k]; delete trafficStats.summarizedDays[k] }
}
// 整点/跨日结算：把已结束的小时逐个写日志；已结束的日期写全天汇总（昨日 00:00–23:59）。
// 只结算账本里真有记录的小时/日期，App 没开的时段不编造 0；开机时调用即补算错过的凌晨汇总。
function finalizeTrafficStats(now = new Date()) {
  loadTrafficStats(now)
  const curHour = trafficHourKey(now), today = trafficDateKey(now), started = new Date(trafficStats.startedAt)
  const events = []
  for (const k of Object.keys(trafficStats.hours).sort()) {
    if (k >= curHour || trafficStats.loggedHours[k]) continue
    const bytes = Math.max(0, trafficStats.hours[k] || 0)
    const partial = trafficHourKey(started) === k && (started.getMinutes() || started.getSeconds()) ? `（收集始于 ${pad2(started.getHours())}:${pad2(started.getMinutes())}:${pad2(started.getSeconds())}，部分时段）` : ''
    events.push({ at: k + ':59', line: `${trafficStamp(now)} [流量统计] ${k}:00–${k}:59 下载流量 ${fmtTrafficBytes(bytes)}（${Math.round(bytes)} B）${partial}` })
    trafficStats.loggedHours[k] = true; trafficStatsDirty = true
  }
  for (const d of Object.keys(trafficStats.days).sort()) {
    if (d >= today || trafficStats.summarizedDays[d]) continue
    const bytes = Math.max(0, trafficStats.days[d] || 0)
    const partial = trafficDateKey(started) === d && (started.getHours() || started.getMinutes() || started.getSeconds()) ? `（收集始于 ${trafficStamp(started)}，非全天）` : ''
    events.push({ at: d + ' 23:59:59', line: `${trafficStamp(now)} [流量统计] ${d} 全天下载流量 ${fmtTrafficBytes(bytes)}（${Math.round(bytes)} B，00:00–23:59）${partial}` })
    trafficStats.summarizedDays[d] = true; trafficStatsDirty = true
  }
  events.sort((a, b) => a.at < b.at ? -1 : 1)
  for (const e of events) { try { appendTrafficLog(e.line) } catch (err) { try { pushLog('level=warning 流量日志写入失败：' + err.message) } catch {} } }
  if (events.length) { pruneTrafficStats(now); saveTrafficStats(true) }
  return events.map(e => e.line)
}
// 每秒流量轮询调用：downloadTotal 是内核累计值，差分即这一秒下载量；
// 差分归到上一样本时刻所在的小时/日期，跨整点/跨午夜的那一秒不串到下一时段。
function recordTrafficSample(downTotal, now = new Date()) {
  loadTrafficStats(now)
  const total = Math.max(0, Number(downTotal) || 0)
  const prevTotal = trafficStats.lastDownTotal, prevAt = trafficStats.lastSampleAt ? new Date(trafficStats.lastSampleAt) : null
  let delta = 0
  if (prevTotal != null && Number.isFinite(prevTotal)) delta = total >= prevTotal ? total - prevTotal : total // 内核重启累计归零：重启后累计全算新流量
  let at = prevAt && prevAt <= now ? prevAt : now
  if (trafficStats.loggedHours[trafficHourKey(at)] || trafficStats.summarizedDays[trafficDateKey(at)]) at = now // 上一时段已结算写日志（睡眠/停轮询后迟到样本），差分归当前时段，不改已写日志的账
  const hk = trafficHourKey(at), dk = trafficDateKey(at)
  if (!(hk in trafficStats.hours)) trafficStats.hours[hk] = 0
  if (!(dk in trafficStats.days)) trafficStats.days[dk] = 0
  if (delta > 0) { trafficStats.hours[hk] += delta; trafficStats.days[dk] += delta }
  trafficStats.lastDownTotal = total; trafficStats.lastSampleAt = now.toISOString(); trafficStatsDirty = true
  finalizeTrafficStats(now) // 跨整点/午夜立刻结算上一时段/昨日
  if (Date.now() - trafficStatsSavedAt > 60000) saveTrafficStats() // 账本每分钟落盘一次，崩溃最多丢 1 分钟
  return delta
}
function trafficSnapshot(now = new Date()) {
  loadTrafficStats(now)
  const today = trafficDateKey(now), yesterday = trafficDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
  return { today, todayDown: Math.max(0, trafficStats.days[today] || 0), yesterday, yesterdayDown: Math.max(0, trafficStats.days[yesterday] || 0),
    hourDown: Math.max(0, trafficStats.hours[trafficHourKey(now)] || 0), startedAt: trafficStats.startedAt, logFile: trafficLogFile(), logSize: (() => { try { return fs.statSync(trafficLogFile()).size } catch { return 0 } })() }
}
let trafficBoundaryTimer = null
function startTrafficAccounting() { // 内核没跑时也结算整点/午夜；开机先补算错过的昨日汇总
  loadTrafficStats(); finalizeTrafficStats()
  if (trafficBoundaryTimer) clearInterval(trafficBoundaryTimer)
  trafficBoundaryTimer = setInterval(() => { try { const now = new Date(); loadTrafficStats(now); const hk = trafficHourKey(now), dk = trafficDateKey(now); if (!(hk in trafficStats.hours)) { trafficStats.hours[hk] = 0; trafficStatsDirty = true } if (!(dk in trafficStats.days)) { trafficStats.days[dk] = 0; trafficStatsDirty = true } finalizeTrafficStats(now); saveTrafficStats() } catch {} }, 30000)
  trafficBoundaryTimer.unref?.()
}
function coreBin() {
  const name = process.platform === 'darwin' ? 'mihomo-darwin-arm64' : 'mihomo-linux-amd64'
  const dev = path.join(__dirname, 'core', name)
  if (fs.existsSync(dev)) return dev
  return path.join(process.resourcesPath, 'core', name)
}
const ctrl = () => `http://127.0.0.1:19090`
function apiStatus(method, p, body) { // 带 HTTP 状态码：测速要分清「节点连不通(503)」和「内核没起来(连不上控制口)」
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null
    const req = http.request(ctrl() + p, { method, headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {} }, res => {
      const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => { const buf = Buffer.concat(chunks).toString('utf8') // 整包解码：逐分片 += 会把被切开的 emoji/汉字变成 �
        let parsed; try { parsed = buf ? JSON.parse(buf) : {} } catch { parsed = { raw: buf } }
        resolve({ status: res.statusCode, data: parsed })
      })
    })
    req.on('error', reject); req.setTimeout(8000, () => req.destroy(new Error('内核接口超时')))
    if (data) req.write(data); req.end()
  })
}
async function api(method, p, body) { return (await apiStatus(method, p, body)).data }
function fetchText(url, redirects = 5) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http
    let req
    try { req = lib.get(url, { headers: { 'User-Agent': 'clash-verge/v2.6.0' } }, res => {
      if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
        res.resume(); return resolve(fetchText(new URL(res.headers.location, url).href, redirects - 1))
      }
      const chunks = []; let size = 0; const info = res.headers['subscription-userinfo'] || ''
      // 必须收齐 Buffer 再一次性 utf8 解码：逐分片 buf+=c 时，分片边界切开国旗 emoji/汉字就会变成 � 黑菱形问号（英国/美国硅谷乱码根因）
      res.on('data', c => { chunks.push(c); size += c.length; if (size > 20 * 1024 * 1024) req.destroy(new Error('订阅文件过大')) })
      res.on('end', () => res.statusCode === 200 ? resolve({ text: Buffer.concat(chunks).toString('utf8'), userinfo: info }) : reject(new Error(`下载订阅失败 HTTP ${res.statusCode}`)))
    }).on('error', reject); req.setTimeout(30000, () => req.destroy(new Error('下载订阅超时（30 秒没下完，检查链接或网络）'))) } catch (e) { reject(e) }
  })
}
// 规则照 Clash Verge 做法：只用订阅自带规则（122条），不自己加公司/GEOSITE 额外规则。
// 仅两处例外置顶：localhost 直连（AI 登录回调）、本软件出口查询/测速域名走代理。
// 订阅里有 DOMAIN-SUFFIX,ip-api.com,DIRECT（core.log 实证 15:45:59 命中 DIRECT），所以 ip-api 必须排在订阅规则前面覆盖它。
const INTERNAL_PROXY_DOMAINS = ['ip-api.com','ipinfo.io','api.ipify.org','speed.cloudflare.com','cachefly.cachefly.net','speedtest.tele2.net','proof.ovh.net','speed.hetzner.de']
// 用户指定全部走代理的服务（置于订阅规则前，覆盖订阅里可能的 DIRECT）
const SERVICE_PROXY_DOMAINS = [
  'linkedin.com','licdn.com', // LinkedIn
  'github.com','githubusercontent.com','githubassets.com','github.io', // GitHub
  'bbc.com','bbc.co.uk','bbci.co.uk', // BBC
  'youtube.com','youtu.be','googlevideo.com','ytimg.com','ggpht.com','youtube-nocookie.com', // YouTube
  'twitter.com','x.com','twimg.com','t.co', // Twitter/X
  'facebook.com','fbcdn.net','fb.com','messenger.com', // Facebook
  'whatsapp.com','whatsapp.net','wa.me', // WhatsApp
  'instagram.com','cdninstagram.com', // Instagram
  'abema.tv','abema.io', // Abema
  'anthropic.com','claude.ai', // Anthropic
  'openai.com','chatgpt.com','oaistatic.com','oaiusercontent.com', // OpenAI
  'bing.com', // Bing
  'google.com','googleapis.com','gstatic.com','googleusercontent.com','gmail.com', // Google
]
// 国内常用域名直连置顶：百度 curl 实测 502/5s（没命中订阅 DIRECT、GEOIP 又没兜住时落到 MATCH 代理，国外节点连百度超时/502）。
// 国内站直连走公网 IP 本来就快，不该绕代理；置于订阅规则前覆盖可能的 PROXY，.cn 整体直连。
const DOMESTIC_DIRECT_DOMAINS = [
  'baidu.com','bdstatic.com','bcebos.com','baidupcs.com', // 百度
  'qq.com','tencent.com','gtimg.cn','qpic.cn','weixin.qq.com', // 腾讯/微信
  'aliyun.com','alicdn.com','taobao.com','tmall.com','alibaba.com','antgroup.com', // 阿里
  '163.com','126.com','netease.com', // 网易
  'bilibili.com','bilivideo.com','hdslb.com', // B站
  'weibo.com','sina.com.cn','zhihu.com','jd.com','360buyimg.com', // 微博/知乎/京东
  'douyin.com','byteimg.com','xiaohongshu.com','xhscdn.com','kuaishou.com', // 抖音/小红书/快手
  'meituan.com','dianping.com','amap.com','autohome.com.cn','csdn.net', // 美团/高德/汽车之家/CSDN
  'cn', // .cn 域名整体直连
]
const isInternalDomain = host => INTERNAL_PROXY_DOMAINS.some(d => host === d || host.endsWith('.' + d))
function subscriptionRules() {
  // 合并订阅自带规则：目标是订阅自己的分组名一律映射到 PROXY，DIRECT/REJECT 保留
  const out = []
  for (const s of state.subscriptions) {
    const sub = parseSubscription(s); if (!sub) continue
    for (const r of (sub?.rules || [])) {
      if (typeof r !== 'string') continue
      const parts = r.split(',').map(x => x.trim())
      if (parts.length < 2) continue
      const type = parts[0].toUpperCase()
      if (['MATCH'].includes(type)) continue // 兜底我们自己定
      let target = parts[parts.length - 1] === 'no-resolve' ? parts[parts.length - 2] : parts[parts.length - 1]
      const idx = parts.lastIndexOf(target)
      if (!['DIRECT', 'REJECT'].includes(target.toUpperCase())) target = 'PROXY'
      parts[idx] = target
      out.push(parts.join(','))
    }
  }
  return out
}
let ruleEntriesCache = { key: '', val: null }
function buildRuleEntries() {
  const cacheKey = JSON.stringify([state.forcedProxyApps, state.customRules, state.disabledRules, state.subscriptions.map(x => x.id + ':' + (x.raw || '').length + ':' + (x.updated || ''))])
  if (ruleEntriesCache.key === cacheKey && ruleEntriesCache.val) return ruleEntriesCache.val
  const val = buildRuleEntriesUncached(); ruleEntriesCache = { key: cacheKey, val }; return val
}
function buildRuleEntriesUncached() {
  // 每条规则带来源，规则页全量显示可删；删掉的记 disabledRules，下次生成配置时过滤（订阅/内置也能删）
  const e = []
  const add = (rule, source) => e.push({ rule, source })
  add('DOMAIN,localhost,DIRECT', '内置'); add('IP-CIDR,127.0.0.0/8,DIRECT,no-resolve', '内置')
  for (const x of state.forcedProxyApps || []) if (x.process && !x.process.includes(',')) add(`PROCESS-NAME,${x.process},PROXY`, 'TUN监听')
  for (const d of DOMESTIC_DIRECT_DOMAINS) add(`DOMAIN-SUFFIX,${d},DIRECT`, '国内直连')
  for (const d of INTERNAL_PROXY_DOMAINS) add(`DOMAIN-SUFFIX,${d},PROXY`, '内置')
  for (const d of SERVICE_PROXY_DOMAINS) add(`DOMAIN-SUFFIX,${d},PROXY`, '强制代理')
  for (const d of state.customRules || []) add(String(d).includes(',') ? d : `DOMAIN-SUFFIX,${d},PROXY`, '手动添加')
  for (const r of subscriptionRules()) add(r, '订阅自带')
  add('MATCH,PROXY', '兜底')
  const disabled = new Set(state.disabledRules || [])
  return e.filter(x => !disabled.has(x.rule))
}
function buildRules() { return buildRuleEntries().map(x => x.rule) }
// 支持的节点协议（2026-12-20 用打包的 mihomo v1.19.35 逐个 -t 验过配置可被内核接受）：
// vless/vmess/trojan/ss(Shadowsocks)/hysteria2/tuic/wireguard/anytls，外加 http/socks5。
// 注意 Shadowsocks 的 type 必须写 ss，写 shadowsocks 内核报 unsupport proxy type；订阅里写 shadowsocks 的自动改 ss。
// 内核不支持的 type 以前会让整个 config.yaml 加载失败、全部节点陪葬；现在跳过并记日志，只丢那一个节点。
let lastUnsupportedKey = ''
function noteUnsupported(list) {
  if (!list.length) return
  const key = list.join(',')
  if (key === lastUnsupportedKey) return
  lastUnsupportedKey = key
  pushLog('level=warning 跳过内核不支持的节点 ' + list.length + ' 个：' + list.join('、'))
}
function buildConfig() {
  // 多订阅节点全合并进一个内核，按订阅分组；节点名加 [订阅名] 前缀防不同订阅重名
  const proxies = [], groups = [], allNames = [], unsupported = [], seenNames = new Set()
  for (const s of state.subscriptions) {
    const sub = parseSubscription(s)
    if (!sub) { pushLog('level=warning 订阅「' + s.name + '」YAML 解析失败，已跳过这一条，其余订阅照常'); continue }
    const names = []
    for (const p of (sub?.proxies || [])) {
      if (!p?.name) continue
      const type = normalizeProxyType(p.type)
      if (!SUPPORTED_PROXY_TYPES.has(type)) { unsupported.push(`${p.name}(${p.type || '无type'})`); continue }
      let name = `[${s.name}] ${p.name}`
      if (seenNames.has(name)) { let i = 2; while (seenNames.has(name + ' #' + i)) i++; name = name + ' #' + i } // 同订阅重名节点内核会拒整份配置，加后缀保住全部
      seenNames.add(name)
      // QUIC/UDP：订阅没写 udp 时默认开（Safari YouTube 走 QUIC/UDP443，节点不开 UDP 只能降级 TCP，速度差几倍）；订阅明确写 udp:false 的尊重原值不强开
      const node = { ...p, name, type }
      if (node.udp === undefined && !['http', 'https'].includes(String(node.type || '').toLowerCase())) node.udp = true
      if (['vless', 'vmess'].includes(String(node.type || '').toLowerCase()) && node.xudp === undefined) node.xudp = true
      proxies.push(node); names.push(name); allNames.push(name)
    }
    if (names.length) groups.push({ name: subGroupName(s), type: 'select', proxies: names, 'disable-udp': false })
  }
  noteUnsupported(unsupported)
  if (!proxies.length) throw new Error(unsupported.length ? '订阅节点协议内核都不支持：' + unsupported.join('、') : '所有订阅里都没有节点，格式不对')
  const usNames = allNames.filter(isUSNode)
  // 全球智能是节点不是订阅组：放进每个订阅组第一项。粘性选择不做 url-test（内核每 5 分钟按 50ms 差自动换节点=动不动换 IP）：
  // select 组装美国+香港，界面按延迟迟滞判定——当前美国 ≤300ms 不动，>300ms/连不通才换（优先 ≤300 美国，美国全不可用换香港），在香港时美国 ≤200ms 才切回。
  // 延迟数据由 AI专用（美国）/香港智能（香港）两个 url-test 组每 300 秒测出，全球智能本身不测速不自动换。
  const hkNames = allNames.filter(n => /香港|Hong Kong|HK|🇭🇰/i.test(n))
  groups.unshift({ name: 'AI专用', type: 'url-test', proxies: usNames.length ? usNames : allNames, url: 'http://www.gstatic.com/generate_204', interval: 300, tolerance: 50, lazy: false, 'disable-udp': false })
  groups.unshift({ name: '香港智能', type: 'url-test', proxies: hkNames.length ? hkNames : allNames, url: 'http://www.gstatic.com/generate_204', interval: 300, tolerance: 50, lazy: false, 'disable-udp': false })
  const smartPool = [...new Set([...usNames, ...hkNames])]
  groups.unshift({ name: '全球智能', type: 'select', proxies: smartPool.length ? smartPool : allNames, 'disable-udp': false })
  for (const g of groups) if (g.type === 'select' && g.name !== '全球智能') g.proxies = ['全球智能', '香港智能', 'AI专用', ...g.proxies] // 全球智能自己是 select，不能把自己塞进自己（自引用环）
  const groupNames = groups.map(g => g.name) // 代理组四组：订阅组+全球智能+香港智能+AI专用
  groups.unshift({ name: 'PROXY', type: 'select', proxies: groupNames, 'disable-udp': false })
  // GLOBAL 是全局模式专用组：必须自己定义且 PROXY 排第一，否则 mihomo 自动生成的 GLOBAL 默认 DIRECT，全局反而直连
  groups.unshift({ name: 'GLOBAL', type: 'select', proxies: ['PROXY', ...groupNames, 'DIRECT'], 'disable-udp': false })
  const cfg = {
    ...infraConfig(),
    proxies, 'proxy-groups': groups, rules: buildRules()
  }
  try { const m = state.globalMerge && YAML.parse(state.globalMerge); if (m && typeof m==='object') Object.assign(cfg,m) } catch(e){ pushLog('level=error 全局扩展覆写配置解析失败：'+e.message) }
  // 用户在界面里点开 config.yaml 改的项存 kernelConfigOverride，生成配置时最后盖上，重启/换订阅不丢；
  // proxies/proxy-groups/rules 不走覆写（订阅生成，保存时已剔除），端口/模式/TUN 等基础设施项以覆写为准并同步回 state
  if (state.kernelConfigOverride && typeof state.kernelConfigOverride === 'object') Object.assign(cfg, state.kernelConfigOverride)
  const extraListeners = (Array.isArray(cfg.listeners) ? cfg.listeners : []).filter(l => l && l.name !== 'ip-check')
  cfg.listeners = [...extraListeners, { name: 'ip-check', type: 'mixed', listen: '127.0.0.1', port: ipCheckPort, proxy: 'PROXY' }]
  return cfg
}
// 内核基础设施项（不含节点/分组/规则）：没订阅时 buildConfig 会抛错，
// 但配置文件编辑器仍要显示完整基础设施项，不能只剩 mixed-port/mode 两行
function infraConfig() {
  return {
    'mixed-port': state.port, 'allow-lan': !!state.allowLan, mode: state.mode, 'log-level': state.logLevel || 'warning', ipv6: !!state.ipv6,
    'external-controller': '127.0.0.1:19090', 'unified-delay': true,
    // 代理 IP 专用入口：proxy: PROXY 让查询强制经当前组链（当前节点）出站，绕过规则与模式。
    // 旧做法经混合端口过规则：直连模式下规则失效、全局模式走 GLOBAL 组、规则被删改时都会查到别的出口
    // （节点显示美国、IP 却显示新加坡就是这么来的）。只绑 127.0.0.1，不对局域网开放。
    listeners: [{ name: 'ip-check', type: 'mixed', listen: '127.0.0.1', port: ipCheckPort, proxy: 'PROXY' }],
    // TUN 虚拟网卡：开启后所有应用（含 WhatsApp/Gemini 桌面版）流量进内核过规则；macOS 需管理员权限启动内核
    tun: { enable: !!state.tun, stack: 'mixed', device: 'utun', mtu: 1500, 'auto-route': true, 'auto-detect-interface': true, 'dns-hijack': ['any:53'], 'strict-route': false, 'endpoint-independent-nat': true, 'udp-timeout': 300, 'route-exclude-address': ['127.0.0.0/8'] },
    // 域名嗅探：TUN 下纯 IP 的 QUIC/TLS 连接靠嗅探还原域名才能命中规则（YouTube 的 googlevideo 域名），不嗅探只能靠 IP 兜底
    sniffer: { enable: true, 'parse-pure-ip': true, 'force-dns-mapping': true, 'override-destination': false,
      sniff: { QUIC: { ports: [443, 8443] }, TLS: { ports: [443, 8443] }, HTTP: { ports: [80, '8080-8880'], 'override-destination': true } } },
    // 对齐 Clash Verge dns_config.yaml：国内 DoH(doh.pub/alidns)、fallback 为空、respect-rules false、完整 fake-ip-filter
    // 差异只留防冲突：listen 用 127.0.0.1:1053 不抢 Clash 的 :53；nameserver 去掉直连 8.8.8.8（国外直连超时是之前全连不上根源）
    dns: { enable: true, ipv6: !!state.ipv6, listen: '127.0.0.1:1053', 'enhanced-mode': 'fake-ip', 'fake-ip-range': '198.18.0.1/16',
      'fake-ip-filter-mode': 'blacklist', 'prefer-h3': false, 'respect-rules': false, 'use-hosts': false, 'use-system-hosts': false,
      'default-nameserver': ['223.5.5.5', '223.6.6.6', '1.12.12.12', '120.53.53.53'],
      'proxy-server-nameserver': ['https://223.5.5.5/dns-query', 'https://223.6.6.6/dns-query', 'https://1.12.12.12/dns-query', 'https://120.53.53.53/dns-query'],
      nameserver: [...(state.dnsOverride ? [state.dnsOverride] : []), 'https://223.5.5.5/dns-query', 'https://223.6.6.6/dns-query', 'https://1.12.12.12/dns-query', 'https://120.53.53.53/dns-query'],
      'nameserver-policy': {}, fallback: [], 'direct-nameserver': [], 'direct-nameserver-follow-policy': false,
      'fallback-filter': { geoip: true, 'geoip-code': 'CN', ipcidr: ['240.0.0.0/4', '0.0.0.0/32'], domain: ['+.google.com', '+.facebook.com', '+.youtube.com'] },
      'fake-ip-filter': ['*.lan', '*.local', '*.arpa', 'time.*.com', 'ntp.*.com', '+.market.xiaomi.com', 'localhost.ptlogin2.qq.com', '*.msftncsi.com', 'www.msftconnecttest.com'] },
    'geodata-mode': true, 'geo-auto-update': true, 'geo-update-interval': 24,
  }
}
async function writeConfig() {
  if (!state.subscriptions.length) throw new Error('还没有导入订阅链接')
  const dir = path.join(dataDir(), 'mihomo'); fs.mkdirSync(dir, { recursive: true })
  // Geo 数据库随包带，避免首次启动没代理下载不到 GeoIP 内核起不来
  for (const f of ['geoip.dat', 'geosite.dat']) {
    const src = [path.join(__dirname, 'core', 'geo', f), path.join(process.resourcesPath || '', 'core', 'geo', f)].find(p => fs.existsSync(p))
    if (src && !fs.existsSync(path.join(dir, f))) fs.copyFileSync(src, path.join(dir, f))
  }
  fs.writeFileSync(path.join(dir, 'config.yaml'), YAML.stringify(buildConfig()))
  return dir
}
function run(cmd, args, timeoutMs) { const t = timeoutMs || (cmd === 'osascript' ? 120000 : 8000); return new Promise(res => execFile(cmd, args, { timeout: t, maxBuffer: 4*1024*1024 }, (e, stdout) => res({ ok: !e, out: String(stdout || ''), err: e ? (e.killed ? cmd+' 超时 '+t+'ms 已终止' : e.message) : '' }))) } // 无超时会让 watchdog 永久卡死
async function macServices() {
  const r = await run('networksetup', ['-listallnetworkservices'])
  return r.out.split('\n').slice(1).map(s => s.trim()).filter(s => s && !s.startsWith('*'))
}

function parseProxyOut(out){const g=k=>{const m=out.match(new RegExp(k+':\\s*(.+)'));return m?m[1].trim():''};return{enabled:/yes/i.test(g('Enabled')),host:g('Server'),port:Number(g('Port'))||0}}
let proxyStateCache={t:0,v:null}
async function getSystemProxyState(){
  if(proxyStateCache.v && Date.now()-proxyStateCache.t<5000) return proxyStateCache.v
  if(proxyStateCache.p) return proxyStateCache.p // singleflight: state/watchdog 并发只派生一波 networksetup
  proxyStateCache.p=getSystemProxyStateRaw().then(v=>{proxyStateCache={t:Date.now(),v};return v}).finally(()=>{proxyStateCache.p=null}); return proxyStateCache.p
}
async function getSystemProxyStateRaw(){
  if(process.platform==='darwin'){ // 各服务/三类代理并行查：串行时每 3 秒刷新要等 1+3N 次 networksetup
    return Promise.all((await macServices()).map(async svc => {
      const [w, sec, socks] = await Promise.all([run('networksetup',['-getwebproxy',svc]), run('networksetup',['-getsecurewebproxy',svc]), run('networksetup',['-getsocksfirewallproxy',svc])])
      return { service: svc, web: parseProxyOut(w.out), secure: parseProxyOut(sec.out), socks: parseProxyOut(socks.out) }
    }))}
  if(process.platform==='linux'){const mode=(await run('gsettings',['get','org.gnome.system.proxy','mode'])).out.trim().replace(/'/g,'')
    const host=(await run('gsettings',['get','org.gnome.system.proxy.http','host'])).out.trim().replace(/'/g,'')
    const port=Number((await run('gsettings',['get','org.gnome.system.proxy.http','port'])).out)||0
    return mode==='manual'&&port?[{service:'GNOME',web:{enabled:true,host,port}}]:[]}
  return[]}
function isOurs(x){return x&&x.enabled&&x.host==='127.0.0.1'&&x.port===state.port}
async function detectProxyConflict(){
  const states=await getSystemProxyState(), conflicts=[]
  for(const st of states)for(const k of['web','secure','socks']){const x=st[k];if(x&&x.enabled&&x.port&&!isOurs(x))conflicts.push({service:st.service,kind:k,host:x.host,port:x.port})}
  return{states,conflicts}}
async function confirmTakeover(conflicts){
  const desc=[...new Set(conflicts.map(c=>`${c.host}:${c.port}`))].join('、')
  const hint=conflicts.some(c=>c.port===7897)?'（7897 多半是 Clash Verge）':''
  const r=await dialog.showMessageBox(win && !win.isDestroyed() ? win : null,{type:'warning',title:'系统代理已被占用',
    message:`系统代理现在指向 ${desc}${hint}，另一个代理软件正在管网络。`,
    detail:'两个代理同时开，网络只听系统代理指向的那一个。建议先关掉另一个再打开；也可以接管，接管后关闭本软件时会还原成原来的设置。',
    buttons:['先关另一个（取消打开）','接管系统代理'],defaultId:0,cancelId:0})
  return r.response===1}
async function setSystemProxy(on) {
  proxyStateCache={t:0,v:null}
  if (process.platform === 'darwin') {
    await Promise.all((await macServices()).map(async s => {
      if (on) {
        await run('networksetup', ['-setwebproxy', s, '127.0.0.1', String(state.port)])
        await run('networksetup', ['-setsecurewebproxy', s, '127.0.0.1', String(state.port)])
        await run('networksetup', ['-setsocksfirewallproxy', s, '127.0.0.1', String(state.port)])
        await run('networksetup', ['-setproxybypassdomains', s, 'localhost', '127.0.0.1', '*.local'])
        await run('networksetup', ['-setwebproxystate', s, 'on'])
        await run('networksetup', ['-setsecurewebproxystate', s, 'on'])
        await run('networksetup', ['-setsocksfirewallproxystate', s, 'on'])
      } else {
        await run('networksetup', ['-setwebproxystate', s, 'off'])
        await run('networksetup', ['-setsecurewebproxystate', s, 'off'])
        await run('networksetup', ['-setsocksfirewallproxystate', s, 'off'])
      }
    }))
    if (on) { // 写完必须回读核对，networksetup 失败以前被吞掉，开关开了其实没生效
      const states = await getSystemProxyState()
      if (!states.some(st => ['web','secure','socks'].some(k => isOurs(st[k])))) throw new Error('系统代理写入后回读不是 127.0.0.1:' + state.port + '，可能被其他软件改走或权限不足')
    }
    return 'macOS 系统代理已' + (on ? '开启' : '关闭')
  }
  if (process.platform === 'linux') {
    await run('gsettings', ['set', 'org.gnome.system.proxy', 'mode', on ? 'manual' : 'none'])
    if (on) for (const t of ['http', 'https', 'socks']) {
      await run('gsettings', ['set', `org.gnome.system.proxy.${t}`, 'host', '127.0.0.1'])
      await run('gsettings', ['set', `org.gnome.system.proxy.${t}`, 'port', String(state.port)])
    }
    return '系统代理已' + (on ? '开启' : '关闭')
  }
  return '此平台系统代理未实现（Windows 待补），终端注入可用'
}
const MARK = '# >>> proxy-app >>>', MARK_END = '# <<< proxy-app <<<'
function setTerminalEnv(on) {
  const files = [path.join(os.homedir(), '.zshrc'), path.join(os.homedir(), '.bashrc')]
  const block = `${MARK}\nexport http_proxy=http://127.0.0.1:${state.port} https_proxy=http://127.0.0.1:${state.port} all_proxy=socks5://127.0.0.1:${state.port} no_proxy=localhost,127.0.0.1,*.local,*.baidu.com,*.bdstatic.com,*.qq.com,*.tencent.com,*.aliyun.com,*.taobao.com,*.163.com,*.bilibili.com,*.weibo.com,*.zhihu.com,*.jd.com,*.cn\n${MARK_END}\n`
  for (const f of files) {
    let txt = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''
    txt = txt.replace(new RegExp(MARK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + MARK_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\n?'), '')
    if (on) txt += (txt.endsWith('\n') || !txt ? '' : '\n') + block
    fs.writeFileSync(f, txt)
  }
  return on ? '终端环境变量已注入（新开终端生效）' : '终端环境变量已清除'
}
let lastCallbackAlertAt = 0
function maybeAlertCallbackFailure(line, level) {
  // 唯一允许提醒的场景：桌面 App 浏览器回调 localhost 登录失败。
  // 限制说清：回调走系统代理绕过名单（localhost/127.0.0.1/*.local）+ 规则置顶直连，
  // 正常情况下根本不进内核，本软件看不见、无法可靠判断哪个 App 登录成功/失败。
  // 只有内核日志里真的出现 localhost/127.0.0.1 连接失败时才提醒一次（5 分钟内不重复）；
  // 其余连接/warning/error/没命中规则一律不弹框，只记日志。排除本软件自己的端口。
  if (quitting || !win || win.isDestroyed()) return
  if (!['error', 'warning', 'warn'].includes(level)) return
  // 只看连接目标（--> 后面），不看来源地址：每条连接来源都是 127.0.0.1:随机端口，
  // 旧逻辑把 yt3.ggpht.com 节点超时误判成 localhost 回调失败弹框。
  const dest = /-->\s*(\[[^\]]+\]|[^:\s]+):(\d+)/.exec(line)
  if (!dest) return
  const destHost = dest[1].replace(/^\[|\]$/g, '').toLowerCase()
  if (!['localhost', '127.0.0.1', '::1'].includes(destHost)) return
  if (!/(fail|error|refused|timeout|deadline|reset|unreachable|拒绝|失败|超时)/i.test(line)) return
  if ([state.port, 19090, 1053].includes(Number(dest[2]))) return
  const now = Date.now()
  if (now - lastCallbackAlertAt < 5 * 60 * 1000) return
  lastCallbackAlertAt = now
  dialog.showMessageBox(win && !win.isDestroyed() ? win : null, { type: 'warning', title: '桌面 App 登录回调可能失败',
    message: '检测到浏览器回调本机（localhost）连接失败，桌面 App 可能没收到登录状态。',
    detail: line + '\n\n回调已写死直连不走代理；若仍失败，多半是桌面 App 没在监听回调端口或已退出，重新打开该 App 再登录一次。',
    buttons: ['知道了'], defaultId: 0 }).catch(() => {})
}
let nodeSwitchAt = 0, nodeSwitching = false
async function maybeSwitchOnNodeTimeout(line, level) {
  // 节点超时自动切可用节点：只处理 dial PROXY/GLOBAL 超时，不弹框。
  // 先测当前节点还活不活（单域名超时不等于节点挂），活着不切；死了才并发测全部切最快。
  if (!['error', 'warning', 'warn'].includes(level)) return
  if (!/dial (PROXY|GLOBAL)\b/i.test(line)) return
  if (!/(timeout|deadline exceeded)/i.test(line)) return
  const now = Date.now()
  if (nodeSwitching || now - nodeSwitchAt < 30000) return
  nodeSwitching = true; nodeSwitchAt = now
  try {
    const p = await api('GET', '/proxies')
    let cur = p.proxies?.PROXY?.now
    while (cur && p.proxies?.[cur]?.all) cur = p.proxies[cur].now
    if (cur && (await delayOne(cur)).delay) return // 当前节点还活，单次超时不切（没测成也不切，不误判）
    const picked = await pickFastestAlive().catch(() => null)
    pushLog(picked ? `节点超时已自动切换到 ${picked.name}（延迟 ${picked.delay}ms）` : 'level=error 节点超时且无可用节点可切换，看日志文件')
  } catch {} finally { nodeSwitching = false }
}
let logDirReady = false, logQueue = Promise.resolve(), logQueueBytes = 0, logDropped = 0
function queueLogWrite(text, file='core.log') { if (logQueueBytes > 8*1024*1024 && !/level=error/i.test(text)) { logDropped++; return logQueue } logQueueBytes += text.length; logQueue = logQueue.then(async () => { logQueueBytes -= text.length;
    const d = path.join(dataDir(), 'logs'), f = path.join(d, file)
    if (!logDirReady) { await fs.promises.mkdir(d, { recursive: true }); logDirReady = true }
    if (++logWriteCount % 200 === 0) { try { if ((await fs.promises.stat(f)).size > 5 * 1024 * 1024) await fs.promises.rename(f, f + '.1') } catch {} } // core/error 都 5MB 轮转
    await fs.promises.appendFile(f, text)
  }).catch(() => {})
  return logQueue
}
function pushLog(line) {
  const level = /level=(debug|info|error|warning|warn)/i.exec(line)?.[1]?.toLowerCase() || (/\[error\]/i.test(line) ? 'error' : /\[(warning|warn)\]/i.test(line) ? 'warning' : /\[debug\]/i.test(line) ? 'debug' : 'info')
  const entry = { t: new Date().toLocaleTimeString(), line, level: level === 'warn' ? 'warning' : level }
  logs.push(entry); if (logs.length > 500) logs.shift()
  queueLogWrite(`${new Date().toISOString()} ${line}\n`)
  if (level === 'error') queueLogWrite(`${new Date().toISOString()} ${line}\n`, 'error.log') // 异步+轮转，不同步卡主进程
  if (quitting) return // 退出中只落盘，不发 IPC、不弹框、不切节点，避免 Object has been destroyed
  // 渲染层未订阅 log/core-exit，不再无监听发送
  maybeAlertCallbackFailure(line, level)
  maybeSwitchOnNodeTimeout(line, level)
}
function coreApiErrorText(e) { // 连不上控制口 = 内核没起来/端口被占/内核挂了，不是节点 Timeout
  const code = e && e.code ? e.code : ''
  if (code === 'ECONNREFUSED') return '连不上内核控制口 127.0.0.1:19090（ECONNREFUSED），内核没起来或端口被别的软件占用'
  if (code === 'ECONNRESET' || code === 'EPIPE') return `内核控制口连接被断开（${code}），内核可能刚退出或被占用`
  return '内核接口没响应（' + String((e && e.message) || e) + '），内核可能没起来或卡住'
}
async function delayOne(name, timeout = 3000) {
  // 回 {delay:ms}（0=节点真连不通 Timeout）或 {error:原因}（没测成：内核未起/端口冲突/节点不在配置里）。
  // 没测成的绝不回 delay=0——旧逻辑任何失败都记 0，内核没起来测一次就把全部节点记 Timeout 藏光，节点页空了还不说原因。
  try {
    const { status, data } = await apiStatus('GET', `/proxies/${encodeURIComponent(name)}/delay?url=${encodeURIComponent('http://www.gstatic.com/generate_204')}&timeout=${timeout}`)
    if (status === 200 && data && Number.isFinite(data.delay)) return { delay: data.delay }
    const msg = String((data && (data.message || data.raw)) || '')
    if (status === 503 || /timeout|deadline/i.test(msg)) return { delay: 0 } // mihomo 节点拨号失败/超时回 503，这才是真 Timeout
    return { error: `内核接口回 HTTP ${status}${msg ? '：' + msg : ''}（节点可能不在当前内核配置里）` }
  } catch (e) { return { error: coreApiErrorText(e) } }
}
async function delayAll(names) { // 并发上限 48：几百节点全并发会把内核接口/文件描述符打满，反而全超时
  const delays = {}, failed = []; let i = 0
  await Promise.all(Array.from({ length: Math.min(48, names.length) }, async () => { while (i < names.length) { const n = names[i++]; const r = await delayOne(n); if (r.error) failed.push({ name: n, error: r.error }); else delays[n] = r.delay } }))
  // failed 里的节点不进 delays：前端不写 delay=0、不记 Timeout 计数、不隐藏；error 给界面+error.log 说清真实原因
  let error = ''
  if (failed.length) error = Object.keys(delays).length
    ? `${failed.length} 个节点没测成（${failed[0].error}），没记 Timeout、没隐藏；其余 ${Object.keys(delays).length} 个已更新`
    : `测速没测成：${failed[0].error}。这次不记 Timeout，节点不会被隐藏，修好后再测`
  return { delays, failed, error }
}
async function occupiedCorePorts() { // 内核没跑时查混合口+控制口被谁占了（另一版/其他代理），占了就别硬起内核等 20 秒超时
  const busy = []
  for (const port of [state.port, 19090]) if (!(await portFree(port))) busy.push(port)
  return busy
}
async function pickFastestAlive() {
  const p = await api('GET', '/proxies')
  const names = Object.values(p.proxies || {}).filter(x => !x.all && !['DIRECT','REJECT','GLOBAL','PROXY'].includes(x.name)).map(x => x.name)
  if (!names.length) return null
  const { delays } = await delayAll(names)
  const alive = Object.entries(delays).filter(([,d]) => d > 0).sort((a, b) => (isUSNode(b[0]) - isUSNode(a[0])) || (a[1] - b[1])) // 美国节点优先，组内再比延迟
  if (!alive.length) return null
  const [name, delay] = alive[0]
  for (const g of Object.values(p.proxies || {})) if (g.all?.includes(name) && g.type === 'Selector') await api('PUT', `/proxies/${encodeURIComponent(g.name)}`, { name }).catch(() => {})
  const grp = Object.values(p.proxies || {}).find(g => g.all?.includes(name) && state.subscriptions.some(x => x.name === g.name))
  if (grp) await api('PUT', '/proxies/PROXY', { name: grp.name }).catch(() => {})
  await api('PUT', '/proxies/GLOBAL', { name: 'PROXY' }).catch(() => {})
  return { name, delay }
}
function staticProxies() {
  // 内核没起来/刚打开时也照 buildConfig 同样拼分组（订阅组+全球智能+香港智能+AI专用），首页所属组链与真配置一致
  const proxies = { DIRECT: { name: 'DIRECT', type: 'Direct', history: [] }, REJECT: { name: 'REJECT', type: 'Reject', history: [] } }
  const subNames = [], allNames = []
  for (const sub of state.subscriptions) {
    const parsed = parseSubscription(sub); if (!parsed) continue
    const names = []
    for (const node of (parsed?.proxies || [])) {
      if (!node?.name || !SUPPORTED_PROXY_TYPES.has(normalizeProxyType(node.type))) continue
      const name = `[${sub.name}] ${node.name}`
      proxies[name] = { name, type: normalizeProxyType(node.type), history: [] }; names.push(name); allNames.push(name)
    }
    if (names.length) { subNames.push(sub.name); proxies[sub.name] = { name: sub.name, type: 'Selector', all: ['全球智能', '香港智能', 'AI专用', ...names], now: state.selectedGroup === sub.name && state.selectedNode ? state.selectedNode : '全球智能', history: [] } }
  }
  const us = allNames.filter(isUSNode), hk = allNames.filter(n => /香港|Hong Kong|HK|🇭🇰/i.test(n))
  // 智能组当前节点由内核 url-test 实测决定，内核没起时不编造：now 留空（已选真节点在组内才显示它）
  const smartNow = members => members.includes(state.selectedNode) ? state.selectedNode : ''
  const smartPool = [...new Set([...us, ...hk])]
  proxies['全球智能'] = { name: '全球智能', type: 'Selector', all: smartPool.length ? smartPool : allNames, now: smartNow(smartPool) || smartPool[0] || allNames[0] || '', history: [] } // select 组内核默认第一项（美国优先），静态显示与真配置一致
  proxies['香港智能'] = { name: '香港智能', type: 'URLTest', all: hk.length ? hk : allNames, now: smartNow(hk.length ? hk : allNames), history: [] }
  proxies['AI专用'] = { name: 'AI专用', type: 'URLTest', all: us.length ? us : allNames, now: smartNow(us.length ? us : allNames), history: [] }
  const groupNames = ['全球智能', '香港智能', 'AI专用', ...subNames]
  const curGroup = groupNames.includes(state.selectedGroup) ? state.selectedGroup : (currentSub()?.name || subNames[0] || '全球智能')
  proxies.PROXY = { name: 'PROXY', type: 'Selector', all: groupNames, now: curGroup, history: [] }
  proxies.GLOBAL = { name: 'GLOBAL', type: 'Selector', all: ['PROXY', ...groupNames, 'DIRECT'], now: 'PROXY', history: [] }
  return { proxies }
}
async function applySelection() {
  if (!core) return
  try {
    await api('PUT', '/proxies/GLOBAL', { name: 'PROXY' })
    const SMART = ['全球智能', '香港智能', 'AI专用']
    const grp = state.selectedGroup && (SMART.includes(state.selectedGroup) || state.subscriptions.some(x => x.name === state.selectedGroup)) ? state.selectedGroup : currentSub()?.name
    if (grp) { await api('PUT', '/proxies/PROXY', { name: grp }); if (state.selectedNode && !SMART.includes(grp)) await api('PUT', `/proxies/${encodeURIComponent(grp)}`, { name: state.selectedNode }).catch(() => {}) }
  } catch {}
}
async function ensureCore() {
  if (core) return '内核已在运行'
  if (!state.subscriptions.length) { pushLog('level=error 内核未启动：还没有导入订阅链接'); throw new Error('还没有导入订阅链接') }
  if (!coreStarting) coreStarting = (async () => {
    try { return await startCore() } catch (e) {
      // 自愈重试一次：瞬时失败（残留进程刚退出/端口刚释放）再试；端口冲突/无订阅/授权取消重试也没用，不重试
      if (/端口冲突|还没有导入订阅|授权被取消|找不到 mihomo/.test(e.message)) throw e
      pushLog('level=warning 内核启动失败，1 秒后自动重试一次：' + e.message)
      await new Promise(r => setTimeout(r, 1000))
      return startCore()
    }
  })().finally(() => { coreStarting = null })
  return coreStarting
}
function portFree(port) { return new Promise(res => { const srv = net.createServer(); srv.once('error', () => res(false)); srv.listen(port, '127.0.0.1', () => srv.close(() => res(true))) }) }
async function pickIpCheckPort() {
  for (let port = 44618; port <= 44637; port++) {
    if (port === state.port || port === 19090 || port === 1053) continue
    if (await portFree(port)) { ipCheckPort = port; return }
  }
  ipCheckPort = 44618
}
async function startCore() {
  if (core) return '内核已在运行'
  const busyPorts = await occupiedCorePorts()
  if (busyPorts.length) { const m = `端口冲突：${busyPorts.join('、')} 已被占用（可能是残留内核或其他代理软件），内核未启动；先 Cmd+Q 完全退出占用它的软件再试`; pushLog('level=error ' + m); throw new Error(m) }
  await pickIpCheckPort() // 专用入口端口被占就换下一个，不能拖垮整个内核启动
  const dir = await writeConfig(), bin = coreBin()
  if (!fs.existsSync(bin)) throw new Error('找不到 mihomo 内核文件：' + bin)
  if (state.tun && process.platform === 'darwin') {
    // TUN 要管理员权限：弹系统授权框，用户输密码后以 root 启动内核，日志落盘
    const logFile = path.join(dataDir(), 'logs', 'core.log'); fs.mkdirSync(path.dirname(logFile), { recursive: true })
    const q = x => `'${String(x).replace(/'/g, `'\\''`)}'`
    const shellCmd = `nohup ${q(bin)} -d ${q(dir)} >> ${q(logFile)} 2>&1 & echo $!`
    const script = `do shell script ${JSON.stringify(shellCmd)} with administrator privileges`
    const r = await run('osascript', ['-e', script])
    if (!r.ok) throw new Error('TUN 管理员授权被取消或失败，未开启虚拟网卡')
    corePid = Number(r.out.trim()) || 0; coreElevated = true; core = { elevated: true, pid: corePid }
    pushLog(`TUN 内核已以管理员权限启动 pid=${corePid}`)
  } else {
    core = spawn(bin, ['-d', dir], { stdio: ['ignore', 'pipe', 'pipe'] })
    core.stdout.setEncoding('utf8'); core.stderr.setEncoding('utf8') // StringDecoder 跨分片拼字，不产生 �
    core.stdout.on('data', d => String(d).split('\n').filter(Boolean).forEach(pushLog))
    core.stderr.on('data', d => String(d).split('\n').filter(Boolean).forEach(pushLog))
    core.on('error', e => pushLog('level=error 内核进程错误：' + e.message))
    core.on('exit', (code, signal) => { const intentional = coreStopping; stopPolling(); pushLog(`内核退出 code=${code} signal=${signal || ''}${intentional ? '（主动停止）' : ''}`); core = null; corePid = 0; coreStartedAt = 0; coreElevated = false; safeSend('core-exit', code)
      // 内核跟 Clash 一样常驻：只要不是主动停/退出软件，意外退出就自动拉起，不依赖系统代理开没开
      if (!intentional && !quitting && (desiredRunning || state.tun) && state.subscriptions.length) setTimeout(() => { if (!quitting && !core && (desiredRunning || state.tun) && state.subscriptions.length) ensureCore().then(() => pushLog('内核已自动重启')).catch(e => pushLog('level=error 内核自动重启失败：' + e.message)) }, 1000) })
  }
  for (let i = 0; i < 40; i++) {
    try {
      await api('GET', '/version'); if (!coreStartedAt) coreStartedAt = Date.now(); startPolling()
      await applySelection() // 恢复上次选的订阅组/节点，不强制改回全球智能
      return '内核已启动'
    } catch { await new Promise(r => setTimeout(r, 500)) }
  }
  // 启动超时必须清掉 core 标记，否则 ensureCore 永远回「已在运行」、再也拉不起来
  if (!coreElevated && core && core.kill) { try { core.kill('SIGKILL') } catch {} }
  core = null; corePid = 0; coreStartedAt = 0; coreElevated = false; stopPolling()
  throw new Error('内核启动超时（20 秒控制口无响应），最近日志：' + logs.slice(-3).map(x => x.line).join(' | ') + '；详情看 logs/core.log 与 error.log')
}

async function restoreProxySnapshot(snap){
  if(process.platform!=='darwin')return
  for(const st of snap){const svc=st.service
    for(const[k,cmd,stateCmd]of[['web','-setwebproxy','-setwebproxystate'],['secure','-setsecurewebproxy','-setsecurewebproxystate'],['socks','-setsocksfirewallproxy','-setsocksfirewallproxystate']]){
      const x=st[k];if(!x)continue
      if(x.host&&x.port)await run('networksetup',[cmd,svc,x.host,String(x.port)])
      await run('networksetup',[stateCmd,svc,x.enabled?'on':'off'])}}}
function startWatchdog() {
  stopWatchdog()
  watchdogTimer = setInterval(async () => {
    if (!desiredRunning || watchdogBusy) return
    watchdogBusy = true
    try {
      if (!core) { pushLog('系统代理开着但内核不在，自动拉起内核'); await ensureCore() }
      const states = await getSystemProxyState()
      const ours = states.some(st => ['web','secure','socks'].some(k => isOurs(st[k])))
      if (!ours) {
        const { conflicts } = await detectProxyConflict()
        if (conflicts.length) { // 另一版/别的软件已接管：让出并停自己内核，绝不抢回打架
          desiredRunning = false; weSetProxy = false; stopWatchdog(); setTerminalEnv(false)
          pushLog(`系统代理已被 ${[...new Set(conflicts.map(c => c.host + ':' + c.port))].join('、')} 接管，V1 让出并停止内核释放占用`)
          if (!state.tun) await stopCore()
        } else { pushLog('系统代理被关闭，自动恢复为 127.0.0.1:' + state.port); await setSystemProxy(true); weSetProxy = true }
      }
    } catch (e) { pushLog('系统代理守护检查失败：' + e.message) } finally { watchdogBusy = false }
  }, 5000)
}
function stopWatchdog() { if (watchdogTimer) clearInterval(watchdogTimer); watchdogTimer = null }
async function stopSystemProxyOnly() {
  // 关系统代理只关系统代理，内核常驻不杀（照 Clash：开关是系统代理，内核一直跑）
  desiredRunning = false; stopWatchdog()
  const msgs = []
  try {
    const {conflicts}=await detectProxyConflict()
    const states=await getSystemProxyState()
    const ours=states.some(st=>['web','secure','socks'].some(k=>isOurs(st[k])))
    if(ours){msgs.push(await setSystemProxy(false))
      if(prevProxySnapshot){await restoreProxySnapshot(prevProxySnapshot);msgs.push('已还原接管前的系统代理设置');prevProxySnapshot=null}
      weSetProxy=false}
    else if(conflicts.length)msgs.push('系统代理现在是其他软件的，未动它')
    else msgs.push('系统代理未指向本软件，未做还原')
  } catch (e) { msgs.push('关系统代理失败：' + e.message) }
  try { msgs.push(setTerminalEnv(false)) } catch (e) { msgs.push('清终端变量失败：' + e.message) }
  if (!state.tun && core) msgs.push(await stopCore()) // 关代理且 TUN 关 = 停内核释放端口/占用，不再闲置占着让另一版开不了
  return msgs.filter(Boolean).join('；')
}
async function stopCore() {
  stopPolling()
  if (!core) return ''
  coreStopping = true
  try {
    if (coreElevated && corePid) {
      const r = await run('osascript', ['-e', `do shell script "kill ${corePid}" with administrator privileges`])
      core = null; corePid = 0; coreStartedAt = 0; coreElevated = false
      return r.ok ? 'TUN 内核已停止' : 'TUN 内核停止授权被取消，它可能还在运行'
    }
    const proc = core; core = null
    await new Promise(res => { const t = setTimeout(() => { try { proc.kill('SIGKILL') } catch {} res() }, 2500); proc.once('exit', () => { clearTimeout(t); res() }); try { proc.kill() } catch { clearTimeout(t); res() } })
    corePid = 0; coreElevated = false
    return '内核已停止'
  } finally { coreStopping = false }
}
async function stopAll() { const a = await stopSystemProxyOnly(); const b = await stopCore(); return [a, b].filter(Boolean).join('；') }

let forcedReloading = false
const isDomesticHost = host => host.endsWith('.cn') || DOMESTIC_DIRECT_DOMAINS.some(d => host === d || host.endsWith('.' + d))
async function monitorTunDirectApps(conns, flush = false) {
  if (!state.tun || state.mode !== 'rule' || forcedReloading) return 0
  const skipProcess = /^(Google Chrome|Chromium|Safari|Firefox|Microsoft Edge|mihomo|代理上网|畅行|ChangXing|ClashData|VueMiMo|VueClashMimo|Electron|Clash|WeChat|微信|QQ|DingTalk|钉钉|Feishu|飞书|kernel_task|launchd|mdnsresponder)$/i
  let changed = false, learned = 0
  for (const c of conns || []) {
    const host = String(c.metadata?.host || '').toLowerCase().replace(/\.$/, '')
    const process = String(c.metadata?.process || '').split('/').pop()
    if (!host || !process || skipProcess.test(process) || isDomesticHost(host)) continue
    if (/^(\d+\.){3}\d+$/.test(host) || host === 'localhost' || host.endsWith('.local')) continue
    // TUN 是临时接管、不是常开：除了走直连被发现的，WhatsApp/Gemini 等桌面 App 在 TUN 下
    // 无论走直连还是代理，访问的国外域名都学下来存持久规则（PROCESS-NAME + 域名），
    // 关掉 TUN 后只开系统代理也能命中，不用一直开 TUN。浏览器登录回调的 localhost 本就直连置顶。
    const learnApp = /whatsapp|gemini|google|anthropic|claude|openai|chatgpt/i.test(process)
    if (!learnApp && !(c.chains || []).includes('DIRECT')) continue
    if (state.forcedProxyApps.length >= 500 || state.customRules.length >= 1000) continue // 学习记录封顶，不无限涨拖慢规则生成
    if (!state.forcedProxyApps.some(x => x.process === process && x.host === host)) {
      state.forcedProxyApps.push({ process, host, at: new Date().toISOString() }); changed = true; learned++
      pushLog(`TUN 学习：${process} 访问 ${host}，已记入持久规则（关 TUN 后保留）`)
    }
    if (!state.customRules.includes(host)) { state.customRules.push(host); changed = true }
  }
  if (!changed) { if (flush) clearTimeout(monitorTunDirectApps._t); return 0 }
  saveState(state)
  if (flush) { // 关 TUN 前最后一波：只学习落盘，配置由恢复系统代理时重启内核统一写入生效，不再等防抖
    clearTimeout(monitorTunDirectApps._t)
    pushLog(`TUN 关闭前最后学习 ${learned} 条，规则已落盘，恢复系统代理时写入配置生效`)
    return learned
  }
  // 防抖：TUN 下一波连接会学到一串域名，攒 3 秒再重载一次，不每秒重启配置
  clearTimeout(monitorTunDirectApps._t)
  monitorTunDirectApps._t = setTimeout(async () => { if (forcedReloading) return; forcedReloading = true
  try { await writeConfig(); await api('PUT', '/configs?force=true', { path: path.join(dataDir(), 'mihomo', 'config.yaml') }); pushLog('TUN 学到的规则已生效并持久保存（关 TUN 后只开系统代理也走代理）') }
  catch (e) { pushLog('强制代理规则重载失败：' + e.message) } finally { forcedReloading = false } }, 3000)
  return learned
}
let pollFailLogged = false, pollInFlight = false, pollSeq = 0
function startPolling() {
  stopPolling()
  pollTimer = setInterval(async () => { if (pollInFlight) return; pollInFlight = true; const seq = ++pollSeq;
    try {
      const c = await api('GET', '/connections')
      const now = Date.now()
      if (lastTotals.t) {
        const dt = (now - lastTotals.t) / 1000
        speed = { down: Math.max(0, (c.downloadTotal - lastTotals.down) / dt), up: Math.max(0, (c.uploadTotal - lastTotals.up) / dt), downTotal: c.downloadTotal || 0, upTotal: c.uploadTotal || 0, connections: (c.connections || []).length }
      }
      lastTotals = { up: c.uploadTotal || 0, down: c.downloadTotal || 0, t: now }
      try { recordTrafficSample(c.downloadTotal || 0, new Date(now)); Object.assign(speed, trafficSnapshot(new Date(now))) } catch {}
      // 连接/warning 一律不弹框，只记日志落盘。
      monitorTunDirectApps(c.connections)
      safeSend('traffic', speed)
      pollFailLogged = false
    } catch (e) { if (!pollFailLogged) { pollFailLogged = true; pushLog('level=warning 流量轮询失败（内核接口没响应，恢复后自动继续）：' + e.message) } } finally { if (seq === pollSeq) pollInFlight = false }
  }, 1000)
}
function stopPolling() { if (pollTimer) clearInterval(pollTimer); pollTimer = null }
function directLookup(hostname, options, callback) {
  // 公网直连测速不能用系统 DNS：系统 DNS 可能被代理软件改成 fake-ip（198.18.x.x），直连假 IP 必然失败/为 0。
  // 改用国内 DNS 直接解析，并过滤 fake-ip/私网地址。
  const resolver = new dns.Resolver({ timeout: 3000, tries: 1 })
  resolver.setServers(['223.5.5.5', '119.29.29.29', '114.114.114.114'])
  resolver.resolve4(hostname, (err, addrs) => {
    const real = (addrs || []).filter(a => !/^(198\.1[89]\.|10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a))
    if (err || !real.length) return callback(err || new Error(hostname + ' 国内DNS没解析到真实IP'))
    if (options?.all) callback(null, real.map(address => ({ address, family: 4 })))
    else callback(null, real[0], 4)
  })
}
function downloadTest(useProxy) {
  // 多端点轮换：直连用国内镜像（版本会下线，多版本多镜像候选），代理用多个国外测速端点走 CONNECT 隧道 https。
  // 之前直连写死 ubuntu-24.04.1（已下线全 404）且单连接超时 8 秒、总时限 10 秒，轮换到第二个端点就被总时限杀掉、错误还没记上，只剩“没下载到数据”。
  // 之前代理只押 speed.cloudflare.com 一个端点四连接，节点到它超时就全灭。改每连接候选列表轮换、单次尝试 5 秒、总时限 15 秒。
  // 公网直连只用百度/腾讯/阿里国内端点，不用 Cloudflare 等国外端点（测出国速度不是宽带）
  const directCandidates = [
    'https://mirrors.aliyun.com/ubuntu-releases/24.04/ubuntu-24.04.5.1-desktop-amd64.iso',
    'https://mirrors.cloud.tencent.com/ubuntu-releases/24.04/ubuntu-24.04.5.1-desktop-amd64.iso',
    'https://issuepcdn.baidupcs.com/issue/netdisk/yunguanjia/BaiduNetdisk_8.2.1.102.exe',
    'https://mirrors.aliyun.com/ubuntu-releases/24.04/ubuntu-24.04.4-desktop-amd64.iso',
    'https://mirrors.cloud.tencent.com/ubuntu-releases/24.04/ubuntu-24.04.4-desktop-amd64.iso',
    'https://dldir1.qq.com/qqfile/qq/PCQQ9.7.23/QQ9.7.23.29305.exe',
    'https://issuecdn.baidupcs.com/issue/netdisk/MACguanjia/BaiduNetdisk_mac_4.11.0.dmg'
  ]
  const proxyCandidates = [
    'https://speed.cloudflare.com/__down?bytes=52428800',
    'https://cachefly.cachefly.net/100mb.test',
    'https://speed.hetzner.de/100MB.bin',
    'https://proof.ovh.net/files/100Mb.dat',
    'https://speedtest.tele2.net/100MB.zip'
  ]
  return new Promise(resolve => {
    const start = Date.now(); let got = 0, done = false, active = 0; const errors = [], reqs = new Set(), perHost = {}
    // 采样算峰值窗口速度：把 DNS/TLS 建连和 TCP 爬坡时间算进平均会严重拉低千兆宽带（31.7 的由来之一），
    // 取任意 >=2 秒窗口的最高速率才是线路真实带宽；同时保留全程平均供日志对照。
    const samples = [{ t: 0, got: 0 }]
    const sampler = setInterval(() => samples.push({ t: (Date.now() - start) / 1000, got }), 250)
    const finish = why => {
      if (done) return; done = true; clearTimeout(timer); clearInterval(sampler)
      for (const r of reqs) r.destroy()
      const s = Math.max((Date.now() - start) / 1000, 0.1)
      samples.push({ t: s, got })
      let peak = got / s
      for (let i = 0; i < samples.length; i++) for (let j = i + 1; j < samples.length; j++) {
        const dt = samples[j].t - samples[i].t; if (dt < 2) continue
        peak = Math.max(peak, (samples[j].got - samples[i].got) / dt); break
      }
      const ok = got > 256 * 1024
      const result = { ok, err: ok ? '' : ([...new Set(errors)].join('；') || why || '没下载到数据'),
        mbps: peak * 8 / 1e6, kbs: peak / 1024, mbs: peak / 1e6, avgMbs: got / s / 1e6, avgMbps: got * 8 / s / 1e6 }
      const hosts = Object.entries(perHost).sort((a, b) => b[1] - a[1]).map(([h, b]) => `${h} ${(b / 1048576).toFixed(1)}MB`).join('、')
      pushLog(`测速${useProxy ? '代理' : '公网直连'}：峰值 ${result.mbs.toFixed(1)} MB/s（${result.mbps.toFixed(0)} Mbps），全程平均 ${result.avgMbs.toFixed(1)} MB/s（${result.avgMbps.toFixed(0)} Mbps），共 ${(got / 1048576).toFixed(1)}MB / ${s.toFixed(1)}s，端点分布 ${hosts || '无'}${result.err ? '，失败原因：' + result.err : ''}`)
      resolve(result)
    }
    const timer = setTimeout(() => finish('总时限内没下够数据'), useProxy ? 15000 : 12000)
    const streamDone = () => { if (--active === 0) finish() }
    const one = (candidates, hops = 0, seg = 0) => {
      if (done) return
      const url = candidates[0]
      if (!url) { streamDone(); return }
      active++
      let settled = false
      // 独立看门狗：DNS 解析挂住时 socket 超时不触发（VM 实测），必须自己计时换端点
      const watchdog = setTimeout(() => { try { req && req.destroy() } catch {} fail('连接超时') }, 6000)
      const fail = msg => {
        if (settled || done) return; settled = true; clearTimeout(watchdog)
        errors.push((new URL(url).hostname) + ' ' + msg)
        if (candidates.length > 1) { active--; one(candidates.slice(1), 0, seg) } else streamDone()
      }
      const onRes = res => {
        if ([301,302,303,307,308].includes(res.statusCode) && res.headers.location && hops < 5) {
          res.resume(); settled = true; clearTimeout(watchdog); active--; one([new URL(res.headers.location, url).href, ...candidates.slice(1)], hops + 1, seg); return
        }
        if (res.statusCode === 416 && seg >= 0) { res.resume(); settled = true; clearTimeout(watchdog); active--; one(candidates, hops, -1); return }
        if (res.statusCode >= 400) { res.resume(); fail('HTTP ' + res.statusCode); return }
        res.on('data', c => { clearTimeout(watchdog); got += c.length; const h = new URL(url).hostname; perHost[h] = (perHost[h] || 0) + c.length })
        res.on('end', () => { if (!settled) { settled = true; clearTimeout(watchdog); streamDone() } })
        res.on('error', e => fail(e.message))
      }
      let req
      try {
        const u = new URL(url)
        if (useProxy) {
          // 走内核 mixed-port 的 CONNECT 隧道再 TLS，域名进规则命中 PROXY 置顶/MATCH 兜底
          req = http.request({ host: '127.0.0.1', port: state.port, method: 'CONNECT', path: `${u.hostname}:443` })
          req.on('connect', (res, socket) => {
            if (res.statusCode !== 200) { socket.destroy(); fail('CONNECT HTTP ' + res.statusCode); return }
            const tlsSock = tls.connect({ socket, servername: u.hostname }, () => {
              const r2 = https.request({ host: u.hostname, path: u.pathname + u.search, headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Encoding': 'identity' }, agent: false, createConnection: () => tlsSock }, onRes)
              reqs.add(r2); r2.on('close', () => reqs.delete(r2)); r2.on('error', e => fail(e.message))
              r2.setTimeout(5000, () => r2.destroy(new Error('连接超时'))); r2.end()
            })
            tlsSock.on('error', e => fail(e.message))
          })
        } else {
          const lib = u.protocol === 'https:' ? https : http
          const opts = { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Encoding': 'identity', ...(seg >= 0 ? { Range: `bytes=${seg * 268435456}-${(seg + 1) * 268435456 - 1}` } : {}) }, lookup: directLookup }
          if (u.protocol === 'https:') opts.servername = u.hostname
          req = lib.get(url, opts, onRes)
        }
      } catch (e) { fail(e.message); return }
      reqs.add(req)
      req.on('close', () => reqs.delete(req))
      req.on('error', e => fail(e.message))
      req.setTimeout(5000, () => req.destroy(new Error('连接超时')))
      if (useProxy) req.end()
    }
    const cands = useProxy ? proxyCandidates : directCandidates
    // 直连 8 连接并发（阿里/腾讯/百度/QQ 多端点轮换+分段 Range），单连接限速测不出千兆；代理 6 连接
    const n = useProxy ? 6 : 8
    for (let i = 0; i < n; i++) one([...cands.slice(i % cands.length), ...cands.slice(0, i % cands.length)], 0, i)
  })
}
// 首页硬件信息：Wi-Fi（频段/频宽/信道/信号/协商速率/协议/网络名/流量）+ 有线网卡（厂商/产品/驱动/插线协商速率/流量）。
// macOS 读 system_profiler（SPAirPortDataType / SPEthernetDataType / SPNetworkDataType）+ ifconfig + netstat，无需管理员权限。
// 协商速率是理论上限（Mbps），实际下载约一半；648 Mbps ÷ 8 = 81 MB/s 理论，实际约 30-40 MB/s。
// “1704 802.11be”里 1704 是 Wi-Fi 网络名（SSID），802.11be 就是 Wi-Fi 7（ax=Wi-Fi 6，ac=Wi-Fi 5）。
let netCache = { t: 0, base: null }
const trafficPrev = {}
function phyLabel(phy) {
  const m = String(phy || '').match(/802\.11\s*([a-z]+)/i)
  const gen = { be: 'Wi-Fi 7', ax: 'Wi-Fi 6', ac: 'Wi-Fi 5', n: 'Wi-Fi 4' }[m?.[1]?.toLowerCase()]
  return phy ? phy + (gen ? `（${gen}）` : '') : ''
}
function parseWifi(obj) {
  let iface = null, cur = null
  const walk = o => {
    if (!o || typeof o !== 'object' || cur) return
    if (o.spairport_current_network_information) { iface = o; cur = o.spairport_current_network_information; return }
    for (const v of Object.values(o)) walk(v)
  }
  walk(obj)
  if (!cur) return { ok: false, err: 'Wi-Fi 未连接（可能在用网线）' }
  const ch = String(cur.spairport_network_channel || '') // 例 "40 (5GHz, 80MHz)" / "6 (2GHz, 20MHz)"
  const m = ch.match(/(\d+)\s*\(([^,)]+)(?:,\s*([^)]+))?\)/)
  const sig = String(cur.spairport_signal_noise || '').match(/(-?\d+)\s*dBm\s*\/\s*(-?\d+)\s*dBm/)
  const modes = String(iface?.spairport_supported_phymodes || iface?.spairport_caps || '')
  const phy = String(cur.spairport_network_phymode || '')
  return { ok: true, ssid: cur._name || '', iface: iface?._name || '', channel: m ? m[1] : '',
    band: m ? m[2].trim().replace('2GHz', '2.4GHz') : '', width: m && m[3] ? m[3].trim() : '',
    signal: sig ? Number(sig[1]) : null, noise: sig ? Number(sig[2]) : null,
    rate: Number(cur.spairport_network_rate) || 0, phy, phyLabel: phyLabel(phy),
    card: String(iface?.spairport_wireless_card_type || ''), modes,
    support7: /802\.11be|\bbe\b/.test(modes) || /802\.11be/.test(phy),
    security: String(cur.spairport_security_mode || ''),
    country: String(iface?.spairport_wireless_country_code || cur.spairport_network_country_code || '') }
}
function collectObjects(obj, pred, out = []) {
  if (!obj || typeof obj !== 'object') return out
  if (!Array.isArray(obj) && pred(obj)) out.push(obj)
  for (const v of Object.values(obj)) collectObjects(v, pred, out)
  return out
}
function parseEthernet(ethObj, netObj) {
  const nets = {}
  for (const n of collectObjects(netObj, o => o.interface && (o.hardware || o.MAC)))
    nets[n.interface] = { name: n._name || '', hardware: n.hardware || '', mac: n.MAC || '',
      ip: Array.isArray(n.ip) ? n.ip[0] : (n.ip || '') }
  const list = collectObjects(ethObj, o => o.spethernet_BSD_Device_Name || o.spethernet_Product).map(o => {
    const dev = o.spethernet_BSD_Device_Name || ''
    return { dev, name: o._name || nets[dev]?.name || '', vendor: o.spethernet_Vendor || '',
      product: o.spethernet_Product || '', driver: o.spethernet_Driver || o.spethernet_Driver_Version || '',
      subtype: o.spethernet_MediaSubtype || '', options: o.spethernet_MediaOptions || '',
      mac: o.spethernet_MAC_Address || nets[dev]?.mac || '', ip: nets[dev]?.ip || '' }
  }).filter((x, i, a) => x.dev && a.findIndex(y => y.dev === x.dev) === i)
  // 没读到 SPEthernet 条目时，用 SPNetwork 里的 Ethernet 接口兜底，至少显示接口/插线状态
  if (!list.length) for (const [dev, n] of Object.entries(nets))
    if (/ethernet/i.test(n.hardware) || /ethernet|有线/i.test(n.name))
      list.push({ dev, name: n.name, vendor: '', product: '', driver: '', subtype: '', options: '', mac: n.mac, ip: n.ip })
  const score = x => (/2500|2\.5/.test(x.subtype + x.product + x.options) ? 2 : 0) + (/ethernet|有线/i.test(x.name) ? 1 : 0)
  list.sort((a, b) => score(b) - score(a))
  return list
}
function runText(cmd, args, timeout = 15000) {
  return new Promise(resolve => execFile(cmd, args, { timeout, maxBuffer: 4 * 1024 * 1024 },
    (e, stdout) => resolve(e ? '' : stdout)))
}
function parseTraffic(text) {
  const out = {}
  for (const line of String(text).split('\n')) {
    const f = line.trim().split(/\s+/)
    // netstat -ibn: Name Mtu Network Address Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll
    if (f.length < 10 || !/^en\d+$/.test(f[0])) continue
    const down = Number(f[6]), up = Number(f[9])
    if (!Number.isFinite(down) || !Number.isFinite(up)) continue
    if (!out[f[0]] || down + up > out[f[0]].downTotal + out[f[0]].upTotal) out[f[0]] = { downTotal: down, upTotal: up }
  }
  const now = Date.now()
  for (const [dev, t] of Object.entries(out)) {
    const p = trafficPrev[dev], dt = p ? (now - p.t) / 1000 : 0
    t.downRate = p && dt > 0 ? Math.max(0, (t.downTotal - p.downTotal) / dt) : 0
    t.upRate = p && dt > 0 ? Math.max(0, (t.upTotal - p.upTotal) / dt) : 0
    trafficPrev[dev] = { ...t, t: now }
  }
  return out
}
async function networkInfo(force) {
  if (process.platform !== 'darwin') return { wifi: { ok: false, err: '仅 macOS 显示硬件信息' }, ethernet: [] }
  if (force || !netCache.base || Date.now() - netCache.t > 15000) {
    const [air, eth, net] = await Promise.all([
      runText('/usr/sbin/system_profiler', ['SPAirPortDataType', '-json']),
      runText('/usr/sbin/system_profiler', ['SPEthernetDataType', '-json']),
      runText('/usr/sbin/system_profiler', ['SPNetworkDataType', '-json'])])
    let wifi, ethernet = []
    try { wifi = parseWifi(JSON.parse(air)) } catch (e) { wifi = { ok: false, err: '读取 Wi-Fi 失败：' + e.message } }
    try { ethernet = parseEthernet(JSON.parse(eth || '{}'), JSON.parse(net || '{}')) } catch {}
    netCache = { t: Date.now(), base: { wifi, ethernet } }
  }
  const { wifi, ethernet } = netCache.base
  const traffic = parseTraffic(await runText('/usr/sbin/netstat', ['-ibn'], 5000))
  const [ethOut, wifiIp] = await Promise.all([
    Promise.all(ethernet.map(async e => {
      const out = await runText('/sbin/ifconfig', [e.dev], 5000)
      return { ...e, media: (out.match(/media:\s*(.+)/) || [])[1]?.trim() || '', active: /status:\s*active/.test(out),
        ip: (out.match(/inet\s+(\d+\.\d+\.\d+\.\d+)/) || [])[1] || e.ip, traffic: traffic[e.dev] || null }
    })),
    wifi.iface ? runText('/sbin/ifconfig', [wifi.iface], 5000).then(out => (out.match(/inet\s+(\d+\.\d+\.\d+\.\d+)/) || [])[1] || '') : Promise.resolve('')
  ])
  return { wifi: { ...wifi, ip: wifiIp, traffic: wifi.iface ? (traffic[wifi.iface] || null) : null }, ethernet: ethOut }
}
ipcMain.handle('network-info', async (_e, force) => networkInfo(!!force))
ipcMain.handle('wifi-info', async (_e, force) => (await networkInfo(!!force)).wifi)
ipcMain.handle('client-error', (_e, text) => { pushLog('level=error 界面错误：' + String(text || '').slice(0, 2000)); return null })
ipcMain.handle('state', async () => {
  let systemProxyOn = false
  try { const states = await getSystemProxyState(); systemProxyOn = states.some(st => ['web','secure','socks'].some(k => isOurs(st[k]))) } catch {}
  return { ...state, subscriptions: state.subscriptions.map(sanitizeSub),
    subscription: sanitizeSub(currentSub()), running: systemProxyOn, systemProxyOn, coreRunning: !!core, coreStartedAt, speed,
    traffic: trafficSnapshot(), paths: { dataDir: dataDir(), stateFile: stateFile(), configFile: path.join(dataDir(), 'mihomo', 'config.yaml'), trafficLog: trafficLogFile(), coreLog: path.join(dataDir(), 'logs', 'core.log'), errorLog: path.join(dataDir(), 'logs', 'error.log') } }
})
async function reloadCoreIfRunning() {
  if (!core) { if ((desiredRunning || state.tun) && state.subscriptions.length) ensureCore().catch(e => pushLog('level=error 内核启动失败：' + e.message)); return } // 闲置不开内核，不占另一版
  const wasProxy = desiredRunning, snap = prevProxySnapshot
  await stopCore(); prevProxySnapshot = snap
  await ensureCore()
  if (wasProxy) { desiredRunning = true; await setSystemProxy(true); weSetProxy = true; setTerminalEnv(true); startWatchdog() }
}
async function downloadSub(url) {
  const { text, userinfo } = await fetchText(url)
  const sub = YAML.parse(text)
  if (!sub || !Array.isArray(sub.proxies) || !sub.proxies.length) {
    const t = text.trim()
    if (/^[A-Za-z0-9+/=\s]+$/.test(t) && t.length > 100) throw new Error('这是 base64 订阅格式，本软件只认 Clash YAML 格式（带 proxies: 节点列表）。在订阅站选 Clash 格式的链接再导入')
    if (/^(vmess|vless|trojan|ss|hysteria2|tuic|anytls):\/\//m.test(t)) throw new Error('这是节点链接列表格式，本软件只认 Clash YAML 格式（带 proxies: 节点列表）。在订阅站选 Clash 格式的链接再导入')
    throw new Error('下载到了但里面没有 proxies 节点列表，订阅不是 Clash YAML 格式')
  }
  const types = countProxyTypes(sub.proxies)
  const info = {}; String(userinfo).split(';').forEach(kv => { const i = kv.indexOf('='); if (i > 0) info[kv.slice(0, i).trim()] = Number(kv.slice(i + 1).trim()) })
  return { raw: text, count: sub.proxies.length, types, updated: new Date().toLocaleString(),
    used: (info.upload || 0) + (info.download || 0), total: info.total || 0,
    expire: info.expire ? new Date(info.expire * 1000).toLocaleDateString() : '' }
}
ipcMain.handle('import-sub', async (_e, arg) => {
  const url = typeof arg === 'string' ? arg : arg?.url, nameIn = typeof arg === 'object' ? (arg.name || '').trim() : ''
  if (!/^https?:\/\//.test(url || '')) throw new Error('链接不对，要以 http:// 或 https:// 开头')
  const data = await downloadSub(url.trim())
  const exist = state.subscriptions.find(s => s.url === url.trim())
  if (exist) { // 同一链接再导入 = 更新这一条，不新增、不动其他订阅
    Object.assign(exist, data); if (nameIn && !RESERVED_GROUP_NAMES.has(nameIn) && !state.subscriptions.some(x => x !== exist && x.name === nameIn)) exist.name = nameIn
    saveState(state); await reloadCoreIfRunning()
    return { count: data.count, msg: `订阅「${exist.name}」已更新，${data.count} 个节点` }
  }
  let name = nameIn || `订阅${state.subscriptions.length + 1}`
  if (RESERVED_GROUP_NAMES.has(name)) name += '订阅' // 和智能组/PROXY 同名会让内核分组冲突
  while (state.subscriptions.some(s => s.name === name)) name += '·'
  const item = { id: 'sub-' + Date.now(), name, url: url.trim(), ...data }
  state.subscriptions.push(item)
  if (!state.currentSubId) state.currentSubId = item.id
  saveState(state); await reloadCoreIfRunning()
  return { count: data.count, msg: `已添加订阅「${name}」，${data.count} 个节点（共 ${state.subscriptions.length} 条订阅）` }
})
ipcMain.handle('switch-sub', async (_e, id) => {
  const s = state.subscriptions.find(x => x.id === id); if (!s) throw new Error('订阅不存在')
  state.currentSubId = id; saveState(state)
  if (core) { try { await api('PUT', '/proxies/PROXY', { name: subGroupName(s) }) } catch (e) { throw new Error('切换订阅失败：内核里没有「' + s.name + '」分组（节点可能全不支持），先刷新订阅。' + e.message) } }
  return null // 不弹已切换提示，选中态本身就是反馈
})
ipcMain.handle('refresh-sub', async (_e, id) => {
  const s = state.subscriptions.find(x => x.id === id); if (!s) throw new Error('订阅不存在')
  Object.assign(s, await downloadSub(s.url)); saveState(state); await reloadCoreIfRunning()
  return `订阅「${s.name}」已刷新，${s.count} 个节点`
})
ipcMain.handle('delete-sub', async (_e, id) => {
  const s = state.subscriptions.find(x => x.id === id); if (!s) throw new Error('订阅不存在')
  state.subscriptions = state.subscriptions.filter(x => x.id !== id)
  if (state.currentSubId === id) state.currentSubId = state.subscriptions[0]?.id || null
  saveState(state)
  if (state.subscriptions.length) await reloadCoreIfRunning()
  else { state.tun = false; saveState(state); if (core) await stopAll() } // 没订阅了 TUN 一并关，下次导入不突然弹管理员授权
  return `订阅「${s.name}」已删除，还剩 ${state.subscriptions.length} 条`
})
function requireSubscription(action) {
  if (state.subscriptions.length && state.subscriptions.some(x => x.raw)) return
  const msg = `没有订阅，不能${action}：先到「订阅」页导入 Clash YAML 订阅链接。已扫描旧数据目录（${USERDATA_NAMES.join('/')}）仍未找到订阅`
  pushLog('level=error ' + msg)
  throw new Error(msg)
}
async function startAll() {
  requireSubscription('打开系统代理') // 无订阅禁止打开，不先抢系统代理再失败
  const {states,conflicts}=await detectProxyConflict()
  if(conflicts.length){
    const siblingOnly = conflicts.every(c => c.port === 45617) // V2 的端口：点开 V1 就是要接管，不弹确认、不失败
    if(!siblingOnly && !await confirmTakeover(conflicts))throw new Error('已取消打开：请先关掉另一个代理软件（系统代理正被它占用），再打开本软件')
    prevProxySnapshot=states
    if (siblingOnly) pushLog('系统代理原指向 V2(45617)，V1 直接接管；V2 看门狗会让出并停其内核')
  }
  desiredRunning = true
  try { const a = await ensureCore(); const b = await setSystemProxy(true); weSetProxy=true; const c = setTerminalEnv(true); startWatchdog(); return `${a}；${b}；${c}` }
  catch (e) {
    // 回滚：内核先起、系统代理后写，内核失败时系统代理根本没动；若写系统代理中途失败，
    // 必须把已写入的部分还原（有接管前快照还原快照，否则只关指向本软件的），清终端注入、停闲置内核，
    // 绝不留「系统代理指向没在跑的内核」导致全机断网。
    desiredRunning = false; stopWatchdog()
    try { const states = await getSystemProxyState(); const ours = states.some(st => ['web','secure','socks'].some(k => isOurs(st[k])))
      if (ours) { await setSystemProxy(false); if (prevProxySnapshot) { await restoreProxySnapshot(prevProxySnapshot); prevProxySnapshot = null } weSetProxy = false; pushLog('打开失败已回滚系统代理设置') } } catch (e2) { pushLog('level=error 打开失败回滚系统代理也失败：' + e2.message) }
    try { setTerminalEnv(false) } catch {}
    if (!state.tun && core) await stopCore().catch(() => {})
    pushLog('level=error 打开系统代理失败：' + e.message); throw e }
}
ipcMain.handle('toggle', async (_e, on) => on ? await startAll() : await stopSystemProxyOnly())
ipcMain.handle('tun', async (_e, on) => {
  if (on) requireSubscription('开启 TUN')
  if (!!on === !!state.tun && core) return state.tun ? 'TUN 模式已开启' : 'TUN 模式已关闭'
  if (on) {
    const r = await dialog.showMessageBox(win && !win.isDestroyed() ? win : null, { type: 'info', title: '开启 TUN 模式',
      message: 'TUN 是虚拟网卡，开启后 WhatsApp、Gemini 等所有应用流量都进内核过规则。',
      detail: 'macOS 需要管理员权限创建虚拟网卡，接下来会弹系统授权框，请输开机密码。关闭 TUN 或关闭上网时还会弹一次授权停掉它。',
      buttons: ['开启 TUN（弹系统授权）', '取消'], defaultId: 0, cancelId: 1 })
    if (r.response !== 0) throw new Error('已取消开启 TUN')
  }
  const wasProxy = desiredRunning, snap = prevProxySnapshot, prevTun = !!state.tun
  // 关 TUN 前先把最后一波连接学完（轮询是 1 秒一次，不等下一轮就关会漏掉刚访问的域名）
  if (!on && prevTun && core) {
    try { const c = await api('GET', '/connections'); await monitorTunDirectApps(c.connections, true) }
    catch (e) { pushLog('level=warning 关 TUN 前最后学习失败（已学到的规则不受影响）：' + e.message) }
  }
  await stopCore(); state.tun = !!on; saveState(state); prevProxySnapshot = snap
  // TUN 只是临时接管：关掉后自动恢复系统代理模式（开 TUN 前系统代理没开也恢复打开），
  // 学到的 PROCESS-NAME/域名强制代理规则随重启内核写入配置生效，应用之后走系统代理命中。
  const restoreProxy = !on && state.subscriptions.length > 0
  try { if (on || wasProxy || restoreProxy) await ensureCore() } catch (e) {
    if (on) { state.tun = prevTun; saveState(state); if (prevTun || wasProxy) await ensureCore().catch(() => {}); throw e } // 开 TUN 授权取消/启动失败回滚
    desiredRunning = false; pushLog('level=error TUN 已关闭，但自动恢复系统代理失败：' + e.message); throw new Error('TUN 已关闭，但自动恢复系统代理失败：' + e.message)
  }
  if (wasProxy || restoreProxy) { desiredRunning = true; await setSystemProxy(true); weSetProxy = true; setTerminalEnv(true); startWatchdog() }
  if (restoreProxy) pushLog(`TUN 已关闭，已自动恢复系统代理（127.0.0.1:${state.port}），学到的 ${(state.forcedProxyApps || []).length} 条 App 规则已写入配置生效`)
  return on ? 'TUN 已开启（临时接管，期间学到的 App 规则会持久保存）' : `TUN 已关闭，学到的 ${(state.forcedProxyApps || []).length} 条 App 规则已保留并生效，已自动恢复系统代理`
})
ipcMain.handle('mode', async (_e, mode) => { if (!['rule','global','direct'].includes(mode)) throw new Error('模式不对：' + mode); state.mode = mode; saveState(state)
  if (core) { if (mode === 'global') await api('PUT', '/proxies/GLOBAL', { name: 'PROXY' }).catch(() => {}); await api('PATCH', '/configs', { mode }) }
  return '模式：' + ({ rule: '规则', global: '全局（全部走代理）', direct: '直连' }[mode] || mode) })
ipcMain.handle('proxies', async () => { if (core) { try { return await api('GET', '/proxies') } catch {} } return staticProxies() })
ipcMain.handle('select-proxy', async (_e, { group, name }) => {
  if (group === 'PROXY') { state.selectedGroup = name; state.currentSubId = state.subscriptions.find(x => x.name === name)?.id || state.currentSubId; saveState(state) }
  else if (state.subscriptions.some(x => x.name === group)) { state.selectedGroup = group; state.selectedNode = name; state.currentSubId = state.subscriptions.find(x => x.name === group)?.id || state.currentSubId; saveState(state); if (core) await api('PUT', '/proxies/PROXY', { name: group }).catch(() => {}) }
  if (core) await api('PUT', `/proxies/${encodeURIComponent(group)}`, { name })
  return null })
ipcMain.handle('delay', async (_e, group) => {
  // 内核未起/端口冲突时测速失败不记 Timeout：不回 delay=0、不写历史、不隐藏，
  // 真实原因回界面提示 + 写 error.log。旧逻辑 ensureCore 抛错被界面吞掉，或全节点记 0 藏光。
  const notTested = msg => { pushLog('level=error ' + msg); return { delays: {}, failed: [], error: msg } }
  if (!core) {
    const busyPorts = await occupiedCorePorts()
    if (busyPorts.length) return notTested(`测速没测成：端口 ${busyPorts.join('、')} 已被占用（可能是另一版 ClashMimo 或其他代理软件在用），V1 内核没起来。这次不记 Timeout，节点不会被隐藏；关掉占用端口的软件后再测`)
  }
  try { await ensureCore() } catch (e) { return notTested(`测速没测成：内核没起来（${e.message}）。这次不记 Timeout，节点不会被隐藏`) }
  let p
  try { p = await api('GET', '/proxies') } catch (e) { return notTested(`测速没测成：${coreApiErrorText(e)}。这次不记 Timeout，节点不会被隐藏`) }
  const names = group === '全部' ? Object.values(p.proxies || {}).filter(x => !x.all && !['DIRECT','REJECT'].includes(x.name)).map(x => x.name)
    : p.proxies?.[group]?.all ? p.proxies[group].all.filter(n => !p.proxies[n]?.all)
    : p.proxies?.[group] ? [group] : [] // 单个节点名 = 只测当前节点
  const out = await delayAll(names)
  if (out.error) pushLog('level=error ' + out.error)
  if (!desiredRunning && !state.tun) await stopCore() // 手动测速临时起内核，测完释放，不闲置占用
  return out
})
ipcMain.handle('select-node', async (_e, name) => {
  const p = core ? await api('GET', '/proxies').catch(() => staticProxies()) : staticProxies()
  if (['全球智能', '香港智能', 'AI专用'].includes(name)) {
    const cs = currentSub(); const gn = state.subscriptions.some(x => x.name === state.selectedGroup) ? state.selectedGroup : (cs?.name || p.proxies?.PROXY?.now)
    state.selectedGroup = gn; state.selectedNode = name; saveState(state)
    if (core) { await api('PUT', `/proxies/${encodeURIComponent(gn)}`, { name }); await api('PUT', '/proxies/PROXY', { name: gn }); await api('PUT', '/proxies/GLOBAL', { name: 'PROXY' }) }
    return null
  }
  const grp = Object.values(p.proxies || {}).find(g => g.all?.includes(name) && state.subscriptions.some(x => x.name === g.name))
  if (!grp) throw new Error('找不到这个节点所属的订阅分组')
  state.selectedGroup = grp.name; state.selectedNode = name
  state.currentSubId = state.subscriptions.find(x => x.name === grp.name)?.id || state.currentSubId
  saveState(state)
  if (core) { await api('PUT', `/proxies/${encodeURIComponent(grp.name)}`, { name }); await api('PUT', '/proxies/PROXY', { name: grp.name }); await api('PUT', '/proxies/GLOBAL', { name: 'PROXY' }) }
  return null
})
ipcMain.handle('speedtest', async () => { const r = { direct: await downloadTest(false), proxy: core ? await downloadTest(true) : { ok: false, err: '先打开上网' } }; if (r.proxy.ok) lastProxySpeed = r.proxy; return r })
ipcMain.handle('copy-text', (_e, text) => { clipboard.writeText(String(text || '')); return true }) // 渲染进程 navigator.clipboard 在 file:// 下会静默失败，复制走主进程
function proxyGet(url, port, hops = 0) { return new Promise((resolve, reject) => { const u = new URL(url)
  const req = http.request({ host: '127.0.0.1', port: port || ipCheckPort, path: url, headers: { Host: u.hostname, 'User-Agent': 'proxy-app' } }, res => { const chunks=[]; res.on('data',c=>chunks.push(c)); res.on('end',()=>{ const b=Buffer.concat(chunks).toString('utf8'); if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) return hops >= 5 ? reject(new Error('查代理IP重定向太多次')) : proxyGet(new URL(res.headers.location, url).href, port, hops + 1).then(resolve, reject); if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode)); resolve(b) }) })
  req.on('error', reject); req.setTimeout(8000, () => req.destroy(new Error('查代理IP超时（当前节点可能连不通）'))); req.end() }) }
const COUNTRY_NAMES = { US: 'United States', SG: 'Singapore', HK: 'Hong Kong', JP: 'Japan', TW: 'Taiwan', KR: 'Korea', GB: 'United Kingdom', UK: 'United Kingdom', DE: 'Germany', FR: 'France', CA: 'Canada', AU: 'Australia', NL: 'Netherlands', MY: 'Malaysia', TH: 'Thailand', VN: 'Vietnam', PH: 'Philippines', ID: 'Indonesia', IN: 'India', TR: 'Turkey', RU: 'Russia', CN: 'China' }
const normCountry = c => COUNTRY_NAMES[String(c || '').trim().toUpperCase()] || String(c || '').trim()
const majority = vals => { const count = {}; for (const v of vals) if (v) count[v] = (count[v] || 0) + 1; return Object.entries(count).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0]?.[0] || '' } // 票数相同取信息更全的长值（ISP/AS）
async function currentChain() {
  const p = await api('GET', '/proxies'); const chain = []; let n = p.proxies?.PROXY?.now || ''
  for (let i = 0; i < 5 && n; i++) { chain.push(String(n).replace(/^\[[^\]]+\]\s*/, '')); const g = p.proxies?.[n]; if (!g?.now || g.now === n) break; n = g.now }
  return { node: n, via: chain.join(' › '), groupNow: p.proxies?.PROXY?.now || '' }
}
async function queryProxyIpOnce() {
  const ts = Date.now()
  const sources = [
    { url: `http://ip-api.com/json/?fields=status,message,query,country,regionName,city,timezone,isp,org,as,asname,hosting&_=${ts}`, parse: j => j.status === 'success' ? { ip: j.query, country: normCountry(j.country), region: j.regionName, city: j.city, timezone: j.timezone, isp: j.isp, org: j.org, asn: j.as, asname: j.asname, hosting: !!j.hosting } : null },
    { url: `http://ipinfo.io/json?_=${ts}`, parse: j => j.ip ? { ip: j.ip, country: normCountry(j.country), region: j.region, city: j.city, timezone: j.timezone, isp: j.org, org: j.org, asn: '', asname: '', hosting: false } : null },
    // api.ipify.org 只有 A 记录（无 AAAA），强制 IPv4 出口；ipapi.co 是双栈域名，节点服务器会走 IPv6 查回 IPv6 地址，已弃用
    { url: `http://api.ipify.org/?format=json&_=${ts}`, parse: j => j.ip ? { ip: j.ip, country: '', region: '', city: '', timezone: '', isp: '', org: '', asn: '', asname: '', hosting: false } : null },
  ]
  // 三站并行全查（不再首个成功就停）：同一 IP 以多数站的国家/城市为准，
  // 单站归属地数据库写错（美国节点查成新加坡）时另两站能纠正；IP 不一致时取多数站的 IP
  const settled = await Promise.allSettled(sources.map(async src => src.parse(JSON.parse(await proxyGet(src.url)))))
  // 只认 IPv4：三个查询站域名都只有 A 记录（ip-api/ipinfo/api.ipify.org 均无 AAAA，2026-12-20 DoH 核对），
  // 节点服务器解析不到 AAAA 只能走 IPv4 出口，查回的必是机房 IPv4；万一某站仍回 IPv6 直接丢弃，不显示
  const isV4 = ip => /^\d{1,3}(\.\d{1,3}){3}$/.test(String(ip || ''))
  const results = settled.filter(x => x.status === 'fulfilled' && isV4(x.value?.ip)).map(x => x.value)
  if (!results.length) {
    const err = settled.find(x => x.status === 'rejected')?.reason
    const e = new Error(err?.message || '查代理IP失败（没查到 IPv4 出口）'); e.code = err?.code || ''; throw e
  }
  const ip = majority(results.map(r => r.ip))
  const same = results.filter(r => r.ip === ip)
  const pick = k => majority(same.map(r => r[k])) || same.find(r => r[k])?.[k] || ''
  const isp = pick('isp'), org = pick('org'), asn = pick('asn')
  // 服务商一行：AS 号+名称（如 AS8796 FASTNET DATA INC），isp 与 as 重复时只留 as，不重复拼
  const provider = asn && isp && !asn.toLowerCase().includes(isp.toLowerCase().replace(/,?\s*(inc\.?|ltd\.?|llc)$/i, '').trim()) ? `${asn} · ${isp}` : (asn || isp || org)
  return { ip, country: pick('country'), region: pick('region'), city: pick('city'), timezone: pick('timezone'),
    isp, org, asn, asname: pick('asname'), provider,
    hosting: same.some(r => r.hosting), sources: same.length }
}
ipcMain.handle('proxy-info', async () => {
  if (!core) { const e = '内核未运行（系统代理/TUN 未开），不为查 IP 启动内核占用另一版'; pushLog('level=error 查代理IP失败：' + e); return { ok: false, err: e, bandwidth: lastProxySpeed } }
  // 经 ip-check 专用入口查（proxy: PROXY 强制当前组链出站，绕过规则/直连/全局模式），
  // 显示的就是当前节点的代理 IP；查询前后核对组链，期间切了节点就重查，不拿旧节点结果冒充
  let info = null, chain = null, lastErr = ''
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const before = await currentChain()
      try { info = await queryProxyIpOnce() }
      catch (e) {
        if (e.code !== 'ECONNREFUSED') throw e
        // 专用入口没监听（旧内核还在跑/配置没热更新）：重写配置热更新一次再查，不退回混合端口过规则
        await writeConfig(); await api('PUT', '/configs?force=true', { path: path.join(dataDir(), 'mihomo', 'config.yaml') })
        await new Promise(r => setTimeout(r, 600))
        info = await queryProxyIpOnce()
      }
      chain = await currentChain()
      if (chain.node === before.node) break
      info = null // 查询期间节点变了，结果作废重查
    } catch (e) { lastErr = e.message; break }
  }
  if (!info?.ip) { pushLog('level=error 查代理IP失败：' + (lastErr || '查询期间节点切换')); throw new Error(lastErr || '查代理IP失败，请重试') }
  let delay = 0
  try { const d = await api('GET', `/group/${encodeURIComponent(chain.groupNow)}/delay?url=${encodeURIComponent('http://www.gstatic.com/generate_204')}&timeout=5000`); delay = d[chain.node] || 0 } catch {}
  pushLog(`代理IP 经 ${chain.via} -> ${info.ip} ${[info.city, info.country].filter(Boolean).join(', ')}（${info.sources}站一致）`)
  return { ok: true, ...info, node: chain.node, via: chain.via, delay, bandwidth: lastProxySpeed }
})
ipcMain.handle('node-detail', async (_e, name) => {
  // 首页当前节点详情：从订阅原文找节点。服务器地址=订阅里写的节点服务器域名/IP（连接目标，不是出口IP）。
  // 加密/UUID 不是每个协议都有：VLESS/VMess/TUIC 才有 UUID，Trojan/SS/Hysteria2/AnyTLS 用密码、WireGuard 用私钥，
  // 以前界面固定显示「加密/UUID」两行，这些协议就全是空。按协议回真实加密方式和凭据类型，密码/私钥只回「已设置」不回原文。
  let target = String(name || '').trim()
  if (core) { // 传进来的是组名（全球智能等）时先跟内核组链解析到真节点
    try { const p = await api('GET', '/proxies'); for (let i = 0; i < 5; i++) { const g = p.proxies?.[target]; if (!g?.now || g.now === target) break; target = g.now } } catch {}
  }
  const bare = target.replace(/^\[[^\]]+\]\s*/, '').trim()
  for (const sub of state.subscriptions) {
    const doc = parseSubscription(sub); if (!doc) continue
    const n = (doc?.proxies || []).find(x => x && String(x.name).trim() === bare)
    if (!n) continue
    const type = normalizeProxyType(n.type)
    const uuid = String(n.uuid || '')
    const reality = !!(n['reality-opts'] || n.reality)
    const tls = !!n.tls || ['trojan', 'hysteria2', 'tuic', 'anytls'].includes(type)
    const cipher = String(n.cipher || '')
    const encParts = []
    if (reality) encParts.push('Reality')
    if (n.flow) encParts.push('Vision')
    if (cipher && cipher !== 'none') encParts.push(cipher)
    if (!encParts.length) encParts.push(type === 'wireguard' ? 'Noise' : tls ? 'TLS' : type === 'vless' ? 'none（靠 TLS/Reality）' : '无')
    else if (tls && !reality && type !== 'ss') encParts.push('TLS')
    const cred = uuid ? { label: 'UUID', value: uuid.slice(0, 4) + '…' + uuid.slice(-4) }
      : n.password ? { label: '密码', value: '已设置（不显示）' }
      : n['private-key'] ? { label: '私钥', value: '已设置（不显示）' }
      : n.username ? { label: '账号', value: '已设置（不显示）' }
      : { label: '凭据', value: '订阅里没写' }
    return { server: n.server || '', port: n.port || '', type: String(n.type || '').toUpperCase(),
      cipher, flow: n.flow || '', network: n.network || '', reality, tls, udp: n.udp !== false,
      encryption: [...new Set(encParts)].join(' · '), credLabel: cred.label, credValue: cred.value,
      uuidMasked: uuid ? uuid.slice(0, 4) + '…' + uuid.slice(-4) : '' }
  }
  pushLog('level=warning 节点详情没找到：' + target + '（订阅原文里没有同名节点）')
  return null
})
ipcMain.handle('settings', async (_e, s) => {
  let portChanged = false
  if (s.port) { const n = validatePort(s.port); portChanged = n !== state.port; state.port = n }
  if (s.autostart !== undefined) { state.autostart = !!s.autostart; app.setLoginItemSettings({ openAtLogin: state.autostart }) }
  if (s.logLevel && ['debug','info','warning','error'].includes(s.logLevel)) { state.logLevel = s.logLevel; if (core) { try { await writeConfig(); await api('PUT', '/configs?force=true', { path: path.join(dataDir(), 'mihomo', 'config.yaml') }) } catch {} } }
  if (s.allowLan !== undefined) { state.allowLan = !!s.allowLan; if (core) { try { await writeConfig(); await api('PUT', '/configs?force=true', { path: path.join(dataDir(), 'mihomo', 'config.yaml') }) } catch {} } }
  if (s.dnsOverride !== undefined) { const d = String(s.dnsOverride).trim(); if (d && !/^(https?:\/\/|\d{1,3}(\.\d{1,3}){3}$)/.test(d)) throw new Error('DNS 要填 DoH 地址（https://…/dns-query）或 DNS 服务器 IP'); state.dnsOverride = d } if (s.ipv6 !== undefined) state.ipv6 = !!s.ipv6; if (core && (s.dnsOverride !== undefined || s.ipv6 !== undefined)) { try { await writeConfig(); await api('PUT', '/configs?force=true', { path: path.join(dataDir(), 'mihomo', 'config.yaml') }) } catch {} }
  saveState(state)
  if (portChanged && core) { // 端口真变了就当场生效：重载内核监听新端口，系统代理/终端跟着指新端口，不留新旧对不上
    await reloadCoreIfRunning()
    if (desiredRunning) { await setSystemProxy(true); weSetProxy = true; setTerminalEnv(true); startWatchdog() }
    return '设置已保存，端口已切换到 ' + state.port + ' 并生效'
  }
  return '设置已保存'
})
ipcMain.handle('geo-update', async () => { await ensureCore(); await api('POST', '/configs/geo'); return 'GeoData 更新已触发' })
ipcMain.handle('save-traffic-log', async (_e, text) => { const f = trafficLogFile(); fs.mkdirSync(path.dirname(f), { recursive: true }); const buf = Buffer.from(String(text ?? ''), 'utf8'); fs.writeFileSync(f, buf); return { size: buf.length, msg: 'traffic.log 已保存' } })
ipcMain.handle('open-log-dir', () => shell.openPath(dataDir()))

// 规则：条数统计 + 手动按格式加规则（照现有格式 TYPE,值,PROXY/DIRECT/REJECT）
ipcMain.handle('rules-info', async () => {
  const entries = buildRuleEntries()
  const byTarget = {}, byType = {}, bySource = {}
  const rules = entries.map((x, i) => {
    const p = x.rule.split(','); const ti = p[p.length-1].toLowerCase()==='no-resolve' ? p.length-2 : p.length-1; const target = p[ti].toUpperCase()
    byTarget[target] = (byTarget[target] || 0) + 1; byType[p[0]] = (byType[p[0]] || 0) + 1; bySource[x.source] = (bySource[x.source] || 0) + 1
    return { index: i + 1, rule: x.rule, type: p[0], payload: p.slice(1, ti).join(','), target, source: x.source }
  })
  return { total: rules.length, rules, byTarget, byType, bySource, custom: state.customRules || [], subscription: bySource['订阅自带'] || 0, disabledCount: (state.disabledRules || []).length }
})
ipcMain.handle('add-rule', async (_e, rule) => {
  const r = String(rule || '').trim()
  const m = /^(DOMAIN|DOMAIN-SUFFIX|DOMAIN-KEYWORD|IP-CIDR|IP-CIDR6|GEOIP|GEOSITE|PROCESS-NAME|MATCH)(?:,([^,]+))?,(PROXY|DIRECT|REJECT)(,no-resolve)?$/i.exec(r)
  if (!m) throw new Error('格式不对，照这样写：DOMAIN-SUFFIX,example.com,PROXY')
  const norm = m[1].toUpperCase() === 'MATCH' ? `MATCH,${m[3].toUpperCase()}` : `${m[1].toUpperCase()},${(m[2] || '').trim()},${m[3].toUpperCase()}${m[4] ? ',no-resolve' : ''}`
  state.disabledRules = (state.disabledRules || []).filter(x => x !== norm)
  if (!state.customRules.includes(norm) && !buildRules().includes(norm)) state.customRules.push(norm)
  saveState(state)
  if (core) { await writeConfig(); await api('PUT', '/configs?force=true', { path: path.join(dataDir(), 'mihomo', 'config.yaml') }) }
  pushLog('手动加规则：' + norm)
  return '已加规则 ' + norm + (core ? '，已生效' : '，内核启动后生效')
})
ipcMain.handle('delete-rule', async (_e, rule) => {
  // 全部规则可删：手动的直接删，其余记入 disabledRules 生成配置时过滤；删错了可一键恢复
  if ((state.customRules || []).includes(rule)) state.customRules = state.customRules.filter(x => x !== rule)
  else if (!state.disabledRules.includes(rule)) state.disabledRules.push(rule)
  saveState(state)
  if (core) { await writeConfig(); await api('PUT', '/configs?force=true', { path: path.join(dataDir(), 'mihomo', 'config.yaml') }) }
  pushLog('删除规则：' + rule)
  return '已删规则 ' + rule
})
ipcMain.handle('restore-rules', async () => {
  const n = (state.disabledRules || []).length; state.disabledRules = []; saveState(state)
  if (core) { await writeConfig(); await api('PUT', '/configs?force=true', { path: path.join(dataDir(), 'mihomo', 'config.yaml') }) }
  return `已恢复 ${n} 条被删的规则`
})
// 日志：读落盘 core.log 尾部，按等级解析（TUN 内核直写文件也读得到）
ipcMain.handle('logs', async () => {
  let lines = []
  try { // 只读文件尾部 1MB：日志页每 3 秒刷新，整读 5MB 再切 3000 行是白烧 CPU
    const f = path.join(dataDir(), 'logs', 'core.log'), size = fs.statSync(f).size, len = Math.min(size, 1024 * 1024)
    const buf = Buffer.alloc(len), fd = fs.openSync(f, 'r'); fs.readSync(fd, buf, 0, len, size - len); fs.closeSync(fd)
    lines = buf.toString('utf8').split('\n').filter(Boolean).slice(-3000)
  } catch {}
  const parse = line => { const m = /level=(debug|info|warning|warn|error)/i.exec(line) || /\[(debug|info|warning|warn|error)\]/i.exec(line); let lv = m ? m[1].toLowerCase() : 'info'; if (lv === 'warn') lv = 'warning'; return { level: lv, line } }
  const all = lines.map(parse)
  const counts = {}; for (const x of all) counts[x.level] = (counts[x.level] || 0) + 1
  return { logs: all, counts, logLevel: state.logLevel }
})
ipcMain.handle('get-global-extend', (_e,k)=> state[k==='script'?'globalScript':'globalMerge']||'')
ipcMain.handle('save-global-extend', async (_e,{kind,text})=>{ state[kind==='script'?'globalScript':'globalMerge']=text; saveState(state); await reloadCoreIfRunning(); return '已保存' })
ipcMain.handle('clear-logs', async () => { logs.length = 0; await logQueue; try { await fs.promises.writeFile(path.join(dataDir(), 'logs', 'core.log'), '') } catch {} return '日志已清空' })
ipcMain.handle('reorder-subs', async (_e, ids) => { const order = Array.isArray(ids) ? ids : []; state.subscriptions.sort((a,b)=>{ const ia=order.indexOf(a.id), ib=order.indexOf(b.id); return (ia<0?1e9:ia)-(ib<0?1e9:ib) }); saveState(state); return '订阅顺序已保存' })
ipcMain.handle('rename-sub', async (_e, { id, name }) => {
  const s = state.subscriptions.find(x => x.id === id); if (!s) throw new Error('订阅不存在')
  const n = String(name || '').trim(); if (!n) throw new Error('名字不能为空')
  if (state.subscriptions.some(x => x.id !== id && x.name === n)) throw new Error('已有同名订阅')
  if (RESERVED_GROUP_NAMES.has(n)) throw new Error('这个名字和内置分组（全球智能/香港智能/AI专用等）冲突，换一个')
  if (state.selectedGroup === s.name) state.selectedGroup = n
  if (state.selectedNode?.startsWith(`[${s.name}] `)) state.selectedNode = `[${n}] ` + state.selectedNode.slice(s.name.length + 3) // 节点名前缀跟着改，不然重启恢复不到选的节点
  s.name = n; saveState(state); await reloadCoreIfRunning(); return null
})
ipcMain.handle('get-sub-url', (_e, id) => state.subscriptions.find(x => x.id === id)?.url || '')
ipcMain.handle('get-sub-profile', (_e, id) => state.subscriptions.find(x => x.id === id)?.raw || '')
ipcMain.handle('save-sub-profile', async (_e, { id, text }) => {
  const s = state.subscriptions.find(x => x.id === id); if (!s) throw new Error('订阅不存在')
  const doc = YAML.parse(text); if (!doc || !Array.isArray(doc.proxies) || !doc.proxies.length) throw new Error('配置文件里没有 proxies 节点，没保存')
  s.raw = text; s.count = doc.proxies.length; s.types = countProxyTypes(doc.proxies); saveState(state); await reloadCoreIfRunning()
  return '订阅配置文件已保存并热更新'
})
ipcMain.handle('get-kernel-config', () => {
  // 只给基础设施项（端口/模式/DNS/TUN 等）：节点/分组/规则由订阅生成，含服务器/UUID/密码，
  // 绝不把完整生成配置送到界面显示；保存时同样剔除这些键（见 save-kernel-config）
  const head = '# 内核基础设施配置：节点/分组/规则由订阅生成，不在此显示、不可在此修改\n'
  // 完整基础设施项（端口/模式/TUN/sniffer/DNS/Geo 等），没订阅也照样全显，不再只剩两行
  const infra = infraConfig()
  try { const m = state.globalMerge && YAML.parse(state.globalMerge); if (m && typeof m === 'object') { const { proxies, 'proxy-groups': _g, rules, secret, ...rest } = m; Object.assign(infra, rest) } } catch {}
  if (state.kernelConfigOverride && typeof state.kernelConfigOverride === 'object') Object.assign(infra, state.kernelConfigOverride)
  return head + YAML.stringify(infra)
})
ipcMain.handle('save-kernel-config', async (_e, text) => {
  const doc = YAML.parse(text); if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('YAML 格式不对，没保存')
  const { proxies, 'proxy-groups': _g, rules, 'proxy-providers': _pp, 'rule-providers': _rp, secret, ...override } = doc // 节点/分组/规则由订阅生成，不覆写、不存凭据
  if (override['mixed-port'] !== undefined) override['mixed-port'] = validatePort(override['mixed-port']) // 配置文件里改端口也不能用 7897 等常用端口
  state.kernelConfigOverride = override
  const prevPort = state.port, prevTun = !!state.tun
  if (Number(override['mixed-port'])) state.port = Number(override['mixed-port'])
  if (typeof override.tun?.enable === 'boolean') state.tun = override.tun.enable
  if (['rule','global','direct'].includes(override.mode)) state.mode = override.mode
  if (typeof override['allow-lan'] === 'boolean') state.allowLan = override['allow-lan']
  if (typeof override.ipv6 === 'boolean') state.ipv6 = override.ipv6
  saveState(state)
  if (core && (state.port !== prevPort || state.tun !== prevTun)) { await reloadCoreIfRunning(); if (desiredRunning) { await setSystemProxy(true); weSetProxy = true; setTerminalEnv(true); startWatchdog() } pushLog('内核配置文件已保存，端口/TUN 变化已重启内核生效') }
  else if (core) { await writeConfig(); await api('PUT', '/configs?force=true', { path: path.join(dataDir(), 'mihomo', 'config.yaml') }); pushLog('内核配置文件已保存并热更新') }
  else if ((desiredRunning || state.tun) && state.subscriptions.length) ensureCore().catch(e => pushLog('level=error 内核启动失败：' + e.message))
  return '内核配置文件已保存并热更新（节点/分组/规则仍由订阅生成）'
})
ipcMain.handle('version', async () => { if (core) { try { return await api('GET', '/version') } catch {} } return { version: state.subscriptions.length ? '内核启动中（打包 v1.19.35）' : '未导入订阅（打包 v1.19.35）' } })

setInterval(()=>{const m=process.memoryUsage(); if(m.rss>600*1024*1024) pushLog('level=warning 内存占用 '+(m.rss/1048576).toFixed(0)+'MB，请检查泄漏')},60000).unref?.()
process.on('uncaughtException', e => { try { pushLog('level=error 未捕获异常（已记录不弹框）：' + (e.stack || e.message)) } catch {} })
process.on('unhandledRejection', e => { try { pushLog('level=error 未处理拒绝（已记录不弹框）：' + ((e && e.stack) || e)) } catch {} })
// 界面热更新：优先加载桌面源码目录的 renderer-dist（~/Desktop/VueClashMimo/renderer-dist，旧 proxy-app 兜底），
// 改完界面只需把新构建的 renderer-dist 同步到桌面源码目录，App 监听到变化自动刷新，不用重新打包。
// 外部文件比打包内旧时不用（避免拿旧界面盖新包）；主进程 main.js 改动仍需重新打包/重启，界面改动不用。
const extDist = process.env.CLASHDATA_RENDERER || [path.join(os.homedir(), 'Desktop', 'VueClashMimo', 'renderer-dist', 'index.html'), path.join(os.homedir(), 'Desktop', 'proxy-app', 'renderer-dist', 'index.html')].find(f => fs.existsSync(f)) || path.join(os.homedir(), 'Desktop', 'VueClashMimo', 'renderer-dist', 'index.html')
const distFile = path.join(__dirname, 'renderer-dist', 'index.html')
const mtime = f => { try { return fs.statSync(f).mtimeMs } catch { return 0 } }
function createWindow() {
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); if (win._savedBounds) { win.setBounds(win._savedBounds); win._savedBounds=null } win.setOpacity(1); win.show(); win.focus(); return win }
  const extPreload = [path.join(os.homedir(), 'Desktop', 'VueClashMimo', 'preload.js'), path.join(os.homedir(), 'Desktop', 'proxy-app', 'preload.js')].find(f => fs.existsSync(f)) || ''
  const preloadFile = fs.existsSync(extPreload) ? extPreload : path.join(__dirname, 'preload.js') // 桌面源码 preload 优先：运行中替换 .app 时 asar 内 preload 可能读不到，界面会报 invoke undefined、订阅像丢了一样
  const w = new BrowserWindow({ width: 1120, height: 740, minWidth: 960, minHeight: 640, title: 'VueClashMimo', webPreferences: { preload: preloadFile, contextIsolation: true } })
  win = w
  w.webContents.on('preload-error', (_e, p, err) => pushLog(`level=error preload 加载失败 ${p}：${err?.message || err}（界面接口未加载，订阅数据未丢）`))
  let apiRetry = 0
  w.webContents.on('did-finish-load', async () => { try { const ok = await w.webContents.executeJavaScript("typeof window.api?.invoke === 'function'"); if (!ok && apiRetry++ < 1 && !w.isDestroyed()) { pushLog('level=error 界面接口 window.api 未加载，自动重载一次恢复'); w.reload() } } catch {} })
  // 点 X：不销毁窗口（旧版直接 closed，界面瞬间消失像闪退、重开还要重建）。
  // macOS 上拦截 close，窗口缩小+淡出收下去再 hide，内核常驻；点 Dock 由 activate 恢复原尺寸/不透明度。
  // Cmd+Q 走 before-quit（quitting=true）不拦截，照常退出清理。
  w.on('close', e => {
    if (process.platform !== 'darwin' || quitting) return
    e.preventDefault()
    if (w._hiding) return
    w._hiding = true
    if (w.isFullScreen()) w.setFullScreen(false)
    const b = w.getBounds(); w._savedBounds = b
    const t0 = Date.now(), dur = 220
    const step = () => {
      if (w.isDestroyed()) return
      const k = Math.min(1, (Date.now() - t0) / dur), ease = 1 - Math.pow(1 - k, 3)
      const nw = Math.max(80, Math.round(b.width * (1 - 0.85 * ease))), nh = Math.max(50, Math.round(b.height * (1 - 0.85 * ease)))
      try { w.setBounds({ x: Math.round(b.x + (b.width - nw) / 2), y: Math.round(b.y + (b.height - nh)), width: nw, height: nh }); w.setOpacity(1 - ease) } catch {}
      if (k < 1) setTimeout(step, 16)
      else { w.hide(); w._hiding = false }
    }
    step()
  })
  w.on('closed', () => { if (win === w) win = null })
  const curDist = fs.existsSync(extDist) ? extDist : distFile // 桌面 renderer-dist 存在就优先，绝不 mtime 比包内（打包后包内更新会判桌面旧、热更新失效）
  if (fs.existsSync(curDist)) { w.loadFile(curDist); if (curDist === extDist) pushLog('界面热更新：已加载桌面源码 renderer-dist（改界面同步后自动刷新，不用打包）') }
  else w.loadURL('http://localhost:5173')
  return w
}
app.whenReady().then(() => {
  state = { ...state, ...loadState() }; migrateState(); saveState(state)
  startTrafficAccounting() // 每小时流量日志 + 凌晨昨日汇总（错过开机补算）
  createWindow()
  const hotHash = () => { try { return require('crypto').createHash('sha1').update(fs.readFileSync(extDist)).digest('hex') } catch { return '' } }
  let hotSig = hotHash(), hotTimer = null
  const checkHot = () => { // 同步工具常是整文件替换，fs.watch 易丢事件，2 秒轮询 mtime+size 兜底
    const sig = hotHash()
    if (sig === hotSig || !fs.existsSync(extDist)) return
    hotSig = sig; clearTimeout(hotTimer)
    hotTimer = setTimeout(() => { if (win && !win.isDestroyed()) { pushLog('界面热更新：检测到新 renderer-dist，自动刷新界面'); win.loadFile(extDist) } }, 600) // 等 assets 同步完再刷，避免刷到一半白屏
  }
  try { fs.watch(path.dirname(extDist), checkHot) } catch {}
  setInterval(checkHot, 2000).unref?.()
  // 照 Clash：软件一打开内核就自动运行，不等开系统代理；订阅组/节点靠 staticProxies 立即显示
  if (recoveredFrom.length) pushLog(`订阅已从旧数据目录迁移合并到 VueClashMimo：${recoveredFrom.join('、')}，共 ${state.subscriptions.length} 条，现目录 ${dataDir()}（旧目录保留未删）`)
  if (state.subscriptions.length) getSystemProxyState().then(states => {
    const ours = states.some(st => ['web','secure','socks'].some(k => isOurs(st[k])))
    if (ours || state.tun) { desiredRunning = ours; if (ours) { weSetProxy = true; startWatchdog() } return ensureCore().then(m => pushLog(m + '（系统代理/TUN 已开，启动恢复内核）')) }
    pushLog('V1 闲置：系统代理未开、TUN 未开，不启动内核，不占用另一版；点开系统代理时才起内核')
  }).catch(e => pushLog('level=error 启动检查系统代理失败：' + e.message))
  else pushLog(`level=error 打开软件未找到订阅：已扫描 ${USERDATA_NAMES.join('/')} 旧数据目录均无订阅，系统代理/TUN 已禁止打开，先到「订阅」页导入`)
})
let quitStarted = false
app.on('before-quit', e => {
  if (quitStarted) return
  quitStarted = true; quitting = true; e.preventDefault(); try { finalizeTrafficStats(); saveTrafficStats(true) } catch {}
  stopWatchdog(); stopPolling()
  // 清理最多等 4 秒，超时也退出，绝不卡死/弹 JS 错误框
  Promise.race([stopAll(), new Promise(r => setTimeout(r, 4000))]).catch(() => {}).finally(() => app.exit(0))
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
// macOS 点窗口 X 只关窗口、App 还在 Dock 里（内核常驻）；点 Dock 图标必须重建/唤回窗口，
// 否则图标还在却打不开、只能先退出再开。activate 在点 Dock / 切回 App 时触发。
app.on('activate', () => { if (!quitting) createWindow() })

// 单元测试出口：只在 CLASHDATA_TEST=1 时暴露内部函数，正常运行不导出
if (process.env.CLASHDATA_TEST) module.exports = { get state() { return state }, setState(patch) { state = { ...state, ...patch }; migrateState() },
  migrateState, validatePort, normalizeProxyType, countProxyTypes, isUSNode, sanitizeSub, parseSubscription,
  subscriptionRules, buildRuleEntries, buildRules, buildConfig, infraConfig, staticProxies, parseProxyOut, isOurs,
  isDomesticHost, isInternalDomain, phyLabel, parseWifi, parseEthernet, parseTraffic, collectObjects,
  majority, normCountry, delayAll, delayOne, occupiedCorePorts, coreApiErrorText, pushLog, get logQueue() { return logQueue }, logs, dataDir, downloadSub, fetchText,
  AVOID_PORTS, RESERVED_GROUP_NAMES, SUPPORTED_PROXY_TYPES,
  recordTrafficSample, finalizeTrafficStats, trafficSnapshot, fmtTrafficBytes, trafficLogFile, migrateDataDir, DATA_DIR_NAME, monitorTunDirectApps,
  _resetTrafficStatsForTest() { trafficStats = null; trafficStatsDirty = false; trafficStatsSavedAt = 0; try { fs.rmSync(trafficStatsFile(), { force: true }) } catch {} try { fs.rmSync(trafficLogFile(), { force: true }) } catch {} } }
