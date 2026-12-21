# BUG_LOG

- 2026-12-20 新建：四菜单原型确认后开工。不要 TUN（用户明确拒绝虚拟网卡全接管），改系统代理+终端注入+失败连接监听一键加规则。
- 内核 mihomo v1.19.35 官方 release 下载，darwin-arm64 打包进 extraResources，linux-amd64 本地验证版本可运行。
- 未验证：Mac 真机系统代理开关、终端注入、订阅导入、节点延迟、测速均待打包实测；Windows 系统代理未实现。
- GeoIP 首次下载失败会让内核起不来（VM 实测复现）：geoip.dat/geosite.dat 随包带，启动时复制到配置目录，配置测试通过。

- 同步到 Mac 只传文本源码，二进制内核/geo/图标不传；改为打包前自动下载官方内核+geo，缺图标生成占位 PNG，避免打包失败。

- 新增首页代理 IP 信息卡（ip-api 经代理查询）；测速结果回填带宽，未测显示未测不编数。

- 2026-12-20 多订阅：用户指出单订阅覆盖不合理（A 订阅 100 节点、B 订阅 30 节点应并存比快慢）。改为 subscriptions 数组+currentSubId，节点合并分组、PROXY 指向当前订阅分组、自动选最快跨全部订阅；增删刷新热重载内核并保持系统代理/终端注入；删光订阅时自动关停。顺手修 fetchText 里 req 未定义（订阅过大时报错路径会崩）。

- 2026-12-20 补 .gitignore：忽略 node_modules、dist/renderer-dist、自动下载的 mihomo 内核与 geo 数据库、日志和可能含订阅地址的本地配置，避免误提交。

## 2026-12-20 紧急修复
- 端口 7897 与 Clash Verge 冲突导致对话断开：默认改 17897，旧配置自动迁移，设置里填 7897 直接报错拒绝。
- 桌面没图标：新增 scripts/generate-icon.mjs 生成 1024 图标（蓝底地球+橙节点），pack 时自动生成，electron-builder mac/win/linux 均指向 build/icon.png。
- 弹框刷屏：之前所有直连连接都弹。改只对国外域名直连提醒，.cn/中国公司/GEOIP CN/局域网不弹；最多一分钟一次；忽略后记入 ignoredAlerts 永不再提醒。
- 规则不全：补 GEOSITE cn/private/google/youtube/telegram/geolocation-!cn、广告 REJECT，并合并订阅自带规则（订阅分组目标映射 PROXY，DIRECT/REJECT 保留）。
- 代理页照 Clash Verge 源码复刻：主色 #007AFF、背景 #F5F5F5、节点卡高 56px 圆角 12px、选中左侧 3px 主色条、延迟绿/橙/红徽标。

- 两个代理软件同时开冲突：加打开前冲突检测弹框（先关另一个/接管），关闭只还原自己设置，不关别人的代理。

## 2026-12-20 真机反馈逐项修
- 日志没落盘、warning/error 不提醒：根源 pushLog 只存内存。改追加写 logs/core.log，解析 level，warning/error 弹横幅+桌面通知（同类一分钟一次防刷屏）；打开上网后并发测全部节点，选最快可用节点，全挂弹框报连不上+最近日志。
- GLOBAL 全局直连：根源没定义 GLOBAL 组，mihomo 自动生成默认 DIRECT。改自建 GLOBAL=[PROXY,...,DIRECT]，启动/切全局/切节点都强制 GLOBAL=PROXY。
- 代理组不可收起：组头点击收起/展开，照 Clash 分组展示。
- 延迟慢：根源走 group delay 接口串行等。改逐节点 /delay 全部并发（Promise.all），39 节点一秒内出大半，超时 3 秒。
- 公网测速 5.2MB/s：根源测国外 Cloudflare。改国内端点阿里镜像/腾讯/清华三连接并发。
- 当前速度 KB/s 且常为 0：改 MB/s 两位小数，轮询 2 秒改 1 秒。
- 当前节点切不了：根源点自动选最快组内节点无效、PROXY 指向分组。改点真节点自动切所属订阅分组+PROXY 指向该组。
- 图标纯蓝：根源无透明通道蓝底。改青绿到靛蓝渐变 RGBA 圆角透明角+地球经纬线+橙黄节点，生成脚本同步。

## 2026-12-20 节点全连不上（core.log 实证）
- 日志 182 行 149 条 warning：节点服务器域名 dns resolve failed，fallback 国外 DoH（dns.google/cloudflare）直连超时。
- 修：proxy-server-nameserver/default-nameserver 用国内 DNS，fallback DoH 改 #PROXY 走代理，respect-rules。mihomo -t 验证 successful。
- warning 改 10 秒汇总一条，不逐节点弹。测速加 301/302 跳转跟随，之前国内端点跳转没跟导致 0。

## 对照 Clash Verge 运行配置对齐
- DNS照 dns_config.yaml：国内DoH doh.pub/alidns、fallback空、respect-rules false、完整fake-ip-filter；listen改127.0.0.1:1053防抢:53，去直连8.8.8.8。
- 规则订阅优先，公司/GEOSITE兜底；端口17897/控制器19090防冲突保留，allow-lan false保留。

## 2026-12-20 ip-api 直连弹框 + 公网测速报错
- core.log 实证：15:45:59 ip-api.com 命中订阅自带 DOMAIN-SUFFIX,ip-api.com,DIRECT 走了直连，触发直连弹框让用户加规则；用户不知道这域名是本软件查出口用的。修：INTERNAL_PROXY_DOMAINS（ip-api.com/ipapi.co/ipinfo.io/ipify.org/ifconfig.me/icanhazip.com/speed.cloudflare.com）内置规则置顶走 PROXY，覆盖订阅 DIRECT；连接监听和 warning/error 弹框对这些域名永不弹，只记日志。
- 日志唯一 level=error 是新加坡节点 generate_204 超时，不是测速；公网测速绕过内核，core.log 里没有测速记录，UI 还把 direct.err 吞了只显示 0.0。修：测速结果和每个端点失败原因写入日志；UI 显示失败原因；公网直连改国内 DNS（223.5.5.5/119.29.29.29/114）解析并过滤 fake-ip 198.18.x.x，避免系统 DNS 被改成 fake-ip 时直连假 IP 失败；端点加中科大/npmmirror 候选自动轮换；测完立即 destroy 所有请求，不让大文件后台继续下载。
- 追加：国外直连弹框全部取消（苹果域名、ip-api 等一律不弹），直连是规则结果不是错误；只保留连接失败 warning/error 汇总提醒。

## 2026-12-20 规则改回 Clash 做法
- 用户要求照 Clash Verge：删掉自加的公司域名表和 GEOSITE cn/google/youtube/telegram/category-ads-all/geolocation-!cn、GEOIP CN、局域网 CIDR 等额外规则。规则只剩：localhost/127 直连置顶、ip-api.com+speed.cloudflare.com 走代理置顶（覆盖订阅 ip-api DIRECT）、用户手动加的、订阅自带规则原样（122条，含其 GEOIP,CN 直连）、MATCH,PROXY 兜底。

## 2026-12-20 删除所有连接/warning 弹框
- 用户要求先删除弹框：删直连横幅、warning/error 横幅、桌面通知、warning 汇总、全节点连不上对话框、ignore-alert 通道。连接/warning/error 只写 logs/core.log 并在排查页日志显示；没命中规则走 MATCH,PROXY 兜底不提醒。系统代理被占用时的选择框保留（需用户选取消/接管，不是连接提醒）。

## 2026-12-20 回调提醒收窄
- 用户明确：只有桌面 App 浏览器回调 localhost 无法登录才需要提醒，弹框不是滥用通知。
- 改：pushLog 只对 level=warning/error 且含 localhost/127.0.0.1 失败字样、且非本软件端口（17897/19090/1053）的日志弹一次，5 分钟节流。
- 限制写清：回调绕过系统代理不进内核，通常无日志可检测，无法可靠判断登录成败；无证据只记日志不提醒。

## 2026-12-20 测速 ERR_INVALID_PROTOCOL 崩溃
- 现象：Uncaught Exception TypeError [ERR_INVALID_PROTOCOL] Protocol "http:" not supported，main.js downloadTest 的 one() 里。
- 根源：公网测速国内镜像 302 跳转到 http:// 地址，代码写死 https.get(url)，https 模块拒绝 http 协议同步抛错，未捕获直接崩 App。
- 修：按 URL 协议选 http/https 模块，servername 只在 https 时传；请求创建包 try/catch，失败走 fail() 换下一个候选端点不崩。fetchText 同样加 try/catch 防同步抛错。

## 2026-12-20 测速双失败（公网没数据+代理 Cloudflare 超时）
- 公网直连“没下载到数据”：端点写死 ubuntu-24.04.1 已下线；单连接超时 8 秒、总时限 10 秒，轮换第二个端点被总时限杀掉且错误未记录；DNS 解析挂住时 socket 超时不触发。修：直连只用百度（issuepcdn/issuecdn.baidupcs.com）/腾讯（mirrors.cloud.tencent.com、dldir1.qq.com）/阿里（mirrors.aliyun.com）国内端点多版本轮换，不用 Cloudflare；单次尝试独立看门狗 6 秒、总时限 15 秒、DNS 解析器超时 3 秒，失败原因必记录。
- 代理测速只押 speed.cloudflare.com 四连接，节点到它超时全灭且四条重复报错。修：代理单独国外端点轮换（Cloudflare/CacheFly/Hetzner/OVH/Tele2），走 CONNECT 隧道 https，域名置顶走 PROXY，错误去重。

## 2026-12-20 ggpht 节点超时误触发回调提醒
- 根源：回调提醒只判断日志里有没有 localhost/127.0.0.1，但每条连接来源地址都是 127.0.0.1:随机端口，yt3.ggpht.com 节点 i/o timeout 被误判成 localhost 回调失败弹框。
- 修：只解析连接目标（--> 后面 host:port），目标是 localhost/127.0.0.1/::1 且非本软件端口才提醒；ggpht 等国外域名超时不弹。
- 节点超时自动切换：dial PROXY/GLOBAL timeout 时先测当前节点，活着不切（单域名超时不等于节点挂），死了并发测全部节点切最快可用，30 秒冷却防反复切，只记日志不弹框。

- TUN 按钮：state.tun 持久化，buildConfig 写 tun 配置，macOS 用 osascript 管理员权限启动/停止内核；授权取消不开启并报错。

## 2026-12-20 Safari YouTube 速度远低于 Chrome（QUIC/UDP）
- 现象：同一视频 Safari 连接速度约 12000 Kbps，Chrome 约 55000 Kbps。
- 根源：YouTube 走 QUIC（UDP 443）；订阅节点没写 udp 时默认不开 UDP，系统代理又主要管 TCP，Safari 的 QUIC 进不了代理只能降级 TCP。
- 修复：节点 udp 未写时默认 true（订阅明确 udp:false 的尊重原值，http/https 节点不加），vless/vmess 加 xudp；各代理组 disable-udp:false；TUN 加 endpoint-independent-nat、udp-timeout 300、mtu 1500；新增 sniffer 嗅探 QUIC/TLS/HTTP 还原域名命中规则。开 TUN 后 Safari 的 UDP 也进内核。
- 验证：node --check 通过；含 sniffer/tun/udp 的配置用 linux mihomo -t 测试 successful。真机 Safari 速度待用户打包实测，节点本身不支持 UDP 时仍会降级。

- 2026-12-20：新增服务代理规则 LinkedIn/GitHub/BBC/YouTube/Twitter/Facebook/Instagram/Abema/Anthropic/OpenAI/Bing/Google 域名走 PROXY（置于订阅规则前）；DNS 改 AliDNS 223.5.5.5/223.6.6.6 + DNSPod 1.12.12.12/120.53.53.53 DoH。

## 2026-12-20 公网测速偏低 31.7
- 日志实证：16:21 测速公网直连 454.0MB/15.0s=31.74 MB/s（=254 Mbps，不是 31.7 Mbps），16:26 第二次 26.53 MB/s；代理 19.15 MB/s（153 Mbps）。用户千兆宽带、Wi-Fi 打对折预期约 500 Mbps（62.5 MB/s），测出 254 Mbps 偏低。
- 根源：直连只有 3 条连接且含百度网盘限速端点，单连接被镜像限速；且把 DNS/TLS 建连+TCP 爬坡全算进 15 秒平均，拉低结果；界面直连只显示 MB/s、代理只显示 Mbps，单位不一致易误读。
- 修：直连 8 连接并发（阿里/腾讯/百度/QQ 端点轮换，每连接 Range 分段 256MB，416 自动退回无 Range），代理 6 连接；250ms 采样取 >=2 秒窗口峰值速率（全程平均保留日志对照）；日志加端点分布（每域名下载 MB）看谁快谁慢；界面直连/代理都显示 MB/s（Mbps）双单位；直连总时限 12 秒。
- 验证：node --check 通过；峰值窗口算法单元测试（2 秒爬坡 5MB/s 后稳 60MB/s：平均 50.8、峰值 60.0 MB/s=480 Mbps 正确）。真机数值待打包实测；Wi-Fi 本身协商速率/信号仍是上限，插网线测才接近千兆。

## 2026-12-20 首页加 Wi-Fi 频段/信号/协商速率
- 用户公网测速 31.7 MB/s（254 Mbps）与千兆宽带差距大，要在首页直接看到 Wi-Fi 频段/信号/协商速率自己调路由器；协商 507/648 Mbps 而非 1200。
- 实现：main 新增 wifi-info IPC，macOS execFile system_profiler SPAirPortDataType -json，解析 spairport_current_network_information 的信道（频段/频宽）、signal/noise、network_rate；15 秒缓存防频繁调用，首页卡显示 + 刷新按钮；未连接/非 macOS 显示原因不空白。卡上直接算理论 MB/s（rate/8）与实际约一半。
- 验证：node --check 通过；parseWifi 样例测试（149 信道 5GHz 80MHz、-55/-92 dBm、648 Mbps）与无网络样例均正确。真机显示待打包确认（新版 macOS SSID 可能被系统隐藏，频段/信号/速率不受影响）。

## 2026-12-20 百度 curl 502 国内域名直连置顶
- 现象：终端 curl 百度状态 502 耗时 5.0s，Google 200 耗时 2.19s；公网 IP 西安联通正常。查 Mac logs/core.log 全文无 baidu 连接记录（834 行，16:41 前），GeoIP(cn) DIRECT 命中 80 次说明国内直连机制本身在工作，但百度没被订阅规则/GEOIP 兜住时会落 MATCH 走国外节点，节点连百度超时返回 502。
- 修复：新增 DOMESTIC_DIRECT_DOMAINS（百度/腾讯/阿里/网易/B站/微博/知乎/京东/抖音/小红书/快手/美团/高德等 + .cn 整体）DOMAIN-SUFFIX,DIRECT 置顶于订阅规则前；终端环境注入 no_proxy 同步加国内域名，curl 百度直接走公网 IP 不进内核。
- 验证：node --check 通过；真机 curl 百度状态/耗时待打包后确认（需重开终端让 no_proxy 生效）。

## 2026-12-20 首页删卡 + Wi-Fi/2.5G 硬件信息
- 用户要求：删测速、代理 IP 信息、当前速度、代理模式四张卡；规则/全局/直连切换放进状态卡；首页展示 Wi-Fi 硬件（频段/频宽/信道/信号/速率/协议/网络名/流量，解释 1704 是网络名、802.11be 是 Wi-Fi 7）和 2.5G 有线网卡（厂商/产品/驱动/插线协商速率/流量）。
- 实现：main 新增 network-info IPC，system_profiler SPAirPort/SPEthernet/SPNetwork + ifconfig media/status + netstat -ibn 流量累计/速率；15 秒缓存硬件信息，流量每次调用更新，首页 5 秒自动刷新。前端删 speedtest/proxyInfo/当前速度/模式卡相关代码，模式 seg 移入状态卡。
- 验证：node --check main.js 通过；parseWifi/parseEthernet/parseTraffic 样例（1704、5GHz 80MHz 信道40、-63/-86 dBm、432 Mbps、802.11be 支持 Wi-Fi 7；en0 2.5G 2500baseT）解析正确。无 node_modules 未跑 vite build，真机硬件字段（厂商/产品/驱动是否被系统提供、插线 media 速率）待打包确认。

## 2026-12-20 四页照 Clash Verge 布局重排（不抄 logo）
- 用户打开 Clash Verge 与本软件比对，要求照人家首页/代理/订阅/设置布局抄，logo 图标不抄。
- 对比结论（读 clash-verge-src 2.6.1）：Clash 是 200px 侧栏（logo 区 58px、菜单项居中粗体、选中主色 15% 底圆角 16、底部流量）+ 右侧 58px 页头（标题左、操作右、底边框）+ 内容区上下 10px；首页两列卡片网格间距 12，卡片白底圆角 16、卡头 38px 图标盒+18px 标题+底边框、卡身内边距 16，卡序订阅/当前代理/网络设置/代理模式/流量/测试/IP/信息；代理页头右侧模式按钮组，分组头+节点小卡网格；订阅页导入行高 36 + 订阅卡网格（选中主色边框、用量进度条）；设置页两列分组盒（系统/Clash/基础/高级），分组标题 16 粗体+行式设置项开关在右。本软件此前是标题行+按钮挤一行、卡片无卡头、设置一列堆叠，差在骨架不在颜色。
- 改：App.vue 模板+样式按上述骨架重写四页，logo 用自己的「代」字渐变块；首页卡序订阅（含用量进度条）/当前代理（延迟徽章+刷新）/网络设置（系统代理+TUN 开关行）/代理模式（三按钮+说明框），Wi-Fi 硬件与 2.5G 有线卡保留在后（用户此前要求，测速/代理 IP/当前速度卡不加回）；代理页模式按钮组移页头；订阅导入行+卡网格选中边框；设置两列四分组行式开关。脚本逻辑/IPC 不变。
- 验证：vite build 通过（10 modules），构建产物含网络设置/当前代理/Wi-Fi 硬件/系统设置等新文案。真机四页外观待用户打包比对。

- 2026-12-20：默认模式曾被旧存档直连覆盖，现一次性迁移回规则；首页订阅卡与右上按钮重复、当前代理不能切换、Wi-Fi 理论/实际/流量等冗余和横杠空值已删；TUN 下应用直连国外域名此前不记录，现轮询连接记录并强制代理，浏览器和国内应用/域名不误记。真机 TUN 监听待验证。

## 2026-12-20 系统代理打开一会自己关 + 排查页删除
- 现象：首页系统代理打开后过一会变关；排查问题页无意义；刷新图标太小；当前代理显示 [help] 订阅名前缀；自动选最快选到日本节点，AI/Netflix 打不开。
- 根源：开关状态只看内核进程在不在（running=!!core），不回读系统代理实际指向；networksetup 写入失败被 run() 吞掉不报错；Clash 等其他软件把系统代理改走或内核退出后，界面刷新就变关，且无守护恢复。前端 toggle 还乐观翻转状态再 refresh，失败时来回跳。
- 修：desiredRunning 记录用户意图；setSystemProxy 写入后回读核对不是 127.0.0.1:17897 就报错；5 秒守护轮询系统代理，被改走自动恢复并记日志；内核意外退出自动重启恢复；state 返回 systemProxyOn 实际值；前端删乐观翻转、防重复点击、每 3 秒同步状态，首页/设置共用同一 running。排查问题页及 connections/rules/logs/add-rule/unlock IPC、proxyHead 全删。刷新图标 28px、点击区 48x44。当前代理 displayNode 去 [订阅名] 前缀，延迟从节点 history/测速结果显示。isUSNode 识别美国/US/🇺🇸/洛杉矶/纽约等，自动选最快 url-test 组只放美国节点，pickFastestAlive 美国优先再比延迟。
- 验证：node --check 通过；vite build 通过且产物无排查问题；US 识别样例（美国洛杉矶/US-01 命中，日本/澳大利亚/新加坡不命中）与美国优先排序（日本 80ms 让位于美国纽约 200ms）正确。真机系统代理守护、内核重启、美国节点实际选择待打包实测。

## 2026-12-20 排查问题拆分
- 问题：测试/规则/日志挤在排查问题里，测试只说能连通不给延迟、不说走哪个 IP，规则不显示条数不能手动加，日志无等级筛选 error 不醒目；侧栏图标文字间距过大；首页无代理 IP 信息。
- 修复：拆为测试/规则/日志独立菜单；网站测试双路（代理 CONNECT 隧道 / 本机直连）报 ms+HTTP 状态；规则页统计+手动加删并重载内核；日志读落盘 core.log 按四级解析筛选，error 红色；日志等级可设置并写入内核 log-level；首页 IP 信息自动刷新；侧栏间距照 Clash layout-item。

## 2026-12-20 订阅页照 Clash 1:1
- 此前订阅卡是自创布局（标题14px、整圈2px选中边框、三按钮行），与 Clash profiles 不一致。
- 照 profiles.tsx/profile-item.tsx/profile-box.tsx 改：导入行、卡尺寸间距、标题字号、选中样式、刷新图标位置、两行26px信息+底部进度条；删除改为悬停显示，设为当前改为点击卡片。
- 验证：vite build 通过。真机外观待打包比对。

- 2026-12-20 pushLog Object has been destroyed：窗口销毁后 webContents.send 未判 isDestroyed，改 safeSend 并 closed 置空 win。系统代理点了没反应/网络设置灰：启动时测全部节点阻塞 + busy 禁用变灰，改启动默认全球智能立即返回、开关不禁用只提示正在处理。

## 2026-12-20 打开订阅组节点为空 + 退出 JS 报错 + 规则只显示几条
- 现象：重新打开首页订阅组/节点为空，必须开系统代理内核运行后才能看/切换；退出时 JS 报错；规则共 213 条却只显示手动几条等删除；日志无搜索过滤，测试页与 Clash 不一样，首页/代理页与 Clash 不一模一样。
- 根源：内核只在 startAll（开系统代理）时启动，stopAll 关代理连内核一起杀；proxies IPC 内核不在就返回空；选择不持久化、启动强制全球智能。退出时 before-quit 异步 stopAll 与窗口销毁竞态，pushLog/回调弹框/节点切换在退出中仍发 IPC/弹 dialog。rules-info 只返回 custom 列表给前端渲染，其余规则不下发。日志只有等级下拉无搜索；测试是表格不是 Clash unlock 卡片网格。
- 修：whenReady 自动 ensureCore；toggle 关只关系统代理，stopCore 与 stopSystemProxyOnly 分离；staticProxies 按订阅原文拼分组/节点打开即显示；selectedGroup/selectedNode 持久化并在内核启动 applySelection；内核意外退出（非主动停/非退出）自动重启并记录 code/signal，spawn error 监听。buildRuleEntries 带来源全量下发，delete-rule 对任意规则生效（disabledRules 过滤）+ restore-rules 恢复，计数 total=显示条数、订阅/本软件来源拆分对账。日志加全部筛选+搜索正则/区分大小写+暂停/排序/清空；规则搜索同样支持正则/大小写；测试改卡片网格。首页四行卡片、代理页只显示订阅分组。退出 quitting 标志：pushLog 只落盘，清理超时 4 秒强制退出，uncaughtException/unhandledRejection 只记日志。
- 验证：node --check 通过；vite build 通过；stub electron 逻辑测试：静态分组 JHelp/全球智能/PROXY 立即显示，规则 total=显示数、订阅条数对账，删内置规则总数-1、恢复后还原，节点选择持久化。真机内核自启、退出无报错、规则实删生效待打包实测。

## 2026-12-20 UI 与内核
延迟颜色阈值与 Clash 不一致已改；规则误删入口已移除只展示；全局扩展保存走 reloadCoreIfRunning 热更新；内存 watchdog 每60秒检查 RSS。未真机验证。

- 2026-12-20 首页布局不对：内核信息不在左上、无运行时间、当前代理命名/图标不对、网络设置与代理模式分开。已照Clash改名当前节点并合并同行，主进程记录coreStartedAt供运行时间计算。

- 2026-12-20 首页自查（对照 Clash Verge 源码 locales/zh/home.json 与 clash-info-card.tsx）：上一版字段顺序和叫法仍有自创（运行状态、混合端口、订阅组、代理 IP 信息、服务商/组织合并），已改成 Clash 原文顺序与叫法。vite build 通过；未同步桌面、未真机打包验证。

## 2026-12-20
- 首页当前节点与 Clash 截图不一致、IP 信息在下方需滚动：照截图四行重排，IP 信息移入当前节点卡。
- 代理组只有订阅组：补全球智能/香港智能/AI专用三组。
- 订阅六点不能拖、删除盖住到期年份：实现拖放排序持久化，删除移右下角，日期格式化。
- 日志清空假清计数不变：新增 clear-logs 清文件与内存，前端计数归零。
- 设置无 DNS 覆写/IPv6：新增可填输入与开关并热更新。

- 2026-12-20 首页位置与端口：网络设置/代理模式移到上方、内核信息下移；端口 17897 改随机 44617 并禁用常用端口集合，设置保存同样校验。

- 2026-12-20 原型图与实际界面完全不一致：之前只改了卡片顺序，左上仍 Clash Verge、无版本徽章、无左下代理状态/速度/本地用户、页头无搜索、当前节点无大延迟与流量三格、底部无 IP/内核/混合端口三卡，窗口 980x680 还装不下。已按原型图逐项重做侧栏/页头/五卡并接真实流量数据，窗口放大 1440x920；vite build 通过，真机外观待打包后截图核对。

- 2026-12-20 状态假报：没打开代理首页却显示「已连接」。根因当前节点徽章绑的是 coreRunning（内核常驻自启恒为真），不是系统代理状态；页头欢迎语写死「已为你连接代理网络」，左下未开也显示「运行中·时间」。已全部改绑 running（主进程 getSystemProxyState 读回、指向本软件端口才 true，每 3 秒刷新），未开显示未连接/代理未开启+灰徽章。节点下拉「切换节点 ·」冗余前缀删除。字体布局按原型图等比校准像素。

- 2026-12-20 窗口太大缩不小+国旗对不上+假功能：窗口默认 1440x920、minWidth 1100 用户缩到最小仍占满屏，改默认 1120x740、min 820x560 并加 1250/980 两档响应式。国旗绑出口 IP country 且底色写死新加坡红白，节点是洛杉矶却显示 SG；改按节点名关键词识别地区/国旗 emoji，未知显示 ◎，节点副标题地区同样来自节点名。页面照原型图画但多处不能点/假数据：下行上行连接数三格、左下状态/速度/本地用户、归属地条改为可点并跳真实页面/动作；延迟折线写死 [60,80,55...]、内核柱状图写死高度、UDP 标签、已接管应用名单、IP 类型双写、更新于刚刚均为假显示，已删或改真实值。node --check+vite build 通过，国旗逻辑单测新加坡/洛杉矶/日本/香港正确；真机外观待打包截图。

- 2026-12-20 首页与最新原型图不一致（网络/模式在左、当前节点在右、节点卡下方大空白、协议只显示一种、数字过大窗口变形）：按原型图重排为当前节点左大卡+网络设置/代理模式右列+底部出口IP/内核/端口监听/支持协议四卡+顶栏+状态栏，字号数字按 1120x740 紧凑缩放（指标 24px、节点名 17px），流量图 flex 自适应填满卡片消除空白，协议补齐 8 种并可点复制模板。假数据清理：连接数不写 /256、延迟增减按真实测速历史、峰值按真实流量峰值、今日已用改本次已用（内核累计）、内存占用无数据改规则数量、TUN 网卡不写假 IP 显示开/关、DNS 显示 FakeIP 198.18.0.1/16、版本保留真实 v1.2.4 不写原型图 v2.4.1、本地用户保留免费版不写 Pro。新增 node-detail（节点服务器/端口/加密/UUID掩码）与 allowLan 真开关。截图自查三档尺寸对比原型图后同步桌面；真机外观待用户打包确认。

- 2026-12-20 首页连接数 hover 变白看不见 + 测速测全部节点 + 延迟颜色太粗：指标卡 hover 只有浅底无文字色约束，改 hover 底 #E3EDFF、文字/数字/脚注强制深色（延迟数字保留分段色）。首页测速原 testDelay('全部') 测所有节点，改 testCurrentNode 只测当前节点，主进程 delay 接口支持单个节点名；测速菜单页（站点测试）按用户要求整页清空删除（含 site-test 后端）。延迟颜色原 ≤205绿/≤300蓝/>300黄三档，改 ≤50深绿/≤100绿/≤200蓝/≤300紫/301-400黄/>400红/Timeout红底白字；排序固定延迟升序、Timeout 最后（删排序下拉，首页节点下拉同序）；delayAll 失败原不回值导致旧延迟残留，改回 0 标 Timeout 沉底，pickFastest 过滤 0；全球智能无自身延迟原误标 Timeout，改显示其当前选中节点延迟。node --check+vite build 通过，Electron 离屏截图自查 hover/颜色/排序/菜单无测速；真机待打包确认。

- 2026-12-20 订阅删除按钮放日期旁又小又难点的无意义显示、左上品牌/左下本地用户写死、切换弹已切换提示、TUN 学习只记直连连接：删除改右键菜单（更新/改名/查看节点/编辑配置文件/复制链接/删除）；左上 logo+桌面代理+DeskProxy+版本号改空占位，左下本地用户免费版删除；switch-sub/select-proxy/select-node 返回 null 不再弹已切换。TUN 学习原只记 chains 含 DIRECT 的连接，WhatsApp/Gemini 在 TUN 下走代理的域名没学下来，关 TUN 后又不行；改桌面 App（whatsapp/gemini/google/anthropic/claude/openai/chatgpt 进程）国外域名全学、持久化 PROCESS-NAME+DOMAIN-SUFFIX 规则，WhatsApp 域名补强制代理表。config.yaml 原只是复制文字假功能，改点开编辑器读生成配置、保存剔除 proxies/分组/规则后存 kernelConfigOverride 热更新且重启保留。编辑器弹窗原在订阅 section 内，首页/设置点开看不到，已移到 main 末尾全局。node --check+vite build 通过，离屏截图自查右键菜单/占位/无本地用户；真机 TUN 学习与热更新待打包验证。

## 2026-12-20 晚
- 现象：点全部延迟测试看不出变没变；Timeout 节点一直占列表（香港 8 个只有 3 个能用）；切节点弹「切换到…」提示；底栏/顶栏一堆重复信息。
- 根因：延迟测试无中间态，后端一次返回直接覆盖；Timeout 无连续失败计数与折叠；提示文字是上一个动作残留的 msg 没清；状态栏与首页实时流量重复。
- 修复：testing 集合驱动 `test…` 动画且最少显示 1 秒；timeoutCounts 连续 3 次折叠、测试包含折叠节点、测通恢复；切节点/订阅先清 msg；删底栏与顶栏搜索/版本/铃铛/刷新。
- 验证：Electron 离屏 mock（香港 8 节点 5 个已折叠）截图三态——折叠 5 个、测试中 12 个节点全显 test…、测后香港08 恢复显示且折叠变 4 个；顶栏搜索/底栏/铃铛/检查更新 DOM 均不存在。真机未验证。

- 2026-12-20 订阅配置文件没说清 + 协议卡半假：用户问订阅配置文件到底是啥、八协议真支持还是图表。查实：订阅是 Clash YAML 原文存 state.json 的 subscriptions[].raw，生成配置在 mihomo/config.yaml，之前界面和文档都没写路径格式。八协议内核（mihomo v1.19.35）逐个 -t 验证全部真支持、节点透传，但三处假：①点击协议复制的模板是通用假模板（type 写 shadowsocks 内核直接报错、所有协议都写 uuid，Trojan/ss/WireGuard 等字段全错）；②Shadowsocks 高亮永远对不上（界面比 shadowsocks、节点 type 是 ss）；③订阅里只要有一个内核不支持的 type，整个 config.yaml 加载失败全部节点陪葬，且导入 base64/链接列表只报「格式不对」不说原因。修复：模板按协议真字段重写并逐个喂内核 -t 通过；type 归一 shadowsocks→ss（生成配置和静态节点列表都改），高亮按 ss 对应；不支持的节点跳过+日志 warning 点名，其余正常；导入时识别 base64/节点链接格式并明确提示只认 Clash YAML；订阅导入/刷新/编辑保存时统计协议构成 types 存档（旧存档启动时补算），订阅卡显示构成，订阅页底部显示 state.json 与 config.yaml 真实路径（主进程 state 接口返回 paths）。验证：假订阅含八协议+shadowsocks 别名+不支持类型，生成配置 9 个节点（别名改 ss、不支持的跳过并记日志）喂内核 -t 成功；八模板逐个 -t 成功；Electron 离屏截图确认 ss 节点时 Shadowsocks 高亮、订阅卡协议构成与路径显示。真机待打包确认。

## 2026-12-20 连接/断开按钮 hover 变白、未开代理节点信息标注
- 根因：通用 `button:hover{background:#007aff0d}` 特异性高于 `.p-btn-primary`，hover 时蓝底被近透明色覆盖，白字看不见；contained/模式选中按钮同病。
- 修复：白字按钮 hover 统一改深蓝（连接代理 #0f4fb8），复制节点信息 hover 浅蓝底深字。
- 未开系统代理时节点信息真相：节点名来自内核常驻的当前选中（内核没起时按订阅原文+上次选中恢复），服务器/端口/加密/UUID 来自订阅原文配置，不是实时连接；延迟是上次测速记录；出口 IP 是直连本地内核端口查的节点出口，浏览器没被接管时不走这个 IP。界面已标注：当前节点卡黄色提示条 + 出口 IP「节点出口·未接管」标签；开 TUN 未开系统代理时提示流量经 TUN 走节点。

## 2026-12-20 主页切换节点下拉延迟没颜色
- 现象：主页「切换节点」下拉里 78ms 到 740ms 全是一个颜色，节点页的分段色没带过来。
- 根因：主页用的是原生 `<select>`，延迟只是 option 文字里的「· 78ms」，macOS 原生下拉不渲染 option 的颜色样式，写 class 也没用。
- 修复：改自绘下拉菜单（按钮+绝对定位列表），每行节点名+延迟徽章，徽章复用节点页 delayClass 分段色（≤50 深绿/≤100 绿/≤200 蓝/≤300 紫/≤400 黄/>400 红/Timeout 红底白字）；全球智能用 effDelay 显示当前选中节点延迟；测试中显示 test…；点外面或 Esc 关闭，当前节点高亮，空节点有提示。
- 验证：vite build 通过；Electron 离屏 mock（30/78/150/250/350/450/740/Timeout）截图 home-node-menu-1120.png，计算样式核对 78ms 绿 rgb(22,163,74)、740ms 红 rgb(220,38,38)、Timeout 白字红底。真机待打包确认。

## 2026-12-20 设置 config.yaml 点取消后节点信息显示在页面上
- 现象：设置里点开内核配置文件 config.yaml，再点取消，节点信息直接显示在设置页上。
- 根因两层：①前端 call() 把所有接口返回的字符串一律当提示消息 msg 显示，get-kernel-config 返回的 config 全文被打到设置页顶部绿字里（get-sub-profile 订阅原文、get-sub-url 订阅链接同病）；②get-kernel-config 返回的是 buildConfig() 完整生成配置，含 proxies 全部节点服务器/UUID/密码，编辑器里明文全显。
- 修复：call() 对 get-* 读取接口不设 msg；get-kernel-config 只返回基础设施项（剔除 proxies/proxy-groups/rules/proxy-providers/rule-providers/secret，头部注释说明节点由订阅生成不显示），save-kernel-config 同步剔除这些键不存凭据；取消/点遮罩关闭时清空 editorText 与残留 msg，保存成功同样清空文本；打开编辑器先取文本再显示，不闪上一份内容。
- 验证：node --check + vite build 通过；Electron 离屏 mock 复现旧 bug（取消后设置页顶部整段 config 绿字）后修复重拍 settings-kernel-config-1120.png（编辑器只有基础设施项、无 proxies/uuid/password）与 settings-after-cancel-1120.png（取消后页面干净，DOM 检查 editor 不存在、body 无 proxies:/uuid）。真机待打包确认。

## 2026-12-20 首页节点不知属哪组 / 出口IP刷新像假的 / 协议点不动 / 改名畅行
- 现象：节点页有 AI/JHelp/全球智能/香港智能四组，首页当前节点没写属哪组；出口 IP（149 开头新加坡）点刷新没反应像假的；地图帧多余、字体大；协议点击复制没反馈，✓ 全打勾看不出订阅实际用哪种，缺 HTTP/SOCKS5。
- 根因：①首页只显示节点名，组链（PROXY→订阅组→智能组→真节点）没算没显；静态分组（内核没起时）只有全球智能、与真配置四组不一致；select-node 只认全球智能、select-proxy 选智能组不持久化，重启会丢。②loadIpInfo 失败 catch 静默吞掉、旧 IP 留着装没事，首页 msg 又被隐藏，点了像没点；只查 ip-api 一站、无防缓存。③复制走渲染进程 navigator.clipboard，file:// 下静默失败，且成功提示 msg 在首页不显示；协议卡只显内核支持、没显订阅实际构成。
- 修复：首页所属组链 pill + 策略组行同链；下拉加香港智能/AI专用，select-node 三智能组通用、select-proxy 持久化、applySelection 支持智能组为 PROXY 目标、staticProxies 与 buildConfig 同构（智能组 now 不编造）；出口 IP 删地图、字体改小、刷新 loading/失败原因/经哪条链/更新时间，三站兜底+时间戳+竞态序号；协议卡显示订阅实际节点数/当前高亮、补 HTTP/SOCKS5（模板喂内核 -t 通过），复制改主进程 clipboard IPC + 卡内「✓ 已复制」反馈。App 改名「畅行」、图标青绿到紫渐变节点路线（generate-icon.mjs 同步改，打包不覆盖回旧图），userData 钉旧目录防改名丢订阅。
- 验证：node --check + vite build 通过；http/socks5 模板配置内核 -t 成功；Electron 离屏 mock 截图 home-group-ip-proto-1120.png，DOM 核对组链 JHelp › 全球智能 › 美国洛杉矶 01、品牌畅行、无地图、协议订阅 3 种/支持 10 种各计数，点击 VLESS 复制到模板且卡内反馈，点刷新出口 IP 由 149.28.10.20 变 45.76.30.40 并显示经链与更新时间。真机待打包确认（新 App 名畅行.app）。

## 2026-12-20 App 名不要中文
- 问题：App 名「畅行」是中文，用户要求英文名。
- 修复：改名 ChangXing（productName、窗口标题、index 标题、左上角品牌、description），打包产物 ChangXing.app；userData 钉旧目录防丢订阅/设置，进程跳过表加入 ChangXing。

## 2026-12-20 App 改名 ClashData
- 问题：用户不要 ChangXing，要求改名 ClashData。
- 修复：productName、窗口标题、index 标题、左上角品牌、description、图标生成脚本注释改为 ClashData，打包产物 ClashData.app；userData 钉旧目录防丢订阅/设置，进程跳过表加入 ClashData，旧名保留匹配。

## 2026-12-20 ClashData 图标重新设计
- 问题：旧图标不好看且打包脚本会重新生成覆盖。
- 修复：新图标 C 形数据路线+节点（深青绿到紫渐变，非纯蓝），build/icon.png 1024x1024，左上角品牌同步；generate-icon.mjs 只校验保留设计图，缺失报错。

## 2026-12-20 紧急：订阅丢失 / 绿色横幅各页显示 / 内核配置只剩两行
- 现象：打包 ClashData 后订阅没了；没订阅还能点打开系统代理，日志里没错误；绿色「正在打开系统代理」在节点/订阅/规则/日志/设置页都显示；内核配置文件点开只剩两行。
- 根因：①改名时把 userData 误钉到 appData/代理上网，原数据目录其实是 appData/proxy-app（state 在 proxy-app/proxy-app/state.json），新目录空 state 覆盖了视野，订阅原文还在旧目录没被删。②toggle 先设绿色 msg 再调主进程，失败只设 err 不清 msg，msg 又只在非首页显示，所以各页挂着「正在打开」；无订阅错误没落盘。③get-kernel-config 靠 buildConfig() 剔除节点项，没订阅时 buildConfig 抛错，catch 只回 {mixed-port, mode} 两行。
- 修复：启动扫五个用过的 userData 目录合并有订阅的 state 回原目录 proxy-app 并钉住，恢复写日志；requireSubscription() 在 startAll/TUN 前拦截无订阅并 pushLog level=error，打开软件无订阅、打开系统代理失败都写错误日志，界面无订阅点开关直接报错跳订阅页；msg 横幅只首页显示、切页清除、失败清除；抽 infraConfig() 独立生成完整基础设施项，没订阅也全显。
- 验证：node --check + vite build 通过；临时 HOME 模拟旧目录有订阅+误钉目录为空，真实 Electron 启动恢复合并（日志「订阅已从旧数据目录恢复合并」）且内核用恢复的订阅启动；无订阅真实启动 core.log 有 level=error 行。离屏截图 sub-no-banner-1120.png（订阅页无绿色横幅、JHelp 卡在）、settings-kernel-full-1120.png（编辑器 95 行含 tun/sniffer/dns/mixed-port 44617）。真机待打包确认订阅自动回来。

## 2026-12-20 代理 IP 显示新加坡而节点美国 / 延迟配色 / 白底 WiFi 图标
- 现象：当前节点美国，首页 IP 却显示新加坡 IPv4；用户要求只写「代理 IP」、显示美国节点 IP。延迟配色要绿蓝三档明显、300 以上浅色、500 以上折叠不展示。图标要白底 WiFi logo。
- 根因：①代理 IP 查询经混合端口 44617 过规则进 PROXY 组——直连模式下规则失效、全局模式走 GLOBAL 组（可能指向别的组/节点）、内部域名规则被删改时，查询出口与当前显示节点不是同一条链。②三站兜底只取首个成功（ip-api），单站归属地数据库把该 IP 写成新加坡就直接显示，不交叉核对。③切节点后旧 IP 留在页面上直到下次查询成功，智能组自动切换不触发重查。
- 修复：新增 ip-check 专用 listener（127.0.0.1:44618 起探活、proxy: PROXY 强制当前组链、绕过规则/模式、只绑本机、覆写不能弄丢、没监听自动热更新重试）；三站并行多数一致定国家/城市/ISP；查询前后核对组链、期间切节点作废重查；切节点/节点变化清旧 IP 立即重查；卡片改名「代理 IP」删出口 pill，IPv4/IPv6 按实际地址显示。延迟三档：≤100 绿、101–300 蓝、>300 浅黄，>500 折叠（当前节点除外，测试包含、恢复回来）。图标白底 WiFi（build/icon.png + 品牌 SVG 同步）。
- 验证：打包 mihomo 实测 listener 强制 dial PROXY（直连模式下把 PROXY 切到死节点，专用入口失败、混合端口直连仍通）；Electron 真启动假订阅（美国节点 http 代理，三站中 ip-api 故意返回 Singapore、另两站 US，模式设直连）首页显示 45.76.30.40 Los Angeles, United States、3站一致、经 JHelp › 美国洛杉矶 01，core.log 有代理IP记录；节点页假延迟 1/85ms 绿、257/295ms 蓝、385ms 浅黄、650ms 已折叠 1 个，计算样式核对。截图 home-proxy-ip-1120.png / nodes-delay-colors-1120.png。真机待打包确认真实订阅美国节点 IP。

## 2026-12-20 图标绿紫不好看 / 延迟 300 内全深蓝
- 现象：GoWiFi 图绿+紫配色不好看，桌面还是 C 图标、与左上角不一致；延迟 101–300 全深蓝底白字，196ms 蓝不明显，用户要求 100 内绿三色、200 内蓝三色、200 以上换其他色。
- 修复：GoWiFi 原图裁切为方形图标并把紫色相位压缩到蓝色（绿→蓝渐变），build/icon.png 与左上角品牌 img 同图；delayClass 改 g1/g2/g3（≤33/66/100）+b1/b2/b3（≤133/166/200）+>200 橙色，hover 同步。

## 2026-12-20 代理 IP 信息太多
- 问题：代理 IP 卡显示 ISP/时区/ASN/本地IP/经链/站数/更新时间，用户只要 IP 和地点。
- 修复：只留 IP+IPv4/IPv6、英文城市国家、中文翻译行（常用城市/国家词典，未知不编造）。

## 2026-12-20 延迟配色太深
- 现象：延迟徽章用深绿/深蓝/橙底白字，用户要求浅色调：200 内绿色、300 内蓝色、300 以上随便浅色。
- 修复：delayClass 改 ≤66/133/200 绿三档（浅绿/青绿/葱绿浅底深字）、≤233/266/300 浅蓝三档、>300 浅黄、Timeout 浅红；首页延迟数字与 hover 同步浅色。

## 2026-12-20 代理 IP 查回 IPv6 / 下拉显示 Timeout 节点
- 现象：美国节点代理 IP 显示 2610:... IPv6 地址，用户只要机房 IPv4；切换节点下拉里有 Timeout 节点。
- 根因：三查询站之一 ipapi.co 是双栈域名（有 AAAA），节点服务器优先 IPv6 出口查回 IPv6；另两站 ip-api/ipinfo 只有 A 记录。下拉只折叠连续 3 次 Timeout/>500ms，单次 Timeout 仍显示。
- 修复：查询站改 ip-api/ipinfo/api.ipify.org（DoH 核对均无 AAAA），结果过滤只留 IPv4；卡片加服务商行（AS+名称去重拼接）。下拉 allNodes 额外过滤测过 Timeout 的节点（delays 记 0 或 timeoutCounts>0，当前节点除外），节点页测试仍包含、测通回来。界面热更新：优先加载桌面源码 renderer-dist 并监听变化自动 reload，改界面不用打包（main.js 改动仍需打包）。

## 2026-12-21 节点服务器地址/加密/UUID 显示为空
- 现象：首页当前节点卡「加密」「UUID」为空，用户问服务器地址是啥。
- 根因：界面固定显示加密/UUID 两行，但不是每个协议都有这两字段——VLESS/VMess/TUIC 才有 UUID，Trojan/SS/Hysteria2/AnyTLS 用密码、WireGuard 用私钥；加密字段 cipher 也只有 SS/VMess 等有，VLESS 靠 Reality/TLS、Trojan/Hysteria2 靠 TLS，订阅里没写 cipher 就显示空。服务器地址是订阅里写的节点服务器域名/IP（连接目标），不是出口 IP。
- 修复：node-detail 按协议回真实加密方式（Reality/Vision/cipher/TLS/Noise）和凭据类型（UUID 掩码/密码已设置/私钥已设置，原文不回），组名先跟内核组链解析到真节点、名字 trim 匹配、找不到写 warning 日志；界面加密/凭据行按协议显示，旧主进程没回新字段时界面自己按 type/tls 推——热更新 renderer-dist 即可生效不用打包。loadNodeDetail 查失败保留上次详情不闪空。
- 验证：node --check + vite build 通过；Electron 离屏 mock（Trojan 节点、旧主进程返回形状）首页显示服务器地址 la1.example.com、加密 TLS、密码 已设置（不显示），截图 home-node-detail-1120.png。真机热更新后待确认。

## 2026-12-21 订阅页配置文件说明段落删除
- 用户要求删订阅页底部配置文件格式/路径说明段落，右键编辑配置文件功能保留。热更新 renderer-dist 同步。

- 2026-12-21：用户不喜欢刷新用的反向箭头字符 ↻，全界面替换为顺时针 SVG 图标，代理 IP 查询中带旋转动画；vite build 通过，热更新同步。

## 2026-12-21 点 X 关闭后 Dock 图标无法重开
- 现象：点窗口 X 关闭后图标还在 Dock，点图标打不开，必须先退出 App 才能再开。
- 根因：window-all-closed 在 darwin 不退出（设计如此，内核常驻），但窗口只在 app.whenReady 里创建一次，没有 app.on(activate) 处理；窗口 closed 后 win=null，点 Dock 触发 activate 无人响应。
- 修复：抽 createWindow() 复用（存在则 restore/show/focus，不存在则新建+热更新加载逻辑），whenReady 与 activate 都走它；quitting 时不重建，避免退出途中复活窗口。热更新监听只在 whenReady 注册一次，checkHot 引用当前 win，重建窗口后仍生效、不重复注册。
- 验证：node --check main.js 通过。真机需打包后点 X 再点 Dock 确认重开。

- 2026-12-21 构建目录防递归膨胀（全 App 统一）：vite（界面构建，类似 webpack 的打包器）输出只用 `renderer-dist/`，electron-builder（把 Electron 打成 .app/.dmg）输出只用 `release/`，`build.files` 只收 `renderer-dist/**` 并明确排除 `!dist/**`、`!release/**`。原理：两者若同用 `dist/` 且 files 含 `dist/**`，builder 生成 `dist/mac-arm64/*.app` 的同时会把这个半成品 .app 当普通文件塞进 app.asar，下一轮再把上一轮的塞进去，体积滚雪球（摄像头实测 asar 268MB），还会损坏 preload/main。打包命令相应改为 `cp -R release/mac*/*.app ~/Desktop/`。旧 `dist/` 只是历史打包产物，不再使用，可移废纸篓。

- 2026-12-21 节点协议卡从首页移到节点页顶部，首页底部四卡改三卡；vite build 通过，界面热更新生效。

- 2026-12-21 首页代理模式卡冗余介绍删除：用户明确不要当前模式提示、分流规则、策略组和「规则模式下…」等介绍，只需规则/全局/直连三选一。已删对应模板、modeName/modeDesc 计算属性和无用 CSS，modeTiles 简化为两字段；vite build 通过，热更新同步。

- 2026-12-21 端口监听卡从首页移到设置页，首页底部三卡改两卡；vite build 通过，热更新同步。

- 2026-12-21 首页冗余统计删除：用户明确不要实时流量图、下载/上传速度、连接数和延迟下方波形/峰值等数据统计，页面简化。已删对应模板、无用 traffic 监听/历史/峰值代码与 CSS，当前节点网格改为信息+延迟两列；vite build 通过，热更新同步。

- 2026-12-21 服务器地址显示主域名：用户不要看随机子域名前缀，界面只显主域名（IP 原样），vite build 通过，热更新同步。

- 2026-12-21 首页延迟大框删除：用户要求延迟直接写在节点名后面（如美国硅谷 08 后跟 2xxms，数字随测速变化、带颜色），不要单独延迟框；切换节点列表显示速度最快前五个并带延迟颜色。已删 p-metric 大框及样式，节点名后加可点击延迟徽章（delayClass 浅色分档），下拉 allNodes 改 fastestNodes（已测速按延迟升序取 5，当前节点不在其中补后，未测速标「未测」不假报 Timeout）；vite build 通过，热更新同步。

- 2026-12-21 窗口缩小菜单换行：menu-text 未设 nowrap 且无窄窗断点；已加 nowrap + 1050/900px 断点。密码只显「已设置」用户看不到，改圆点+眼睛切换。

- 2026-12-21 首页四行凭证换最快五节点：用户明确服务器地址/端口/加密/密码在首页对他没意义、只能看，要求换成节点展示显示最快五个。已删四行及凭据读取（loadCredRaw/眼睛显示）、主域名计算等无用代码，新增 homeFastestNodes（已测速升序取 5，未测标「未测」）列表，点击切换、当前高亮标「当前」；未开启提示文案同步去掉「已选节点配置（订阅原文）」。vite build 通过，热更新同步。

- 2026-12-21 最快五没有美国节点：首页/下拉按延迟升序取前五，香港日本快全占满，美国节点 200ms+ 进不来，用户访问美国 AI 工具需要美国 IP。修复 fastestFive()：前五无美国时以最快美国节点（未测速也算）顶掉第 5 个，首页列表与下拉共用；逻辑模拟验证（港日新台韩前五+美国硅谷 230ms → 第五换美国硅谷）。切换中断核查：select-node/select-proxy 只 PUT 选择器，不重启内核/不断连接，现有连接走旧节点、新请求走新节点。vite build 通过，热更新同步。

- 2026-12-21 首页最快五误点切换：列表做成可点击按钮，用户点一下就切换 IP、现有连接断开，与「只看最快五（含美国）」的意图不符。修复：首页列表 button 改 div、删 @click/title，cursor:default 且 hover 不变色，当前高亮保留；切换入口只留上方「切换节点」下拉。vite build 通过，热更新同步。

- 2026-12-21 切换节点明显断开感：主进程核查无 DELETE /connections、无 stopCore、无 setSystemProxy，切换仅 PUT /proxies 选择器。根因是界面 selectNodeHome/selectGroup/select 先 ipInfo=null、busy=true，代理 IP 闪空白、按钮禁用像断开，且新节点未预热首次请求要现建连。修复 seamlessSwitch()：先 delay 预热新节点（竞速 1.8s 超时照常切）、不设 busy、不清旧 IP、状态「切换中…」、节点名/IP key 淡入动画；refresh 节点变化也不再清 IP。vite build 通过，热更新同步。

- 2026-12-21 首页右上角切换节点下拉删除：用户要求删掉、测速保留，并问测速是否定时自动刷新。已删下拉模板/nodeMenuOpen/pickHomeNode/fastestNodes/selectNodeHome/selectGroup 及 p-switch/p-node-menu CSS，产物无「切换节点」文案。周期核查：testCurrentNode 仅点击触发（手动，test… 至少显示 1 秒），无定时器自动测当前节点；onMounted 定时器为 refresh 3 秒（读 state/proxies history 延迟）、loadNetwork 5 秒、loadIpInfo 30 秒；内核智能组 url-test interval:300（5 分钟）自动测速。vite build 通过，热更新同步。

- 2026-12-21 首页冗余信息：最快五标题含美国、所属组行无意义且占空间。改自动选择展示、删所属组行与美国标记、缩小节点框，热更新。

- 2026-12-21 首页当前节点框过大/断开按钮占位：根因 p-top-grid align-items:stretch 把左卡撑到与右列等高，底部文字按钮又占一行。修复：align-items:start、卡片紧凑化、断开改顶部圆形电源开关（渐变+光晕动画区分开关）。自动选择下拉初版被 .p-node-grid overflow:hidden 裁掉看不见，改 overflow:visible 后截图确认 10 个节点完整显示（200ms 内 9 个 + 210ms 补满）。vite build 通过，热更新同步。
- 2026-12-21 顶部整行只放 logo 浪费高度：品牌移入左侧菜单栏列、删 p-topbar，内容上挪一整行；截图确认。
- 2026-12-21 首页开关与当前节点挤在一起、左下空隙：电源钮 44px 塞在当前节点卡头里不好点；p-top-grid 两列等高行使底部代理 IP 卡被推到右列（网络+模式）高度之下，左列节点卡下空 30–50px。修复：开关移出卡片、首页顶部居中放大 84px（状态文字在下），当前节点下移；布局改 p-home-cols 两列各自纵向堆叠（左：当前节点→代理 IP 紧贴 8px；右：网络→模式→内核），空隙消除。Electron 离屏 mock 截图核对：电源中心与内容区中心重合（636px），节点卡底 349px、代理 IP 顶 357px。vite build 通过，热更新同步。
- 2026-12-21 首页圆形电源按钮太丑且占空间，用户要求删除：移除 p-power-hero 模板与全部 p-power CSS，连接只用系统代理开关；两列交换为左网络设置+代理模式+内核、右当前节点+代理 IP（grid order + 列宽对调，窄窗单列仍网络在前）。截图核对无电源钮、标题坐标左/右正确。
- 自动选择按钮太小难点击：改整行大按钮+整宽下拉+大行高；下拉入场动画 fill both 在离屏/节流时 opacity 卡 0 看不见，已去掉动画保底可见（2026-12-21）。
- 2026-12-21 首页网络设置冗余行与底部空位：用户不要允许局域网连接/DNS 设置，删后代理模式上移；底部放下行实时流量图（上行无用不显示），MB/s、近60秒、所有连接合计。主进程原本每秒推 traffic（/connections downloadTotal 差分），界面此前删过监听，现重新监听只取 down。截图 mock 验证当前 16.38 MB/s、峰值 20.20 MB/s、曲线正常；vite build 通过，热更新同步。

- 2026-12-21 设置菜单贴底：根因 nav flex:1 把单独的 p-side-set 按钮推到最底；改把 settings 并入 menus 数组（日志后），删单独按钮，设置紧跟日志显示。

- 2026-12-21 图标字形不一致：菜单/卡头/按钮全是 Unicode 字形（▦▤◎☰▥⚙⌁▣≋⧉⌘⎘✕＋▾▸⠿），各平台字体渲染粗细大小不一、TUN 还是文字。修复：统一 Icon 组件内联 SVG（24 viewBox、stroke currentColor、1.8 线宽、圆头圆角），27 处替换 + 刷新图标线宽 2.2→1.8 统一；产物 grep 旧字形 0 残留；品牌 Go+WiFi logo 保留。截图 home/nodes/sub/settings-icons-svg-1120.png 核对。
- 2026-12-21 定时器/监听无清理：onMounted 3 个 setInterval + document click + traffic 监听不存句柄、无 onUnmounted，热更新重挂载叠加多份定时器（刷新/IP 查询成倍）。修复：句柄保存 + onUnmounted 清理；traffic 因 preload 未暴露 off 用 disposed 守卫。窗口隐藏时定时器跳过，省无谓刷新。
- 2026-12-21 静默 catch：粘贴（订阅/编辑器）、规则/日志读取、localStorage 写、全部更新逐个失败原来 catch{} 无提示，用户点了像没反应。修复：界面 err 提示/console/成功失败计数；走 call() 的 catch 本来会显示错误，核查保留。
- 2026-12-21 refresh 每 3 秒全量赋值：groups/subs/delays 每轮换新数组触发全量重渲染与排序，version 每轮多问一次，loadNetwork 被 refresh 与 5 秒定时器重复触发，refresh 还可能与手动操作并发。修复：签名比对无变化不赋值、version 缓存、loadNetwork 去重、refresh 合并排队补跑一次、下行历史原地 push/shift。
- 2026-12-21 主进程 core.log 无轮转 + 流量轮询静默失败：内存日志限 500 条但落盘文件只追加无限涨；/connections 轮询失败 catch{} 看不见。修复（main.js，需打包一次）：每 500 行查大小超 5MB 轮转 core.log.1；轮询失败只记一次警告、恢复清标记。node --check 通过；打包命令见 README 本日条目。
- 2026-12-21 节点页 Timeout 展示太乱：原来连续 3 次 Timeout 或 >500ms 才折叠，且折叠栏还能展开看一堆 Timeout，用户要求连不通直接不显示。修复：visibleNodes 过滤 isTimeoutNode（测过且无延迟，1 次即隐藏）+ >500ms，删折叠栏模板/CSS/foldOpen/foldedNodes；testing 中的节点例外，手动全部/分组测试时临时显示一起测，测通回来、仍超时继续隐藏；usableCount 改按 visibleNodes 计。另修 refresh 读内核 history 时 delay=0（测过连不通）原来被 `if (d && ...)` 忽略、Timeout 节点因此一直显示，现 history 有记录就写入（0 也记）。未测节点徽章改「未测」浅蓝，不再标 Timeout。vite build 通过，热更新同步。
- 2026-12-21 订阅像没了 + Cannot read invoke undefined：state.json 仍在（17870B），core.log 到 18:07 仍是订阅1/美国硅谷8 代理IP 查询，订阅没丢；根因是热更新/运行中替换 .app 后 preload 没挂上，window.api 为 undefined，refresh 读不到 state 界面就空。修复：界面 apiInvoke 统一守卫并给明确恢复提示；主进程优先桌面源码 preload、preload-error 落日志、did-finish-load 检查 window.api 缺失自动重载一次。界面热更新，主进程需打包。
- 2026-12-21 字体太小：左菜单 14px、正文 12.5–13px 偏小。统一放大字号阶梯（菜单 16.5px/侧栏 172px、正文 15px、卡头/节点 16.5px），窄窗同步放大不换行；截图 home-font-big-1120.png 核对一屏布局。
- 2026-12-21 美国节点没国旗+名字像没显示全：根因是列表只显示订阅原名，国旗是原名自带的，美国原名没带就没有；名字 CSS nowrap+ellipsis 长名被截。修复：flagOf/cleanNodeName/nodeLabel 统一补国旗去重，节点名改换行不截断+title 全名。vite build 通过，热更新同步。
- 2026-12-21 TUN/系统代理图标语义不清：TUN 是虚拟网卡却画隧道拱门，系统代理画盾牌对勾用户看不懂。修复：新增 sysProxy（显示器+右向转发箭头+地球）与 nic（网卡板+芯片+网口+金手指）内联 SVG，删 shield/tunnel；p-net-icon 放大到 38px、图标 27px。初版细节太挤截图看不清，简化线条后重截确认。vite build 通过，热更新同步。

- 2026-12-21 全字体放大误伤首页致布局乱：首页字号恢复原样，只放大菜单栏照 Verge 比例。

- 2026-12-21 首页图标冗余：删网络设置卡头与全部设置，系统代理/TUN/代理模式前图标全删。

- 2026-12-21 英国/美国硅谷节点名显示 � 黑菱形问号：根因 fetchText 逐分片 buf+=c 隐式 UTF-8 解码，分片切开多字节国旗/汉字产生 U+FFFD，存进订阅 raw 后一直显示；api/proxyGet 同写法、内核日志 String(d) 同风险。修复：三处改 Buffer.concat 后整包解码，core stdout/stderr setEncoding('utf8')；界面 displayNode 清 � 兜底旧数据。单测：任意切分点 concat 解码与原文一致，旧写法复现 ��。vite build 通过、node --check 通过；界面热更新，主进程需打包一次后刷新订阅清旧名。
- 2026-12-21 首页下行流量大图占整行浪费空间、菜单栏下半截空着：删首页 p-traffic-card 整行，改菜单栏设置下方 p-side-traffic 小卡（nav 不再 flex:1 撑满，流量卡紧跟设置）；数据仍主进程每秒 traffic 下行差分，当前/峰值 MB/s + 近60秒曲线。截图 DOM 核对设置底 428px、流量卡顶 447px，首页无下行流量卡；vite build 通过，热更新同步。
- 2026-12-21 首页底部大片空白：下行流量大图移走后首页内容只占上半截（align-items:start、卡片自然高度）。修复：page-body:has(>.p-home) 改 flex 纵向，p-home/p-home-cols flex:1 拉满，两列 stretch 等高，卡片 flex 比例分高、卡内 justify-content:space-evenly 均分行距；≤900px 单列时全部恢复自然高度避免挤压。截图 home-fill-1120.png 核对底部填满，vite build 通过，热更新同步。

- 2026-12-21 首页顶部绿色提示句（内核已在运行；系统代理已开启；终端环境变量已注入）开关每次都弹、占地方：删首页 msg 横幅元素，toggle/toggleTun 不再写进行中提示，call() 对 toggle/tun 通道不把主进程返回串写进 msg。err 红字保留（无订阅/真失败仍要看得见）。vite build 验证，热更新同步。
- 2026-12-21 代理IP定时刷新多余：原来每 30 秒自动查一次代理IP，用户要求只在切换节点时更新。修复：删 ipTimer 定时器及卸载清理引用；保留打开首查（不然空白）、doRefresh 检测 currentNode 变化时查、seamlessSwitch 后查、手动刷新按钮。vite build 验证，热更新同步。

- 2026-12-21 全量单元测试+性能优化+bug修复：新增 tests/unit.test.cjs（node:test，mock Electron 加载真 main.js，51 用例全过，npm test）。修：settings 改端口引用 migrateState 局部 AVOID_PORTS 必崩（hoist 全局+validatePort 范围/常用端口校验，save-kernel-config 同步拦截）；buildConfig 坏订阅 YAML 未捕获拖垮全部（parseSubscription 缓存+跳过）；同名节点加 #2 后缀防内核拒配置；订阅名与智能组冲突导入/重命名/迁移三处拦截；fetchText 30 秒超时；proxyGet 重定向上限 5；startCore 启动超时清 core 标记可重试；TUN 授权取消回滚 state.tun；删光订阅关 TUN；mode/DNS 校验；rename selectedNode 前缀跟随；rules-info 小写目标 payload 错位；watchdog 内核死后自动拉起；reorder 未知 id。性能：订阅解析缓存、规则表缓存、日志异步串行落盘（原每行 mkdirSync+appendFileSync）、系统代理/网卡查询并行、delayAll 并发封顶 48、日志页只读尾部 1MB、TUN 学习封顶+3 秒防抖、界面规则统计 15 秒一刷/节点详情换节点才查/visibleByGroup computed 查表/国旗标签缓存/排序预计算。基准：300 节点 buildRuleEntries 0.005ms、buildConfig 0.6ms。技术栈/架构/思想文档 ARCHITECTURE.md（同 your_files/ClashData技术栈与架构.md）。界面热更新，主进程需打包一次。
- 2026-12-21 菜单栏流量卡只显示下行速度、看不到下载了多少：标题改「下载流量」+累计大小（主进程 traffic 本就带 downTotal，界面此前没接，现存 downTotal 并格式化），当前/峰值速度保留在曲线下，底部新增日期时间行（1 秒 clockTimer，onUnmounted 清理防热更新叠加）。vite build 通过，产物无「下行流量」文案，热更新同步。
- 2026-12-21 代理IP像还在定时刷新（用户复报）：查真机 core.log，30 秒 ipTimer 删除后确已无定时查询（19:13:39 热更新后只有挂载查询、无 30 秒跟随），但每次热更新重挂载查两遍（doRefresh 节点变化触发 + onMounted refresh().then 再调，seamlessSwitch 同理），并发同步多次热更新连着查、看起来像定时刷新。修复：loadIpInfo 同节点去重（正在查/已查过不重复，手动刷新强制）；节点+IP 结果缓存 localStorage，热更新重挂载同节点恢复缓存不查，节点真变才查。vite build 通过，热更新同步并以 core.log 复查。
- 2026-12-21 下载流量每日统计：原流量卡只显内核累计（重启归零、无每日账），移订阅页并加主进程记账。坑：差分必须归上一样本时段，跨午夜那一秒才不串到次日；已结算时段的迟到样本（睡眠/停轮询）归当前时段，不能改已写日志的账；账本与 state.json 分开存，避免每分钟保存重写订阅原文；只结算真有记录的小时/日期，App 没开不编造 0。单元测试覆盖跨小时/跨午夜/开机补算/内核归零，52/52 通过。
- 2026-12-21 订阅页流量大卡太挤：六行 div 占掉订阅卡上方一大块。改一行 flex 条带（nowrap，窄窗逐个藏累计/峰值/时间防溢出），删曲线图，日志完整路径改悬停提示；条带内数值去空格紧凑显示。traffic.log 大小此前不显示，现固定 MB 两位小数、打开读一次+每小时整点更新（clockTimer 每秒只比对小时键，整点才 fetch 文件字节数；主进程快照带 logSize 兜底）。截图 DOM 核对 scrollWidth≤clientWidth 才算不挤。
- 2026-12-21 订阅页一行改错对象：用户说「订阅布局挤、按一行显示」指订阅1 卡片，上一版误把下载流量大卡压成一行条带。修复：流量恢复原大卡（四格统计+曲线+当前/峰值+日志路径/大小+日期时间），订阅卡改一行 flex（sub-head/sub-line display:contents 摊平，进度条 flex 伸缩，刷新靠右，窄窗藏协议行）。另默认数据原来显示「—」，改显示 0（fmtBytes 空/0 返回 '0'，traffic.log 大小空返回 0.00 MB），产物 grep 破折号 0 残留。截图 sub-card-oneline-1120.png DOM 核对无溢出，热更新同步。
- 2026-12-21 订阅卡一行显示仍挤：用户明确数据要分行写（来自/更新时间/已使用总量/到期时间各一行），不是把所有数据摊成一行。修复：删 sub-card 一行 flex/display:contents，改 sub-data 四行；链接走 get-sub-url（sanitizeSub 仍剥 url，不改主进程）；fmt 改 fmtGB（9.36GB/300GB 格式、0 显 0GB），单测同步更新。截图 sub-card-rows-1120.png 核对，热更新同步。
- 2026-12-21 代理IP卡显示「查询失败：HTTP 502（上面是上次结果）」+ 节点动不动自动切：根因两处——loadIpInfo 失败把 ipErr 打到卡上；全球智能是 url-test 组（tolerance 50、interval 300），内核每 5 分钟只要别的美国节点快 50ms 就自动换，IP 跟着变、代理IP跟着查，查失败又弹提示。修复：删 ipErr 提示行与状态，失败只记日志保留上次结果；全球智能改 select（美国+香港，自引用环已排除），界面 autoSwitchTarget 迟滞判定（美国≤300 不动、>300/Timeout 换≤300 美国、美国全挂换香港、香港时美国≤200 切回、未测不切、60 秒冷却、只管全球智能链且组类型 Selector 时才动，手动节点不碰）。单测覆盖迟滞八种情形，52/52 通过，vite build 通过。界面热更新，主进程组类型需打包一次。

- 2026-12-21 流量日志行文字冗余（路径+traffic.log+大小）：只留 `traffic.log 大小`，路径改悬停提示。
- 2026-12-21 traffic.log 只能看大小、看不了内容：订阅页流量行加「打开日志」按钮，onclick 复用配置代码编辑器弹窗只读打开（editor='traffic-log'，隐藏粘贴/格式化/保存，留刷新/最大化/关闭）；highlightLog 先转义再按日期/[标签]/数字单位/关键词上色防注入；编辑器改 nowrap + 滚动同步行号/高亮（原 pre-wrap 长行换行会让行号错位、滚动高亮不动）；文件不存在/未生成时打开空编辑器不报错。截图 sub-open-log-1120.png DOM 核对行号 1-5、高亮 span、readonly=true，热更新同步。
- 2026-12-21 traffic.log 打开日志只读不让改不让保存：去掉 readonly 与按钮隐藏，saveEditor 加 traffic-log 分支调 save-traffic-log IPC（主进程 mkdir+writeFileSync 写回 trafficLogFile、回 size）；旧主进程无此 handler 时界面明说打包一次，不假报保存。

## 2026-12-21 改名 VueMiMo 猫图标
- ClashData→VueMiMo，Go+WiFi 图标→猫图标；USERDATA_NAMES 增加 VueMiMo 并保留旧名扫描，订阅恢复不受影响。

- 2026-12-21 工程改名 VueClashMimo：VueMiMo→VueClashMimo（productName/标题/品牌），USERDATA_NAMES 增加 VueClashMimo 并保留全部旧名扫描，内部数据目录不变，订阅不丢。

- 2026-12-21 桌面源码文件夹 proxy-app 改名 VueClashMimo：main.js 热更新/preload 路径改认 ~/Desktop/VueClashMimo（旧 proxy-app 兜底），README/ARCHITECTURE 打包命令同步新路径；改名后运行中旧 App 热更新失效，打包一次新版后恢复。

## 2026-12-21 cat.png 缺失打包失败
- 现象：真机 `npm run pack` 报 `Could not resolve "./cat.png" from "src/App.vue"`。
- 根源：改名 VueClashMimo 同步桌面时只同步了文本文件，漏了二进制 `src/cat.png`（29896B）；桌面 `build/icon.png` 还是旧 Go+WiFi 图（265141B），不是猫图标。
- 修复：补同步 `src/cat.png` 29896B、`build/icon.png` 171038B（1024 猫图标）到 `~/Desktop/VueClashMimo/`；VM `vite build` 通过（产物含 cat png），单测 53/53。教训：同步清单必须含二进制资产，同步后回读桌面 src/build 目录核对。

- 2026-12-21 左上角品牌名 VueClashMimo 改 ClashMimo，仅界面文字，热更新同步。

- 2026-12-21 首页小窗口 div 乱版：根源是等高填满规则（flex:2.15/1.15 等 + min-height:0）在小窗口把卡片压扁、内容溢出重叠，且媒体查询里 flex:none 权重低于 nth-child 等高规则没生效。修：媒体查询用同等/更高权重选择器 flex:none!important，≤960px/≤680px 高单列自然高度滚动；主进程 minWidth/minHeight 820×560→960×640（需打包，CSS 热更新先兜底旧最小尺寸）。820×560/960×640/1120×740 截图验证无横向溢出、卡片不重叠。下载流量数字分色、波形加速度刻度与当前速度徽标。

- 2026-12-21 点 X 无动画像闪退：根源是没拦截 close，窗口直接销毁。修：darwin 拦截 close，缩小+淡出后 hide，activate 恢复 bounds/opacity；quitting 时不拦截。
- 2026-12-21 点 X 关闭动画要求热更新：主进程 close 拦截改动热更新不生效（运行中是旧主进程）。修：界面层 beforeunload 拦截 + .p-layout.closing 240ms transform/opacity 过渡，动画完 window.close()；轮询 index.html 内容区分热更新重载（变了放行），Cmd+Q keydown 放行；定时器/监听 onUnmounted 全清理。Electron xvfb 实测动画中间态与 246ms 关闭。

## 2026-12-21 品牌名变长可能超边框
- ClashMimo→ClashMimoV1 后原 42px 图标+19px 字在 210px 侧栏边框内放不下。改为图标36px/字16.5px，≤1080px 32/14.5，≤960px 28/12.5，品牌 div width:100%+overflow:hidden。Electron 实测 1120 宽 brandRight195<asideRight210，960 宽 139<148，均不溢出、文字完整。

## 2026-12-21 ClashMimoV1 真机仍溢出侧栏
- 现象：上一版 36px/16.5px、≤1080px 32/14.5 在 VM 实测不溢出，真机仍出去。根源：侧栏在 ≤1080px 先缩到 172px，品牌尺寸只勉强贴边，真机字体更宽就超。
- 修复：图标34px/字15.5px，≤1100px 28/13.5，≤960px 24/11.5，侧栏 overflow:hidden，品牌文字 flex 可缩；窗口标题同步 ClashMimoV1（无 Vue）。Electron 实测文字右界 1120宽156<210、1080宽134<172、960宽110<148，留足边距。热更新同步，不打包。

- 2026-12-21 内核占用/红框：V1 打开软件不再自动起内核（系统代理/TUN 都关时闲置零占用），关系统代理且 TUN 关时停内核释放；V2 接管系统代理时 V1 看门狗让出并停内核、不抢回；点开 V1 且系统代理原指 V2(45617) 直接接管不弹确认。首页红色错误框删除，所有错误只追加写入 V1 独立 logs/error.log（~/Library/Application Support/proxy-app/proxy-app/logs/error.log），日志页显示路径。V1/V2 工程/数据/日志/端口/localStorage 全分开，仅 V2 首次启动复制订阅 URL。

## 2026-12-21 版本号/检查更新/DMG
- 此前有版本号但界面不显示、无检查更新、DMG 产物名不带版本且无发布配置。现界面显示 v1.3.0，手动检查更新查 `guoyuan96/VueClashMimo` Releases（私有/无 Release 时 404 如实提示），DMG 配置补齐。单测补版本号比对与 404/新版/最新版判定（假 fetch）。

## 2026-12-21 V1 首页空白（mode 未声明）
- 根源：删红色错误框时插入 `watch(err, v=>logErr(v)), mode = ref('rule'), ...`，把原本 `const ... mode = ref(...)` 的 const 声明截断，变成对未声明变量赋值。模块严格模式下 setup 直接抛 `ReferenceError: mode is not defined`，整个界面不渲染、首页空白。单测只测主进程逻辑、没渲染 App.vue，所以 88/88 全过也没发现——单测过不等于界面能打开。
- 修复：`watch(err, v=>logErr(v))` 独立一行，下一行 `const mode = ref('rule'), sub = ...`。V2 同一处同修。
- 顺修热更新：main.js 不再 mtime 比桌面/包内 renderer-dist，桌面存在就优先；判变改 index.html sha1。主进程改动需打包一次，界面修复热更新即可。
- 验证：新增回归单测（禁止 watch 后逗号赋值 mode）；V1 单测 58/58；vite build 过，产物含系统代理/当前节点/检查更新；Electron 实渲染首页 DOM 文本完整、截图正常，无 console error。

## 2026-12-21 V1 首页空白详细复盘（与 V2 分开记录）
- 现象：用户 19:27 打开 V1，首页空白、不显示任何内容。不是数据丢了，也不是内核没起，是整个界面没有渲染出来。
- 怎么定位到的：先在 VM 用 Electron 真渲染修复前的构建产物，DOM 文本为空，控制台直接报 `ReferenceError: mode is not defined`。顺着 `mode` 回查 `src/App.vue` 的声明处，发现那一行变成了 `watch(err, v=>logErr(v)), mode = ref('rule'), sub = ref(null), ...`，问题就在这里。
- 「截断 const 声明」是什么意思：原来这一串变量是靠行首一个 `const` 一次声明的，形如 `const mode = ref('rule'), sub = ref(null), subs = ref([]), ...`，逗号后面每个都是新声明的变量。删首页红色错误框、改成错误只写 error.log 时，新加的 `watch(err, v=>logErr(v))` 插进了这一行，`const` 没了。没了 `const`，逗号就不再是「继续声明下一个变量」，而是 JS 的逗号运算符：整行变成一串普通表达式，先执行 watch，再给 `mode`、`sub`、`subs` 等一串从没声明过的变量赋值。
- 为什么一打开就整页空白：Vue 单文件组件编译后是 ES 模块，模块天然是严格模式。严格模式下给未声明变量赋值不许偷偷建全局变量，直接抛 `ReferenceError: mode is not defined`。这行在组件 setup 阶段执行，setup 一抛错，组件挂载中断，后面的模板根本没机会渲染，所以看到的是整页空白，不只是首页某个卡片没数据。
- 为什么构建没报错：这行语法本身合法（逗号运算符是合法写法），Vite 只做转译和打包、不执行 setup，所以 build 照样通过，产物里也确实含「系统代理」「当前节点」等文案——文案在包里，不等于运行时能跑到渲染那一步。
- 为什么单元测试没测出来：当时的单测测的是主进程逻辑（mock Electron 加载 main.js 测配置生成、规则、流量记账等）和 update-check 的纯函数比对，没有一条测试真正 import 并挂载渲染过 `App.vue`，也不查浏览器控制台报错。88/88 是五个 App 的单测总数，全过只能证明被测的逻辑函数对，证明不了界面能打开。这是测试覆盖的缺口，不是用户看错。
- 修复：`watch(err, v=>logErr(v))` 独立成一行（App.vue:389），下一行恢复 `const mode = ref('rule'), sub = ref(null), ...`（App.vue:390）。
- 防再犯：新增回归单测，禁止再出现 `watch(err...), mode =` 这种把声明写成逗号赋值的写法；以后界面改动交付前要真渲染一遍看 DOM 和控制台，不能只看 build 和单测。
- 验证（V1 本版）：单测 58/58（含新回归）；vite build 通过；Electron 实渲染修复前 DOM 为空+控制台报错、修复后首页 DOM 完整且截图正常；真机热更新后首页已恢复显示（当前节点/系统代理/TUN/代理模式/内核/代理 IP 都在，订阅数据完好）；V1 DMG 已生成（release/VueClashMimo-1.3.0-arm64.dmg）。
- 仍待打包：顺修的 main.js 热更新判定（不再 mtime 比桌面/包内 renderer-dist、桌面存在就优先、index.html sha1 判变）是主进程改动，界面修复靠热更新已生效，但这处要打包一次才进包。

## 2026-12-21 启动自检+渲染测试+全局错误弹框（V1）
- 背景：首页空白（mode 未声明）那次单测 58/58、vite build 通过，界面照样白屏——缺真渲染验证；且未捕获错误原来只写 error.log，用户对着白屏不知道错在哪。
- 新增 `scripts/render-check.cjs` + `npm run test:render`：Electron 隐藏窗（show:false、backgroundThrottling:false）真加载 `renderer-dist/index.html`，收集 console error/未捕获/加载失败/渲染进程崩溃，断言 `#app` 内含首页关键文字（ClashMimoV1/系统代理/当前节点），空白、报错或出现全局错误弹框任一即 exit 非 0；关键词只认 `#app` 内文本，弹框/源码文字不算数。跨平台：node 启动器模式下 Linux 无 DISPLAY 才用 xvfb-run 包一层，Mac/Windows（无 xvfb）直接起 Electron；无 preload 加载，接口未加载时首页骨架本就该渲染、业务错误只写 log 不弹框，正好一并验证。
- 开发中踩坑（已修）：Electron 模式 argv 含开关与脚本自身路径，第一版参数解析把 `render-check.cjs` 源码当页面加载，源码里的关键词造成假 PASS（DOM 6766 字是源码长度）；负例空白页也报 PASS 才发现。修：参数解析排除脚本自身，只认 .html 参数；关键词改只查 `#app`。修后正例 #app 文本 246 字 PASS。
- 全局错误弹框（`src/main.js` 界面入口层，热更新）：try/catch mount + Vue `errorHandler` + window `error`/`unhandledrejection` + 挂载后自检（rAF 与 300ms setTimeout 谁先到谁查、只查一次，查首页关键文字防空白），影响全局的错误直接原生 DOM 弹框显示错误信息（含堆栈截断 2000 字、关闭/重新加载按钮、textContent 写入防注入、内联样式不依赖 App CSS、已有弹框只更新不叠框），同时照旧回传 `client-error` 写 error.log；`reportError` 同错 60 秒去重不变，弹框不走该去重免被吞。普通业务错误（App.vue err/logErr，如接口未加载、查询失败）仍只写 log 不弹；图片等资源加载失败（error 事件 target 为元素）也只写 log。未改主进程 `main.js`，不需打包。
- 验证：`npm test` 58/58；`npm run build` 通过（assets/index-DtTTUr5-.js）；`npm run test:render` PASS exit 0（#app 246 字、无 console error、无弹框，证明无 preload 的业务错误没误弹）。负例均 exit 1：空白页（缺三关键词）、注入未捕获 throw（console error+弹框显示 neg-test-boom）、注入 unhandledrejection（弹框显示 neg-reject-boom）、改掉模板关键词模拟空白（自检弹框「界面没有渲染出来」）。

## 2026-12-21 订阅有节点但节点页无节点（隐藏无说明 + 测速误记 Timeout）
- 现象：订阅里有节点，节点页却一个不显示，用户不知道节点去哪了。
- 根源一（隐藏无说明）：Timeout 测一次就隐藏、>500ms 慢节点也隐藏，界面只显示「0 个可用」，不说藏了多少、为什么藏；全藏时整页像节点丢了。
- 根源二（误记 Timeout）：主进程 `delayOne` 任何失败都回 delay=0——内核没起来、端口被另一版/其他代理占用、控制口连不上时测一次，全部节点被记 Timeout 计数（localStorage 持久化）藏光；`ensureCore` 抛错又被界面 catch 吞掉，只写日志不提示。
- 根源三（隐藏时机不对）：代理关着也按历史 Timeout/慢隐藏。用户规则：系统代理/TUN 开启且测速后才隐藏，关闭时全部显示；开代理后自动测速。
- 修复：① 界面 `hidingActive=(running||tun)&&hideArmed`，hideArmed 只在本次开启后真测到结果时置 true，关代理清掉；doRefresh 判定关→开（含启动已开）自动 `testDelay('全部')`，没测成不隐藏不重试。② 节点页搜索行/组标题显示已隐藏 Timeout/慢节点数（与 visible 同源计数、跨组去重），全藏/单组全藏明说原因与重测方法。③ 主进程 `apiStatus` 带 HTTP 状态：503=节点真连不通记 0；连不上控制口/404 等回 `{error}` 不进 delays，前端不合并、不记计数、不隐藏；delay IPC 先查 44617/19090 占用，冲突/内核起不来直接回真实原因，界面节点页显示 + `pushLog level=error` 写 error.log。回包改 `{delays,failed,error}`，界面兼容旧主进程 plain map。
- 验证：新增单测 6 条（真 Timeout 记 0/404 不记、内核未起全没测成不回 0、端口占用报冲突、内核起不来报原因、隐藏文案/归一、隐藏条件开/关/TUN/未测四态），共 64/64；vite build 过（assets/index-BJ2WGK7N.js）；render-check PASS；Electron mock 真渲染：关代理历史 Timeout+800ms 节点全显示，开代理自动测速后隐藏并显示计数，无 console error。
- 待打包：主进程测速区分需打包一次进包；界面部分热更新先行。真机未验证（VM 无 ~/Desktop，桌面同步待父级执行：assets 先、index.html 最后、旧 assets 进回收站）。

- 2026-12-21 V1 数据目录 proxy-app/proxy-app 双层：用户问日志目录为何不在自己目录。根源：最初工程名 proxy-app，Electron userData=appData/proxy-app，代码 dataDir 又拼一层 proxy-app；改名多次（代理上网/畅行/ChangXing/ClashData/VueMiMo/VueClashMimo）后为防订阅丢失把 userData 钉死旧名，双层与旧名一直保留。修复：统一 `~/Library/Application Support/VueClashMimo/` 单层（userData=dataDir），启动一次性迁移旧目录订阅（合并去重、新目录已有为底）/traffic-stats/logs（缺失复制、两边都有旧的追加合并）/mihomo/Local+Session Storage，标记文件只迁一次防删订阅复活，旧目录保留不删；界面日志兜底路径、package.json name 同步。验证：单测 67/67（迁移新增 3 条）、vite build、render-check PASS。待打包一次（主进程）+真机首开核对订阅/节点/日志/账本数量；桌面同步待父级（main.js/package.json/tests/README/BUG_LOG/src/App.vue + renderer-dist assets 先、index.html 最后）。

## 2026-12-21 日志看不懂/时间不像最新
- 现象：用户不知道错误提示在哪、日志时间不像最新、core.log 全级别混、traffic 时间不对。
- 根因：日志页默认旧在上新在下；界面没标注 core/error/traffic 分工；traffic.log 每小时整点才追加上一小时，文件时间必然滞后且界面没说明。
- 修复：默认最新在上（按钮显示当前排序）；日志页三行分别标注 core 全级别/error 只错误/traffic 每小时追加及各自路径；订阅页 traffic.log 行显示已记到整点与下次追加整点。纯界面改动，热更新，不用打包。
- 验证：单测新增回归，vite build 通过。真机显示待用户确认。

## 2026-12-21 TUN 关掉不自动恢复系统代理（标注 03 核对）
- 现象：用户讲清 TUN 意义=临时强制接管学域名、关掉恢复系统代理后应用走系统代理命中规则；核对发现学习/规则持久化已有，但关 TUN 只在开 TUN 前系统代理已开时才恢复，没开就关完什么都不开；且关前最后一波连接（轮询 1 秒）没学就停内核，会漏域名。
- 修复：关 TUN 前先拉一次 /connections 学完最后一波并落盘（取消防抖）；关后只要有订阅就自动恢复系统代理（重启内核写入学到的规则生效+系统代理指向本版+终端注入+守护），恢复失败明说并记 error.log，不假报。原型图 03 标注与 README 同步写清流程。
- 验证：单测新增回归（V1 学 WhatsApp 域名成 PROCESS-NAME/DOMAIN-SUFFIX 规则+自动恢复源码断言；V2 同名源码断言）。主进程/Rust 改动需打包，真机 TUN 开关实测待确认。

## 2026-12-21 开代理内核启动失败处理
- 问题：闲置停内核后点开代理若内核报错，用户担心启动不了且看不到错误。核查：顺序是先起内核后写系统代理（内核失败系统代理没动，不会断网），但 err 界面不渲染失败 invisible、写系统代理中途失败不回滚、无重试、V1 无端口预检等 20 秒超时。
- 修复：V1 起内核前查混合/控制口占用直接报端口冲突；ensureCore 瞬时失败 1 秒后自动重试一次（端口冲突/无订阅/授权取消不重试）；startAll 失败回滚系统代理（快照还原）+清终端注入+停闲置内核；开关下方浅红框显示失败原因（首页/设置页），成功或再点清除；超时错误带最近日志。单测 70/70、vite build PASS。主进程改动需打包一次，界面热更新。

// 2026-12-21 全量审计优化：run 超时、系统代理 singleflight+5s缓存、日志队列上限+error.log轮转、轮询在途保护、重启复查期望状态、热更新2s、preload注销。

## 2026-12-21 V1 图标二进制推不上 GitHub
- 现象：文本源码已推 GitHub 并回读一致，但 `build/icon.png`、`src/cat.png` 两张必需 PNG 不在仓库，fresh clone 不能完整打包，本地代码因此不能删。
- 根因：GitHub 连接器 snapshot 只能推 UTF-8 文本，拒绝二进制内容；此前图标还被 .gitignore 忽略。
- 修复：两张图转 base64 文本 `assets/icon.png.b64`、`assets/cat.png.b64` 入库；新增 `scripts/restore-assets.mjs` 解码还原并逐个校验字节数+sha256，`scripts/generate-icon.mjs` 打包前自动调用，校验不一致报错不写坏文件。
- 验证：/tmp 空目录模拟 fresh clone（只有 scripts+assets），运行 generate-icon 还原两图，sha256 与原图一致；重复运行幂等。
