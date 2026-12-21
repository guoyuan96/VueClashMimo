// ClashData 单元测试：mock Electron 后加载 main.js，逐功能测纯逻辑 + IPC handler。
// 跑法：npm test（node --test tests/）
const { test, before, after } = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), Module = require('node:module')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clashdata-test-'))
const handlers = {}
const dialogState = { response: 1 }
const clipboardState = { text: '' }
const electronMock = {
  app: { _ud: path.join(tmp, 'proxy-app'), getPath(n) { return n === 'appData' ? tmp : this._ud }, setPath(n, v) { if (n === 'userData') this._ud = v }, whenReady: () => new Promise(() => {}), on() {}, setLoginItemSettings() {}, exit() {} },
  BrowserWindow: class { constructor() { this.webContents = { on() {}, send() {}, isDestroyed: () => false } } on() {} loadFile() {} loadURL() {} isDestroyed() { return false } },
  ipcMain: { handle: (ch, fn) => { handlers[ch] = fn } },
  shell: { openPath: async () => '' },
  dialog: { showMessageBox: async () => ({ response: dialogState.response }) },
  clipboard: { writeText: t => { clipboardState.text = t } },
}
const origLoad = Module._load
Module._load = function (req, ...a) { if (req === 'electron') return electronMock; return origLoad.call(this, req, ...a) }
process.env.CLASHDATA_TEST = '1'
const M = require('../main.js')
Module._load = origLoad
const ipc = (ch, arg) => handlers[ch](null, arg)

const SUB_YAML = `proxies:
  - {name: 美国硅谷8, type: vless, server: us.example.com, port: 443, uuid: 12345678-aaaa-bbbb-cccc-123456789abc, tls: true}
  - {name: 香港04, type: tuic, server: hk.example.com, port: 443, uuid: u2, password: secretpw}
  - {name: 日本CM, type: shadowsocks, server: jp.example.com, port: 8388, cipher: aes-128-gcm, password: pw2, udp: false}
  - {name: 怪协议, type: unknownproto, server: x.example.com, port: 1}
rules:
  - DOMAIN-SUFFIX,example.org,DIRECT
  - DOMAIN-SUFFIX,blocked.example,我的分组
  - GEOIP,CN,DIRECT,no-resolve
  - MATCH,我的分组
`
function reset(patch = {}) {
  M.setState({ port: 44617, mode: 'rule', ruleDefaultApplied: true, customRules: [], disabledRules: [], forcedProxyApps: [],
    selectedGroup: null, selectedNode: '全球智能', tun: false, allowLan: false, logLevel: 'warning', dnsOverride: '', ipv6: false,
    globalMerge: '', kernelConfigOverride: null,
    subscriptions: [{ id: 's1', name: '订阅1', url: 'https://sub.example.com/x', raw: SUB_YAML, count: 4, updated: 't1' }],
    currentSubId: 's1', ...patch })
}

// ---------- 端口 / 协议 / 地区判定 ----------
test('validatePort: 正常端口通过', () => assert.strictEqual(M.validatePort(44617), 44617))
test('validatePort: 7897/3306 等常用端口拒绝', () => { for (const p of [7897, 3306, 6379, 19090, 1053]) assert.throws(() => M.validatePort(p), /常用端口/) })
test('validatePort: 越界/非数字拒绝', () => { for (const p of [80, 65536, 'abc', 0, -1, 44617.5]) assert.throws(() => M.validatePort(p)) })
test('normalizeProxyType: shadowsocks→ss、大小写、空', () => {
  assert.strictEqual(M.normalizeProxyType('Shadowsocks'), 'ss'); assert.strictEqual(M.normalizeProxyType('VLESS'), 'vless'); assert.strictEqual(M.normalizeProxyType(''), '') })
test('countProxyTypes: 统计含无type', () => assert.deepStrictEqual(M.countProxyTypes([{ type: 'vless' }, { type: 'shadowsocks' }, {}, null]), { vless: 1, ss: 1, '无type': 2 }))
test('isUSNode: 美国城市/英文认、香港不认、前缀剥掉', () => {
  assert.ok(M.isUSNode('[订阅1] 美国硅谷8')); assert.ok(M.isUSNode('Los Angeles 01')); assert.ok(!M.isUSNode('香港04')); assert.ok(!M.isUSNode('日本东京')) })
test('sanitizeSub: 不泄 raw/url', () => { const s = M.sanitizeSub({ name: 'a', raw: 'SECRET', url: 'https://x' }); assert.strictEqual(s.raw, undefined); assert.strictEqual(s.url, undefined) })

// ---------- 状态迁移 ----------
test('migrate: 常用端口自动换 44617', () => { reset({ port: 7897 }); assert.strictEqual(M.state.port, 44617) })
test('migrate: 非法 mode/logLevel 回默认', () => { reset({ mode: 'weird', logLevel: 'loud' }); assert.strictEqual(M.state.mode, 'rule'); assert.strictEqual(M.state.logLevel, 'warning') })
test('migrate: 旧单订阅迁移不丢', () => { reset({ subscriptions: [], currentSubId: null, subscription: { name: '旧订阅', url: 'https://old', raw: SUB_YAML } })
  assert.strictEqual(M.state.subscriptions.length, 1); assert.strictEqual(M.state.subscriptions[0].name, '旧订阅'); assert.strictEqual(M.state.subscription, undefined) })
test('migrate: 订阅名与智能组冲突自动改名、重名去重', () => { reset({ subscriptions: [
  { id: 'a', name: '全球智能', raw: SUB_YAML }, { id: 'b', name: '同名', raw: SUB_YAML }, { id: 'c', name: '同名', raw: SUB_YAML }], currentSubId: 'a' })
  const names = M.state.subscriptions.map(s => s.name); assert.strictEqual(new Set(names).size, 3); assert.ok(!names.includes('全球智能')) })
test('migrate: 补协议构成 types', () => { reset(); assert.strictEqual(M.state.subscriptions[0].types.vless, 1) })

// ---------- 订阅解析缓存 ----------
test('parseSubscription: 缓存命中同对象、原文变了重解析、坏 YAML 回 null', () => {
  reset(); const s = M.state.subscriptions[0]
  assert.strictEqual(M.parseSubscription(s), M.parseSubscription(s))
  s.raw = 'proxies: [{name: 新节点, type: trojan, server: a, port: 443, password: p}]'; s.updated = 't2'
  assert.strictEqual(M.parseSubscription(s).proxies[0].name, '新节点')
  assert.strictEqual(M.parseSubscription({ id: 'x', raw: '::bad: [yaml' }), null)
  assert.strictEqual(M.parseSubscription(null), null) })

// ---------- 规则 ----------
test('subscriptionRules: 分组目标映射 PROXY、DIRECT 保留、MATCH 跳过、no-resolve 保留', () => {
  reset(); const r = M.subscriptionRules()
  assert.ok(r.includes('DOMAIN-SUFFIX,example.org,DIRECT'))
  assert.ok(r.includes('DOMAIN-SUFFIX,blocked.example,PROXY'))
  assert.ok(r.includes('GEOIP,CN,DIRECT,no-resolve'))
  assert.ok(!r.some(x => x.startsWith('MATCH'))) })
test('buildRuleEntries: localhost 置顶、MATCH 兜底、国内直连在强制代理前', () => {
  reset(); const rules = M.buildRules()
  assert.strictEqual(rules[0], 'DOMAIN,localhost,DIRECT')
  assert.strictEqual(rules[rules.length - 1], 'MATCH,PROXY')
  assert.ok(rules.indexOf('DOMAIN-SUFFIX,baidu.com,DIRECT') < rules.indexOf('DOMAIN-SUFFIX,youtube.com,PROXY'))
  assert.ok(rules.includes('DOMAIN-SUFFIX,ip-api.com,PROXY')) })
test('buildRuleEntries: 手动规则裸域名补全、disabled 过滤、缓存命中', () => {
  reset({ customRules: ['mysite.example'], disabledRules: ['DOMAIN-SUFFIX,baidu.com,DIRECT'] })
  const a = M.buildRuleEntries(); assert.ok(a.some(x => x.rule === 'DOMAIN-SUFFIX,mysite.example,PROXY'))
  assert.ok(!a.some(x => x.rule === 'DOMAIN-SUFFIX,baidu.com,DIRECT'))
  assert.strictEqual(M.buildRuleEntries(), a) })
test('isDomesticHost/isInternalDomain: 子域认、仿冒后缀不认', () => {
  assert.ok(M.isDomesticHost('www.baidu.com')); assert.ok(M.isDomesticHost('x.cn')); assert.ok(!M.isDomesticHost('baidu.com.evil.com')); assert.ok(!M.isDomesticHost('notbaidu.com'))
  assert.ok(M.isInternalDomain('api.ipify.org')); assert.ok(!M.isInternalDomain('ipify.org.evil.com')) })

// ---------- 内核配置生成 ----------
test('buildConfig: 分组结构 GLOBAL>PROXY>智能组+订阅组', () => {
  reset(); const cfg = M.buildConfig(); const names = cfg['proxy-groups'].map(g => g.name)
  assert.deepStrictEqual(names.slice(0, 2), ['GLOBAL', 'PROXY'])
  for (const g of ['全球智能', '香港智能', 'AI专用', '订阅1']) assert.ok(names.includes(g), g)
  assert.strictEqual(cfg['proxy-groups'][0].proxies[0], 'PROXY') })
test('buildConfig: 全球智能粘性 select 装美国+香港、香港智能只选香港', () => {
  reset(); const cfg = M.buildConfig()
  const smart = cfg['proxy-groups'].find(g => g.name === '全球智能')
  assert.strictEqual(smart.type, 'select') // 不是 url-test：内核不许每 5 分钟按 50ms 差自动换 IP，界面迟滞判定（美国≤300 不动、>300 换、香港兜底）
  assert.deepStrictEqual(smart.proxies, ['[订阅1] 美国硅谷8', '[订阅1] 香港04'])
  const hk = cfg['proxy-groups'].find(g => g.name === '香港智能'); assert.deepStrictEqual(hk.proxies, ['[订阅1] 香港04']) })
test('buildConfig: 不支持协议跳过、shadowsocks 改 ss、udp 默认开/明确关尊重、xudp', () => {
  reset(); const cfg = M.buildConfig()
  assert.ok(!cfg.proxies.some(p => p.name.includes('怪协议')))
  const jp = cfg.proxies.find(p => p.name.includes('日本')); assert.strictEqual(jp.type, 'ss'); assert.strictEqual(jp.udp, false)
  const us = cfg.proxies.find(p => p.name.includes('美国')); assert.strictEqual(us.udp, true); assert.strictEqual(us.xudp, true) })
test('buildConfig: 同名节点加后缀不丢、坏订阅跳过其余照常', () => {
  reset({ subscriptions: [
    { id: 'bad', name: '坏订阅', raw: '::bad: [', updated: 'x' },
    { id: 's2', name: '订阅2', raw: 'proxies:\n  - {name: 同名, type: trojan, server: a, port: 443, password: p}\n  - {name: 同名, type: trojan, server: b, port: 443, password: p}\n', updated: 'y' }],
    currentSubId: 's2' })
  const cfg = M.buildConfig(); assert.strictEqual(cfg.proxies.length, 2); assert.notStrictEqual(cfg.proxies[0].name, cfg.proxies[1].name) })
test('buildConfig: 全无节点抛错、ip-check 监听器强制 PROXY', () => {
  reset({ subscriptions: [{ id: 'e', name: '空', raw: 'proxies: []', updated: 'z' }], currentSubId: 'e' })
  assert.throws(() => M.buildConfig(), /没有节点|都不支持/)
  reset(); const l = M.buildConfig().listeners.find(x => x.name === 'ip-check')
  assert.strictEqual(l.proxy, 'PROXY'); assert.strictEqual(l.listen, '127.0.0.1') })
test('infraConfig: DNS 国内 DoH、fake-ip、TUN 参数、端口', () => {
  reset(); const c = M.infraConfig()
  assert.strictEqual(c['mixed-port'], 44617); assert.strictEqual(c.dns['enhanced-mode'], 'fake-ip')
  assert.ok(c.dns.nameserver.every(x => x.includes('223.5.5.5') || x.includes('223.6.6.6') || x.includes('1.12.12.12') || x.includes('120.53.53.53')))
  assert.strictEqual(c.tun.enable, false); assert.deepStrictEqual(c.tun['dns-hijack'], ['any:53']) })
test('staticProxies: 内核没起也拼分组、智能组不编造 now', () => {
  reset(); const p = M.staticProxies().proxies
  assert.strictEqual(p.PROXY.now, '订阅1'); assert.ok(p['订阅1'].all.includes('[订阅1] 美国硅谷8'))
  assert.strictEqual(p['全球智能'].type, 'Selector'); assert.strictEqual(p['全球智能'].now, '[订阅1] 美国硅谷8') // select 默认第一项美国
  assert.ok(!p['[订阅1] 怪协议']) })

// ---------- 系统代理/网络信息解析 ----------
test('parseProxyOut/isOurs', () => {
  const x = M.parseProxyOut('Enabled: Yes\nServer: 127.0.0.1\nPort: 44617\n')
  assert.deepStrictEqual(x, { enabled: true, host: '127.0.0.1', port: 44617 }); reset(); assert.ok(M.isOurs(x))
  assert.ok(!M.isOurs({ enabled: true, host: '127.0.0.1', port: 7897 })) })
test('phyLabel: Wi-Fi 代际', () => { assert.ok(M.phyLabel('802.11be').includes('Wi-Fi 7')); assert.ok(M.phyLabel('802.11ax').includes('Wi-Fi 6')); assert.strictEqual(M.phyLabel(''), '') })
test('parseWifi: 信道/频段/信号/速率', () => {
  const w = M.parseWifi({ a: [{ _name: 'en1', spairport_current_network_information: { _name: '1704', spairport_network_channel: '40 (5GHz, 160MHz)', spairport_signal_noise: '-35 dBm / -84 dBm', spairport_network_rate: 2401, spairport_network_phymode: '802.11be' } }] })
  assert.strictEqual(w.ssid, '1704'); assert.strictEqual(w.band, '5GHz'); assert.strictEqual(w.width, '160MHz'); assert.strictEqual(w.signal, -35); assert.strictEqual(w.rate, 2401); assert.ok(w.support7)
  assert.strictEqual(M.parseWifi({}).ok, false) })
test('parseEthernet: 去重+2.5G 排前', () => {
  const list = M.parseEthernet({ a: [
    { spethernet_BSD_Device_Name: 'en0', _name: 'Ethernet', spethernet_MediaSubtype: '1000baseT' },
    { spethernet_BSD_Device_Name: 'en0', _name: 'dup' },
    { spethernet_BSD_Device_Name: 'en5', _name: 'USB 2.5G Ethernet', spethernet_MediaSubtype: '2500Base-T' }] }, {})
  assert.strictEqual(list.length, 2); assert.strictEqual(list[0].dev, 'en5') })
test('parseTraffic: 差分速率、计数器回绕不负', async () => {
  const line = (d, u) => `en1 1500 <Link#1> aa:bb 100 0 ${d} 100 0 ${u} 0`
  M.parseTraffic(line(1000000, 500000)); await new Promise(r => setTimeout(r, 1100))
  const t = M.parseTraffic(line(3000000, 1000000)); assert.ok(t.en1.downRate > 1000000)
  const t2 = M.parseTraffic(line(10, 10)); assert.strictEqual(t2.en1.downRate, 0) })
test('majority/normCountry: 多数票、平票取长值、国家码展开', () => {
  assert.strictEqual(M.majority(['US', 'US', 'SG']), 'US'); assert.strictEqual(M.majority(['AS1', 'AS1 LONG NAME']), 'AS1 LONG NAME')
  assert.strictEqual(M.normCountry('us'), 'United States'); assert.strictEqual(M.normCountry('Atlantis'), 'Atlantis') })

// ---------- 网络下载（本地服务器） ----------
let server, base
before(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/sub') { res.writeHead(200, { 'subscription-userinfo': 'upload=100; download=200; total=1000; expire=1893456000' })
      const buf = Buffer.from(SUB_YAML + '# 🇬🇧英国节点\n'); res.write(buf.subarray(0, buf.length - 5)); setTimeout(() => res.end(buf.subarray(buf.length - 5)), 10) }
    else if (req.url === '/redir') { res.writeHead(302, { location: '/sub' }); res.end() }
    else if (req.url === '/b64') { res.end(Buffer.from('vmess://x'.repeat(50)).toString('base64')) }
    else if (req.url === '/links') { res.end('vless://uuid@host:443#node\ntrojan://pw@host:443#n2') }
    else { res.writeHead(404); res.end('no') }
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`
})
after(() => { server.closeAllConnections?.(); server.close() })
test('fetchText: 分片切开 emoji 不乱码、userinfo、重定向、404 报错', async () => {
  const { text, userinfo } = await M.fetchText(base + '/sub')
  assert.ok(text.includes('🇬🇧英国节点')); assert.ok(!text.includes('�')); assert.ok(userinfo.includes('total=1000'))
  assert.ok((await M.fetchText(base + '/redir')).text.includes('美国硅谷'))
  await assert.rejects(() => M.fetchText(base + '/nope'), /HTTP 404/) })
test('downloadSub: 正常解析用量/到期、base64 与链接列表明确拒绝', async () => {
  const d = await M.downloadSub(base + '/sub')
  assert.strictEqual(d.count, 4); assert.strictEqual(d.used, 300); assert.strictEqual(d.total, 1000); assert.ok(d.expire)
  await assert.rejects(() => M.downloadSub(base + '/b64'), /base64/)
  await assert.rejects(() => M.downloadSub(base + '/links'), /节点链接列表/) })

// ---------- 延迟并发上限 ----------
test('delayAll: 120 节点并发不超过 48、结果齐全', async () => {
  let cur = 0, max = 0
  const ctrl = http.createServer((req, res) => { cur++; max = Math.max(max, cur)
    setTimeout(() => { cur--; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ delay: 66 })) }, 30) })
  await new Promise(r => ctrl.listen(19090, '127.0.0.1', r))
  try { const out = await M.delayAll(Array.from({ length: 120 }, (_, i) => 'n' + i))
    assert.strictEqual(Object.keys(out.delays).length, 120); assert.strictEqual(out.failed.length, 0); assert.ok(max <= 48, 'max=' + max); assert.ok(max > 1) }
  finally { ctrl.closeAllConnections?.(); ctrl.close() } })

// ---------- 日志 ----------
test('pushLog: 等级解析、内存封顶 500、落盘', async () => {
  for (let i = 0; i < 520; i++) M.pushLog('level=warning 测试日志 ' + i)
  assert.strictEqual(M.logs.length, 500); assert.strictEqual(M.logs[M.logs.length - 1].level, 'warning')
  await M.logQueue
  const f = path.join(M.dataDir(), 'logs', 'core.log'); assert.ok(fs.readFileSync(f, 'utf8').includes('测试日志 519')) })

// ---------- IPC handler ----------
test('IPC settings: 常用端口/越界端口拒绝（AVOID_PORTS 未定义回归）', async () => {
  reset(); await assert.rejects(() => ipc('settings', { port: 7897 }), /常用端口/)
  await assert.rejects(() => ipc('settings', { port: 99999 })); assert.strictEqual(M.state.port, 44617) })
test('IPC settings: DNS 格式校验', async () => {
  reset(); await assert.rejects(() => ipc('settings', { dnsOverride: 'not a dns!!' }), /DNS/)
  await ipc('settings', { dnsOverride: 'https://223.5.5.5/dns-query' }); assert.ok(M.state.dnsOverride.includes('223')) })
test('IPC mode: 非法模式拒绝', async () => { reset(); await assert.rejects(() => ipc('mode', 'turbo'), /模式不对/) })
test('IPC add/delete/restore-rule + rules-info 小写目标 payload', async () => {
  reset({ customRules: ['DOMAIN-SUFFIX,lower.example,proxy'] })
  const info = await ipc('rules-info'); const low = info.rules.find(r => r.rule.includes('lower'))
  assert.strictEqual(low.target, 'PROXY'); assert.strictEqual(low.payload, 'lower.example')
  await assert.rejects(() => ipc('add-rule', '乱写'), /格式不对/)
  await ipc('add-rule', 'DOMAIN-SUFFIX,new.example,DIRECT'); assert.ok(M.state.customRules.some(x => x.includes('new.example')))
  await ipc('delete-rule', 'DOMAIN-SUFFIX,baidu.com,DIRECT'); assert.ok(M.state.disabledRules.includes('DOMAIN-SUFFIX,baidu.com,DIRECT'))
  await ipc('restore-rules'); assert.strictEqual(M.state.disabledRules.length, 0) })
test('IPC reorder-subs: 未知 id 不乱序崩溃', async () => {
  reset({ subscriptions: [{ id: 'a', name: 'A', raw: SUB_YAML }, { id: 'b', name: 'B', raw: SUB_YAML }], currentSubId: 'a' })
  await ipc('reorder-subs', ['b', '不存在']); assert.strictEqual(M.state.subscriptions[0].id, 'b')
  await ipc('reorder-subs', null); assert.strictEqual(M.state.subscriptions.length, 2) })
test('IPC rename-sub: 保留名拒绝、selectedNode 前缀跟随', async () => {
  reset({ selectedGroup: '订阅1', selectedNode: '[订阅1] 美国硅谷8' })
  await assert.rejects(() => ipc('rename-sub', { id: 's1', name: '全球智能' }), /冲突/)
  // rename 会 reloadCoreIfRunning（无 core 时 ensureCore 真启动内核）——这里只验校验路径，成功路径在真机验
  assert.strictEqual(M.state.subscriptions[0].name, '订阅1') })
test('IPC import-sub: 非 http 链接拒绝', async () => { reset(); await assert.rejects(() => ipc('import-sub', { url: 'ftp://x' }), /http/) })
test('IPC toggle/tun: 无订阅禁止打开', async () => {
  reset({ subscriptions: [], currentSubId: null })
  await assert.rejects(() => ipc('toggle', true), /没有订阅/); await assert.rejects(() => ipc('tun', true), /没有订阅/) })
test('IPC state: 订阅脱敏、paths 齐全', async () => {
  reset(); const s = await ipc('state')
  assert.strictEqual(s.subscriptions[0].raw, undefined); assert.strictEqual(s.subscriptions[0].url, undefined); assert.ok(s.paths.configFile.endsWith('config.yaml')) })
test('IPC proxies: 内核没起回静态分组', async () => { reset(); const p = await ipc('proxies'); assert.ok(p.proxies.PROXY) })
test('IPC select-node: 不存在的节点报错', async () => { reset(); await assert.rejects(() => ipc('select-node', '不存在的节点'), /找不到/) })
test('IPC node-detail: 凭据不回原文、协议/加密真实', async () => {
  reset(); const d = await ipc('node-detail', '[订阅1] 香港04')
  assert.strictEqual(d.type, 'TUIC'); assert.ok(!JSON.stringify(d).includes('secretpw'))
  const us = await ipc('node-detail', '[订阅1] 美国硅谷8'); assert.ok(us.uuidMasked.includes('…')); assert.ok(!us.uuidMasked.includes('aaaa')) })
test('IPC get/save-kernel-config: 不泄节点凭据、7897 拒绝、剔除 proxies/secret', async () => {
  reset(); const txt = await ipc('get-kernel-config')
  assert.ok(!txt.includes('secretpw')); assert.ok(!txt.includes('12345678-aaaa')); assert.ok(txt.includes('mixed-port'))
  await assert.rejects(() => ipc('save-kernel-config', 'mixed-port: 7897\n'), /常用端口/)
  reset({ subscriptions: [], currentSubId: null }) // 无订阅时保存不触发 ensureCore 真启动内核
  await ipc('save-kernel-config', 'mixed-port: 44617\nmode: rule\nsecret: abc\nproxies: [{name: x}]\n')
  assert.strictEqual(M.state.kernelConfigOverride.secret, undefined); assert.strictEqual(M.state.kernelConfigOverride.proxies, undefined) })
test('IPC save-sub-profile: 无 proxies 拒绝', async () => { reset(); await assert.rejects(() => ipc('save-sub-profile', { id: 's1', text: 'foo: bar' }), /没有 proxies/) })
test('IPC logs/clear-logs/copy-text', async () => {
  reset(); M.pushLog('level=error 单元测试错误行'); await M.logQueue
  const r = await ipc('logs'); assert.ok(r.logs.some(l => l.line.includes('单元测试错误行'))); assert.ok(r.counts.error >= 1)
  await ipc('copy-text', 'hello'); assert.strictEqual(clipboardState.text, 'hello')
  await ipc('clear-logs'); const r2 = await ipc('logs'); assert.strictEqual(r2.logs.length, 0) })
test('IPC get-sub-url/profile', async () => {
  reset(); assert.strictEqual(await ipc('get-sub-url', 's1'), 'https://sub.example.com/x')
  assert.ok((await ipc('get-sub-profile', 's1')).includes('美国硅谷')); assert.strictEqual(await ipc('get-sub-url', 'nope'), '') })

// ---------- 渲染层纯逻辑（从 App.vue 抽取真实代码 eval） ----------
test('渲染层: displayNode/delayClass/flagOf/nodeLabel/makeMatcher/fmt/pct', () => {
  const vue = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.vue'), 'utf8')
  const grab = re => { const m = vue.match(re); assert.ok(m, String(re)); return m[0] }
  const code = [
    grab(/const REGION_TABLE = .*/), grab(/const EXTRA_REGIONS=.*/), grab(/const ALL_REGIONS=.*/),
    grab(/const flagOf=.*/), grab(/const cleanNodeName=.*/), grab(/const displayNode = .*/),
    grab(/const delayClass = .*/), grab(/const fmtGB = .*/), grab(/const pct = .*/),
    vue.slice(vue.indexOf('function makeMatcher'), vue.indexOf('const ruleMatcher')),
    vue.slice(vue.indexOf('function isHKNode'), vue.indexOf('// 最快 5 个')),
    vue.slice(vue.indexOf('function autoSwitchTarget'), vue.indexOf('function maybeAutoSwitch')),
    'module.exports = { displayNode, delayClass, flagOf, cleanNodeName, makeMatcher, fmtGB, pct, autoSwitchTarget }',
  ].join('\n')
  const mod = { exports: {} }; new Function('module', 'exports', code)(mod, mod.exports)
  const R = mod.exports
  assert.strictEqual(R.displayNode('[订阅1] 美国硅谷8'), '美国硅谷8')
  assert.strictEqual(R.displayNode('[订阅1] �英国01'), '英国01')
  assert.strictEqual(R.flagOf('[订阅1] 美国硅谷8'), '🇺🇸'); assert.strictEqual(R.flagOf('香港04'), '🇭🇰'); assert.strictEqual(R.flagOf('未知节点'), '🌐')
  assert.strictEqual(R.delayClass(0), 'timeout'); assert.strictEqual(R.delayClass(66), 'g1'); assert.strictEqual(R.delayClass(200), 'g3')
  assert.strictEqual(R.delayClass(300), 'b3'); assert.strictEqual(R.delayClass(301), 'slow')
  assert.ok(R.makeMatcher('abc', false, false).fn('xxABCxx')); assert.ok(R.makeMatcher('[', true, false).err)
  assert.strictEqual(R.fmtGB(9.36 * 1024 ** 3), '9.36GB'); assert.strictEqual(R.fmtGB(300 * 1024 ** 3), '300GB'); assert.strictEqual(R.fmtGB(0), '0GB'); assert.strictEqual(R.pct({ used: 50, total: 200 }), 25)
  // 粘性切换迟滞：美国 ≤300 不动（哪怕别的美国/香港快得多），>300 换 ≤300 美国，美国全挂换香港，在香港美国 ≤200 才切回
  const pool = ['[订阅1] 美国硅谷8', '[订阅1] 美国洛杉矶2', '[订阅1] 香港04']
  assert.strictEqual(R.autoSwitchTarget(pool[0], pool, { [pool[0]]: 190, [pool[1]]: 120, [pool[2]]: 60 }), '')
  assert.strictEqual(R.autoSwitchTarget(pool[0], pool, { [pool[0]]: 300, [pool[1]]: 120, [pool[2]]: 60 }), '')
  assert.strictEqual(R.autoSwitchTarget(pool[0], pool, { [pool[0]]: 350, [pool[1]]: 180, [pool[2]]: 60 }), pool[1])
  assert.strictEqual(R.autoSwitchTarget(pool[0], pool, { [pool[0]]: 0, [pool[1]]: 0, [pool[2]]: 60 }), pool[2])
  assert.strictEqual(R.autoSwitchTarget(pool[0], pool, { [pool[1]]: 180, [pool[2]]: 60 }), '') // 当前未测不乱切
  assert.strictEqual(R.autoSwitchTarget(pool[2], pool, { [pool[2]]: 60, [pool[0]]: 190 }), pool[0])
  assert.strictEqual(R.autoSwitchTarget(pool[2], pool, { [pool[2]]: 60, [pool[0]]: 250 }), '') // 200-300 迟滞区留在香港
  assert.strictEqual(R.autoSwitchTarget(pool[2], pool, { [pool[2]]: 0, [pool[0]]: 250 }), pool[0]) })

// ---------- 下载流量每小时日志 + 凌晨昨日汇总 ----------
test('流量统计: 每小时追加日志、凌晨汇总昨日、开机补算、内核归零不倒扣', () => {
  M._resetTrafficStatsForTest()
  const GB = 1024 ** 3
  // 20 日 23:00 开始收集（部分时段），23 点内下载 2GB
  M.recordTrafficSample(0, new Date(2026, 11, 20, 23, 0, 0))
  M.recordTrafficSample(2 * GB, new Date(2026, 11, 20, 23, 59, 59))
  // 21 日 00:00 跨午夜：结算 20 日 23 点小时 + 20 日全天汇总，追加写入 traffic.log
  M.recordTrafficSample(2 * GB, new Date(2026, 11, 21, 0, 0, 0))
  let log = fs.readFileSync(M.trafficLogFile(), 'utf8')
  assert.match(log, /2026-12-20 23:00–2026-12-20 23:59 下载流量 2\.00 GB/)
  assert.match(log, /2026-12-20 全天下载流量 2\.00 GB（2147483648 B，00:00–23:59）/)
  // 21 日 00 点下载 1GB，01:00 整点结算该小时；重复结算不重复写
  M.recordTrafficSample(3 * GB, new Date(2026, 11, 21, 0, 30, 0))
  M.finalizeTrafficStats(new Date(2026, 11, 21, 1, 0, 0))
  M.finalizeTrafficStats(new Date(2026, 11, 21, 1, 0, 30))
  log = fs.readFileSync(M.trafficLogFile(), 'utf8')
  assert.strictEqual((log.match(/2026-12-21 00:00–2026-12-21 00:59/g) || []).length, 1)
  assert.match(log, /2026-12-21 00:00–2026-12-21 00:59 下载流量 1\.00 GB/)
  // 内核重启 downloadTotal 归零：新累计算新流量，今日 = 1GB + 0.5GB，昨日仍 2GB
  M.recordTrafficSample(0.5 * GB, new Date(2026, 11, 21, 1, 10, 0))
  const snap = M.trafficSnapshot(new Date(2026, 11, 21, 1, 10, 0))
  assert.strictEqual(snap.todayDown, 1.5 * GB); assert.strictEqual(snap.yesterdayDown, 2 * GB); assert.strictEqual(snap.hourDown, 0.5 * GB)
  assert.strictEqual(snap.logSize, fs.statSync(M.trafficLogFile()).size) // traffic.log 大小随快照给界面（界面每小时更新显示）
  // App 凌晨没开、21 日全天没结算，22 日开机补算 21 日全天（1.5GB）并追加，不覆盖旧日志
  const before = log
  M.finalizeTrafficStats(new Date(2026, 11, 22, 3, 0, 0))
  log = fs.readFileSync(M.trafficLogFile(), 'utf8')
  assert.ok(log.startsWith(before)); assert.match(log, /2026-12-21 全天下载流量 1\.50 GB/)
  assert.strictEqual(M.fmtTrafficBytes(10 * GB), '10.00 GB')
})

test('IPC save-traffic-log: 编辑保存写回文件并回大小', async () => {
  const r = await ipc('save-traffic-log', '2026-12-21 04:00:00 [流量统计] 手改一行\n')
  assert.strictEqual(fs.readFileSync(M.trafficLogFile(), 'utf8'), '2026-12-21 04:00:00 [流量统计] 手改一行\n')
  assert.strictEqual(r.size, fs.statSync(M.trafficLogFile()).size)
})

test('回归: App.vue setup 变量必须 const 声明（watch 后逗号赋值 mode 未声明曾致首页空白）', () => {
  const vue = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.vue'), 'utf8')
  assert.doesNotMatch(vue, /watch\(err[^\n]*\),\s*mode\s*=/)
  assert.match(vue, /\nconst mode = ref\('rule'\)/)
})

// ---------- 测速没测成不记 Timeout（内核未起/端口冲突）+ 节点页隐藏计数 ----------
test('delayAll: 节点真 Timeout 记 0，404 没测成不进 delays 并报原因', async () => {
  const ctrl = http.createServer((req, res) => { res.setHeader('content-type', 'application/json')
    if (req.url.includes('/ok/')) res.end(JSON.stringify({ delay: 66 }))
    else if (req.url.includes('/dead/')) { res.statusCode = 503; res.end(JSON.stringify({ message: 'dial tcp: i/o timeout' })) }
    else { res.statusCode = 404; res.end(JSON.stringify({ message: 'proxy not found' })) } })
  await new Promise(r => ctrl.listen(19090, '127.0.0.1', r))
  try { const out = await M.delayAll(['ok', 'dead', 'missing'])
    assert.deepStrictEqual(out.delays, { ok: 66, dead: 0 }) // dead 是真 Timeout 才记 0
    assert.strictEqual(out.failed.length, 1); assert.strictEqual(out.failed[0].name, 'missing')
    assert.match(out.error, /1 个节点没测成/); assert.match(out.error, /没记 Timeout、没隐藏/) }
  finally { ctrl.closeAllConnections?.(); ctrl.close() } })
test('delayAll: 内核未起（控制口连不上）全部没测成、不回 delay=0', async () => {
  const out = await M.delayAll(['a', 'b']) // 19090 无服务 = 内核没起来
  assert.deepStrictEqual(out.delays, {}); assert.strictEqual(out.failed.length, 2)
  assert.match(out.error, /测速没测成/); assert.match(out.error, /不记 Timeout/); assert.match(out.failed[0].error, /内核没起来或端口被/) })
test('IPC delay: 混合端口被占直接报端口冲突，不起内核、不记 Timeout', async () => {
  reset()
  const blocker = http.createServer((req, res) => res.end('x'))
  await new Promise(r => blocker.listen(44617, '127.0.0.1', r))
  try { const out = await ipc('delay', '全部')
    assert.deepStrictEqual(out.delays, {}); assert.match(out.error, /端口 44617 已被占用/); assert.match(out.error, /不记 Timeout/)
    assert.ok(M.logs.some(l => l.level === 'error' && l.line.includes('端口 44617 已被占用'))) }
  finally { blocker.closeAllConnections?.(); blocker.close() } })
test('IPC delay: 内核起不来（无订阅）报真实原因、不记 Timeout', async () => {
  reset({ subscriptions: [], currentSubId: null })
  const out = await ipc('delay', '全部')
  assert.deepStrictEqual(out.delays, {}); assert.match(out.error, /内核没起来/); assert.match(out.error, /还没有导入订阅/); assert.match(out.error, /不记 Timeout/) })
test('渲染层: 隐藏计数文案/测速结果归一/全藏原因模板', () => {
  const vue = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.vue'), 'utf8')
  const grab = re => { const m = vue.match(re); assert.ok(m, String(re)); return m[0] }
  const code = [grab(/const hiddenText = .*/), grab(/const normDelayResult = .*/),
    'module.exports = { hiddenText, normDelayResult }'].join('\n')
  const mod = { exports: {} }; new Function('module', 'exports', code)(mod, mod.exports)
  assert.strictEqual(mod.exports.hiddenText({ timeout: 3, slow: 2 }), 'Timeout 3 个 · 慢节点(>500ms) 2 个')
  assert.strictEqual(mod.exports.hiddenText({ timeout: 0, slow: 1 }), '慢节点(>500ms) 1 个')
  assert.strictEqual(mod.exports.hiddenText({ timeout: 0, slow: 0 }), '')
  assert.deepStrictEqual(mod.exports.normDelayResult({ delays: { a: 0 }, error: 'x' }), { delays: { a: 0 }, error: 'x' })
  assert.deepStrictEqual(mod.exports.normDelayResult({ a: 66 }), { delays: { a: 66 }, error: '' }) // 旧主进程 plain map 兼容
  assert.deepStrictEqual(mod.exports.normDelayResult(null), { delays: {}, error: '' })
  assert.match(vue, /已隐藏 \{\{ hiddenText\(nodeHiddenTotal\) \}\}/)
  assert.match(vue, /全被隐藏了/)
  assert.match(vue, /v-if="delayError"/)
  assert.match(vue, /本组 \{\{ hiddenStats\(g\)\.total \}\} 个全被隐藏/) })
test('渲染层: 隐藏条件=代理/TUN开启且测速后，关闭时全显示', () => {
  const vue = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.vue'), 'utf8')
  const grab = re => { const m = vue.match(re); assert.ok(m, String(re)); return m[0] }
  const code = [
    'const ref = v => ({ value: v }), computed = fn => ({ get value() { return fn() } })',
    'const running = ref(false), tun = ref(false), hideArmed = ref(false), currentNode = ref("cur"), testing = ref(new Set())',
    'const delays = ref({ a: 0, b: 800, cur: 0 }), timeoutCounts = ref({ a: 1 }), currentGroupChain = ref([])',
    'const effDelay = n => delays.value[n] || 0',
    grab(/const hidingActive = .*/), grab(/const isTimeoutNode = .*/), grab(/const isFolded = .*/),
    'module.exports = { running, tun, hideArmed, isTimeoutNode, isFolded }',
  ].join('\n')
  const mod = { exports: {} }; new Function('module', 'exports', code)(mod, mod.exports)
  const R = mod.exports
  // 代理关闭：历史 Timeout/慢全显示不隐藏（哪怕之前测过 hideArmed 还没清）
  R.hideArmed.value = true
  assert.strictEqual(R.isTimeoutNode('a'), false); assert.strictEqual(R.isFolded('b'), false)
  // 刚开代理还没测速：不隐藏
  R.running.value = true; R.hideArmed.value = false
  assert.strictEqual(R.isTimeoutNode('a'), false); assert.strictEqual(R.isFolded('b'), false)
  // 开代理且测速完成：Timeout/慢才隐藏，当前节点不藏
  R.hideArmed.value = true
  assert.strictEqual(R.isTimeoutNode('a'), true); assert.strictEqual(R.isFolded('b'), true); assert.strictEqual(R.isTimeoutNode('cur'), false)
  // 只开 TUN 同样算开启；全关恢复全显示
  R.running.value = false; R.tun.value = true
  assert.strictEqual(R.isTimeoutNode('a'), true)
  R.tun.value = false
  assert.strictEqual(R.isTimeoutNode('a'), false); assert.strictEqual(R.isFolded('b'), false)
  // 开代理自动测速 + 关代理清 hideArmed 的接线
  assert.match(vue, /scheduleAutoDelayTest\(\)/)
  assert.match(vue, /if \(!proxyOn\) \{ wasProxyOn = false; hideArmed\.value = false \}/)
  assert.match(vue, /recordDelayResults\(d\); hideArmed\.value = true/) })

// ---------- 数据目录统一 VueClashMimo（2026-12-21） ----------
test('dataDir: 单层 VueClashMimo，不再 proxy-app/proxy-app', () => {
  assert.strictEqual(M.DATA_DIR_NAME, 'VueClashMimo')
  assert.strictEqual(M.dataDir(), path.join(tmp, 'VueClashMimo')) })
test('migrateDataDir: 旧双层订阅/日志/账本迁入新目录，旧目录保留，只迁一次', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vcm-migrate-'))
  const old = path.join(root, 'proxy-app', 'proxy-app')
  fs.mkdirSync(path.join(old, 'logs'), { recursive: true }); fs.mkdirSync(path.join(old, 'mihomo'), { recursive: true })
  fs.writeFileSync(path.join(old, 'state.json'), JSON.stringify({ port: 44617, currentSubId: 's1',
    subscriptions: [{ id: 's1', name: '订阅1', url: 'https://a.example/x', raw: 'proxies: []', count: 39 }] }))
  fs.writeFileSync(path.join(old, 'traffic-stats.json'), '{"days":{"2026-12-21":123}}')
  fs.writeFileSync(path.join(old, 'logs', 'error.log'), '旧错误一行\n')
  fs.writeFileSync(path.join(old, 'logs', 'traffic.log'), '旧流量一行\n')
  fs.writeFileSync(path.join(old, 'mihomo', 'config.yaml'), 'mixed-port: 44617\n')
  fs.mkdirSync(path.join(root, 'proxy-app', 'Local Storage', 'leveldb'), { recursive: true })
  fs.writeFileSync(path.join(root, 'proxy-app', 'Local Storage', 'leveldb', 'CURRENT'), 'MANIFEST')
  const r = M.migrateDataDir(root)
  const canon = path.join(root, 'VueClashMimo')
  assert.strictEqual(r.dir, canon); assert.ok(r.migrated)
  const st = JSON.parse(fs.readFileSync(path.join(canon, 'state.json'), 'utf8'))
  assert.strictEqual(st.subscriptions.length, 1); assert.strictEqual(st.subscriptions[0].count, 39)
  assert.ok(fs.readFileSync(path.join(canon, 'logs', 'error.log'), 'utf8').includes('旧错误一行'))
  assert.ok(fs.readFileSync(path.join(canon, 'logs', 'traffic.log'), 'utf8').includes('旧流量一行'))
  assert.ok(fs.existsSync(path.join(canon, 'traffic-stats.json')))
  assert.ok(fs.existsSync(path.join(canon, 'mihomo', 'config.yaml')))
  assert.ok(fs.existsSync(path.join(canon, 'Local Storage', 'leveldb', 'CURRENT')))
  assert.ok(fs.existsSync(path.join(old, 'state.json'))) // 旧目录保留不删
  // 只迁一次：新目录删掉订阅后重跑迁移不复活、日志不重复追加
  st.subscriptions = []; fs.writeFileSync(path.join(canon, 'state.json'), JSON.stringify(st))
  const r2 = M.migrateDataDir(root)
  assert.strictEqual(r2.migrated, false)
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(canon, 'state.json'), 'utf8')).subscriptions.length, 0)
  assert.strictEqual(fs.readFileSync(path.join(canon, 'logs', 'error.log'), 'utf8').split('旧错误一行').length - 1, 1)
  fs.rmSync(root, { recursive: true, force: true }) })
test('migrateDataDir: 新目录已有订阅时只补不重复的旧订阅', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vcm-migrate2-'))
  const canon = path.join(root, 'VueClashMimo'), old = path.join(root, 'ClashData', 'proxy-app')
  fs.mkdirSync(canon, { recursive: true }); fs.mkdirSync(old, { recursive: true })
  fs.writeFileSync(path.join(canon, 'state.json'), JSON.stringify({ currentSubId: 'n1', subscriptions: [{ id: 'n1', url: 'https://new.example/x' }] }))
  fs.writeFileSync(path.join(old, 'state.json'), JSON.stringify({ subscriptions: [{ id: 'o1', url: 'https://new.example/x' }, { id: 'o2', url: 'https://old.example/y' }] }))
  M.migrateDataDir(root)
  const st = JSON.parse(fs.readFileSync(path.join(canon, 'state.json'), 'utf8'))
  assert.deepStrictEqual(st.subscriptions.map(x => x.url), ['https://new.example/x', 'https://old.example/y'])
  assert.strictEqual(st.currentSubId, 'n1')
  fs.rmSync(root, { recursive: true, force: true }) })
test('日志页: 默认最新在上 + core/error/traffic 分工标注 + traffic 时间说明', () => {
  const vue = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.vue'), 'utf8')
  assert.match(vue, /logDesc = ref\(true\)/)
  assert.match(vue, /最新在上/)
  assert.match(vue, /core\.log（内核全级别/)
  assert.match(vue, /error\.log（只记错误/)
  assert.match(vue, /traffic\.log（流量，每小时整点追加/)
  assert.match(vue, /trafficLogTimeText/)
  assert.match(vue, /已记到/)
})
test('TUN 临时接管: 学 WhatsApp 域名成强制代理规则 + 关 TUN 自动恢复系统代理', async () => {
  reset({ tun: true })
  const n = await M.monitorTunDirectApps([
    { metadata: { host: 'mmg.whatsapp.net', process: '/Applications/WhatsApp.app/Contents/MacOS/WhatsApp' }, chains: ['DIRECT'] },
    { metadata: { host: 'www.baidu.com', process: 'WhatsApp' }, chains: ['DIRECT'] },
  ], true)
  assert.strictEqual(n, 1)
  const rules = M.buildRules()
  assert.ok(rules.includes('PROCESS-NAME,WhatsApp,PROXY'))
  assert.ok(rules.includes('DOMAIN-SUFFIX,mmg.whatsapp.net,PROXY'))
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8')
  assert.match(main, /关 TUN 前先把最后一波连接学完/)
  assert.match(main, /const restoreProxy = !on && state\.subscriptions\.length > 0/)
  assert.match(main, /已自动恢复系统代理/)
})
