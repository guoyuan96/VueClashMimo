<template>
<div class="layout p-layout" :class="{closing:closingWindow}">
  <div class="p-shell">
  <aside class="p-aside">
    <div class="p-brand"><span class="p-brand-icon" aria-hidden="true"><img :src="catIcon" alt=""/></span><span class="p-brand-text"><b>ClashMimoV1</b></span></div>
    <nav>
      <button v-for="m in menus" :key="m.id" :class="{active:page===m.id}" @click="page=m.id; msg=''; refresh()">
        <span class="menu-icon"><Icon :name="m.icon"/></span><span class="menu-text">{{ m.name }}</span><span v-if="m.id==='sub' && subs.length" class="menu-badge">{{ subs.length }}</span>
      </button>
    </nav>
  </aside>

  <main>
    <header v-if="page!=='home'" class="page-head">
      <h1>{{ pageTitle }}</h1>
      <div class="head-actions">
        <template v-if="page==='proxy'">
          <div class="btn-group">
            <button v-for="m in modeList" :key="m[0]" :class="{contained:mode===m[0]}" @click="setMode(m[0])">{{ m[1] }}</button>
          </div>
          <button :disabled="testing.size>0" @click="testDelay('全部')">{{ testing.size ? 'test…' : '全部延迟测试' }}</button>
        </template>
        <template v-else-if="page==='sub'">
          <button class="head-icon" title="全局扩展覆写配置" @click="openEditor('merge')"><Icon name="layers"/></button><button class="head-icon" title="全局扩展脚本" @click="openEditor('script')"><Icon name="terminal"/></button><button class="head-icon" :disabled="busy || !subs.length" title="全部更新" @click="refreshAllSubs"><svg class="refresh-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg></button><button class="head-icon" title="新建" @click="showName=!showName"><Icon name="plus"/></button>
        </template>
      </div>
    </header>

<div class="page-body">

            <section v-if="page==='home'" class="p-home">
        <div class="p-home-cols">
          <div class="p-left-col">
          <!-- 右列：当前节点 + 代理 IP -->
          <div class="p-card p-node-card">
            <div class="p-card-head p-node-head">
              
              <h2>当前节点</h2>
              <span class="p-conn" :class="running ? 'on' : 'off'">● {{ switching ? '切换中…' : running ? '已连接' : '未连接' }}<template v-if="running">　{{ coreUptime }}</template></span>
              <span class="p-head-spacer"></span>
              <button class="p-link" :disabled="busy" @click="testCurrentNode"><Icon name="gauge"/> 测速</button>
            </div>
            <div v-if="!running && !tun" class="p-off-note">系统代理未开启 · 当前流量没有走这个节点；延迟是上次测速记录</div>
            <div v-else-if="!running && tun" class="p-off-note tun-on">系统代理未开启，但 TUN 已开启 · 流量经虚拟网卡走这个节点</div>
            <div class="p-node-grid">
              <div class="p-node-info">
                <div class="p-node-name-row">
                  <span class="p-flag">{{ flagText }}</span>
                  <span class="p-node-name"><span class="p-node-title node-swap" :key="currentNode"><b :title="displayNode(currentNode)">{{ displayNode(currentNode) ? cleanNodeName(currentNode) : '全球智能' }}</b><button class="delay p-node-delay" :class="testing.has(currentNode) ? 'testing' : delayClass(delayMs)" title="测速当前节点" @click="testCurrentNode">{{ testing.has(currentNode) ? 'test…' : (delayMs ? delayMs + 'ms' : 'Timeout') }}</button></span>
                    <span class="p-tags"><i class="blue">{{ (nodeDetail?.type || nodeTypes[currentNode] || 'Http').toUpperCase() }}</i><i v-if="nodeDetail?.reality">REALITY</i><i v-else-if="nodeDetail?.network">{{ nodeDetail.network.toUpperCase() }}</i><i v-if="delayMs && delayMs<=300" class="green-text">● 优选节点</i></span>
                  </span>
                </div>
                <div class="p-fastest">
                  <div class="p-auto-wrap">
                    <button class="p-auto-btn" :class="{open:autoMenuOpen}" @click.stop="autoMenuOpen=!autoMenuOpen">自动选择<span class="p-auto-chev"><Icon name="chevDown"/></span></button>
                    <div v-if="autoMenuOpen" class="p-auto-menu" @click.stop>
                      <button v-for="n in autoSelectNodes" :key="n" class="p-node-item p-auto-item" :class="{active:currentNode===n}" @click="pickAutoNode(n)">
                        <span class="p-node-item-name" :title="displayNode(n)">{{ nodeLabel(n) }}<small v-if="currentNode===n" class="p-node-item-group">当前</small></span>
                        <span v-if="testing.has(n)" class="delay testing">test…</span>
                        <span v-else class="delay" :class="delayClass(delays[n])">{{ delays[n] ? delays[n] + 'ms' : '未测' }}</span>
                      </button>
                      <div v-if="!autoSelectNodes.length" class="p-node-empty">暂无节点，先导入订阅</div>
                    </div>
                  </div>
                  <div v-for="n in homeFastestNodes" :key="n" class="p-node-item p-fastest-item" :class="{active:currentNode===n}">
                    <span class="p-node-item-name" :title="displayNode(n)">{{ nodeLabel(n) }}<small v-if="currentNode===n" class="p-node-item-group">当前</small></span>
                    <span v-if="testing.has(n)" class="delay testing">test…</span>
                    <span v-else class="delay" :class="delayClass(delays[n])">{{ delays[n] ? delays[n] + 'ms' : '未测' }}</span>
                  </div>
                  <div v-if="!homeFastestNodes.length" class="p-node-empty">暂无节点，先导入订阅</div>
                </div>
              </div>
            </div>
          </div>

          <div class="p-card">
            <div class="p-card-head"><span class="p-head-icon"><Icon name="globe"/></span><h2>代理 IP</h2><span class="p-head-spacer"></span><button class="p-link" :disabled="ipLoading" title="经当前节点重新查询代理 IP" @click="loadIpInfo(true)"><svg v-if="ipLoading" class="refresh-icon spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg><svg v-else class="refresh-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg> {{ ipLoading ? '查询中…' : '刷新' }}</button><button class="p-copy" title="复制" @click="copyText(ipInfo?.ip || '')"><Icon name="copy"/></button></div>
            <div class="p-exit-row">
              <div class="p-exit-info">
                <div class="p-exit-ip node-swap" :key="ipInfo?.ip || ''">{{ ipInfo?.ip || (ipLoading ? '查询中…' : '') }}<i v-if="ipInfo?.ip">IPv4</i></div>
                <div>{{ [ipInfo?.city, ipInfo?.country].filter(Boolean).join(', ') }}</div>
                <div v-if="ipPlaceCn">{{ ipPlaceCn }}</div>
                <div v-if="ipInfo?.provider" class="p-provider">服务商：{{ ipInfo.provider }}</div>
              </div>
            </div>
          </div>
          </div>
          <!-- 左列：网络设置 + 代理模式 + 内核 -->
          <div class="p-right-col">
            <div class="p-card">
              <div class="p-net-row"><span class="p-net-text"><b>系统代理</b><small>开机自动接管系统代理</small></span><button class="switch" :class="{on:running,pending:busy}" @click="toggle"><i></i></button></div>
              <div class="p-net-row last"><span class="p-net-text"><b>TUN 模式</b><small>虚拟网卡 · 全局接管流量</small></span><button class="switch" :class="{on:tun,pending:busy}" @click="toggleTun"><i></i></button></div>
              <p v-if="toggleError" class="toggle-error">{{ toggleError }}</p>
            </div>
            <div class="p-card p-mode-card">
              <div class="p-card-head"><h2>代理模式</h2></div>
              <div class="p-mode-seg">
                <button v-for="m in modeTiles" :key="m[0]" :class="{active:mode===m[0]}" @click="setMode(m[0])">{{ m[1] }}</button>
              </div>
            </div>
          <div class="p-card">
            <div class="p-card-head"><span class="p-head-icon"><Icon name="kernel"/></span><h2>内核</h2><span class="p-head-spacer"></span><span class="p-pill" :class="coreRunning?'green':'grey'">● {{ coreRunning ? '运行中' : '未运行' }}</span></div>
            <div class="p-kernel-name">Mihomo <i>Meta</i></div>
            <div class="p-kernel-ver">{{ version }}　{{ coreRunning ? '正常运行' : '未运行' }}</div>
            <div class="p-kv"><span>状态</span><b class="green-text">{{ coreRunning ? '● 正常运行' : '● 未运行' }}</b></div>
            <div class="p-kv"><span>运行时长</span><b>{{ coreUptime }}</b></div>
            <div class="p-kv"><span>规则数量</span><span class="p-mem-bar"><i :style="{width: Math.min(100,(rulesInfo?.total||0)/3) + '%'}"></i></span><b>{{ rulesInfo?.total || 0 }}</b></div>
            <div class="p-kv"><span>配置文件</span><button class="p-config-link" title="点开修改，保存后热更新" @click="openKernelConfig"><Icon name="file"/> config.yaml <Icon name="chevRight"/></button></div>
          </div>
          </div>
        </div>
      </section>

<div class="card" v-if="false">
          <div class="card-head"><span class="icon-box green"><Icon name="wifi"/></span><h2>Wi-Fi 硬件</h2>
            <button class="icon-btn" title="刷新硬件信息" @click="loadNetwork(true)"><svg class="refresh-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg></button></div>
          <div class="card-body">
            <template v-if="wifi?.ok">
              <div class="kv"><span>网络</span><b>{{ wifi.ssid || '' }}{{ wifi.phy ? ' · ' + wifi.phy : '' }}</b></div>
              <div class="kv"><span>频段 / 频宽 / 信道</span><b>{{ [wifi.band, wifi.width, wifi.channel ? '信道 ' + wifi.channel : ''].filter(Boolean).join(' · ') }}</b></div>
              <div class="kv"><span>信号 / 噪音</span><b>{{ wifi.signal ?? '' }}{{ wifi.noise!=null ? ' / ' + wifi.noise : '' }} dBm</b></div>
              <div class="kv"><span>协商速率</span><b>{{ wifi.rate ? wifi.rate + ' Mbps' : '' }}</b></div>
            </template>
            <small v-else>{{ wifi?.err || '读取中…' }}</small>
          </div>
        </div>

        <div class="card" v-if="false">
          <div class="card-head"><span class="icon-box green"><Icon name="ethernet"/></span><h2>有线网卡（2.5G）</h2>
            <button class="icon-btn" title="刷新硬件信息" @click="loadNetwork(true)"><svg class="refresh-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg></button></div>
          <div class="card-body">
            <template v-if="eth">
              <div class="kv"><span>网卡</span><b>{{ [eth.vendor, eth.product].filter(Boolean).join(' ') || eth.name || '' }} · {{ eth.active ? '已插线' : '未插线' }}</b></div>
              <div class="kv"><span>协商速率</span><b>{{ eth.active ? (eth.media || eth.subtype || '') : '未插线' }}</b></div>
              <div class="kv"><span>IP</span><b>{{ eth.ip || '' }}</b></div>
            </template>
            <small v-else>没读到有线网卡信息，点刷新再看。</small>
          </div>
        </div>
            <!-- 代理照 Clash proxies：页头模式按钮组，分组一行头（组名/当前节点/延迟测试/折叠）+ 节点小卡网格；只显示订阅分组 -->
      <section v-if="page==='proxy'">
        <div class="p-card" style="margin-bottom:8px">
          <div class="p-card-head"><span class="p-head-icon"><Icon name="code"/></span><h2>节点协议</h2><span class="p-head-spacer"></span><span class="p-proto-count">订阅 {{ subProtocolKinds }} 种 · 支持 {{ protocols.length }} 种</span></div>
          <div class="p-proto-note">订阅决定协议，内核按它跟节点服务器说话；高亮=当前节点，数字=订阅节点数。</div>
          <div class="p-protos">
            <button v-for="pr in protocols" :key="pr.type" :class="{active:currentProtocol===pr.type, absent:!subProtocolCounts[pr.type]}" :title="'点击复制 ' + pr.label + ' 配置模板'" @click="copyProtocol(pr)">{{ pr.label }}<span v-if="currentProtocol===pr.type" class="p-proto-now">当前</span><span class="p-proto-num">{{ subProtocolCounts[pr.type] ? subProtocolCounts[pr.type] + ' 个' : '订阅无' }}</span></button>
          </div>
          <div class="p-proto-foot"><template v-if="copiedProto"><Icon name="check"/> 已复制 {{ copiedProto }} 配置模板</template><template v-else>点击协议复制配置模板</template></div>
        </div>
        <div class="search-row"><input v-model="nodeSearch" placeholder="过滤搜索（支持 delay<300）"><span class="hint">延迟低在前</span><span class="hint">{{ nodeHiddenTotal.visible }} 个可用节点</span><span v-if="nodeHiddenTotal.hidden" class="hint node-hidden-hint">已隐藏 {{ hiddenText(nodeHiddenTotal) }}</span></div>
        <p v-if="delayError" class="node-delay-error">{{ delayError }}</p>
        <p v-if="!proxyGroups.length" class="hint">还没有订阅节点，先去订阅页导入。</p>
        <p v-else-if="nodeHiddenTotal.total && !nodeHiddenTotal.visible" class="node-all-hidden">订阅里有 {{ nodeHiddenTotal.total }} 个节点，但全被隐藏了：{{ hiddenText(nodeHiddenTotal) }}。点右上「全部延迟测试」重新测，测通的会自动回来；一直 Timeout 的是节点本身连不通。</p>
        <div v-for="g in proxyGroups" :key="g.name" class="group">
          <div class="group-head" @click="collapsed[g.name]=!collapsed[g.name]">
            <b><span class="grp-chev" :class="{open:!collapsed[g.name]}"><Icon name="chevRight"/></span> {{ g.name }}</b>
            <span class="hint">{{ usableCount(g) }} 个可用</span><span v-if="hiddenStats(g).hidden" class="hint node-hidden-hint">已隐藏 {{ hiddenText(hiddenStats(g)) }}</span><span class="group-now" :title="displayNode(g.now)">{{ nodeLabel(g.now) }}{{ delays[g.now] ? ' · ' + delays[g.now] + 'ms' : '' }}</span>
            <button :disabled="testing.size>0" @click.stop="testDelay(g.name)">{{ testing.size ? 'test…' : '延迟测试' }}</button>
          </div>
          <div v-if="!collapsed[g.name]" class="nodes">
            <p v-if="hiddenStats(g).total && !visibleNodes(g).length" class="hint node-group-empty">本组 {{ hiddenStats(g).total }} 个全被隐藏（{{ hiddenText(hiddenStats(g)) }}），点「延迟测试」重测，测通的会自动回来。</p>
            <button v-for="n in visibleNodes(g)" :key="n" class="node" :class="{active:isActiveNode(g,n)}" @click="select(g.name,n)">
              <span class="node-main"><span class="node-name" :title="displayNode(n)">{{ nodeLabel(n) }}</span><span class="node-type">{{ nodeTypes[n] || '' }}</span></span>
              <span v-if="testing.has(n)" class="delay testing">test…</span>
              <span v-else class="delay" :class="effDelay(n) ? delayClass(effDelay(n)) : 'untested'">{{ effDelay(n) ? effDelay(n)+"ms" : "未测" }}</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 订阅：1:1 照 Clash profiles.tsx + profile-item/profile-box（导入行高36、卡网格gap8、卡padding 8px 16px圆角8、标题18/600行高26、选中左侧3px主色条+标题主色、右上刷新图标、两行26px信息+底部进度条） -->
      <section v-if="page==='sub'">
        <div class="import-row">
          <div class="url-box">
            <input v-model="subUrl" placeholder="订阅链接" @keydown.enter="importSub">
            <button v-if="!subUrl" class="url-icon" title="粘贴" @click="pasteSub"><Icon name="paste"/></button>
            <button v-else class="url-icon" title="清空" @click="subUrl=''"><Icon name="x"/></button>
          </div>
          <button class="contained import-btn" :disabled="busy || !subUrl" @click="importSub">导入</button>
          <button class="contained import-btn" :disabled="busy" @click="showName=!showName">新建</button>
        </div>
        <div v-if="showName" class="import-row name-row">
          <input v-model="subName" placeholder="名字（可不填，填了再点导入）">
        </div>
        <div class="p-sub-traffic-card" aria-label="下载流量">
          <div class="p-sub-traffic-head"><span>下载流量</span><b>今日 {{ todayDownText }}</b></div>
          <div class="p-sub-traffic-stats">
            <div><span>今日下载</span><b class="hl-today">{{ todayDownText }}</b></div>
            <div><span>昨日下载</span><b class="hl-yesterday">{{ yesterdayDownText }}</b></div>
            <div><span>本小时</span><b class="hl-hour">{{ hourDownText }}</b></div>
            <div><span>内核累计</span><b class="hl-total">{{ downTotalText }}</b></div>
          </div>
          <div class="p-wave"><svg class="p-traffic-svg" viewBox="0 0 600 90" preserveAspectRatio="none" aria-hidden="true"><line class="p-wave-grid" x1="0" y1="6" x2="600" y2="6"/><line class="p-wave-grid" x1="0" y1="46" x2="600" y2="46"/><line class="p-wave-grid" x1="0" y1="86" x2="600" y2="86"/><polygon class="p-down-area" :points="downAreaPoints"/><polyline class="p-down-line" :points="downLinePoints"/></svg><span class="p-wave-scale top">{{ downPeakMBs }} MB/s</span><span class="p-wave-scale mid">{{ downHalfMBs }} MB/s</span><span class="p-wave-scale bot">0</span><span class="p-wave-now" :class="downSpeedClass">↓ {{ downMBs }} MB/s</span></div>
          <div class="p-traffic-foot"><span>当前下载速度 <b class="hl-speed" :class="downSpeedClass">{{ downMBs }} MB/s</b></span><span>峰值 <b class="hl-peak">{{ downPeakMBs }} MB/s</b></span></div>
          <div class="p-sub-traffic-log" :title="trafficLogPath"><span>traffic.log {{ trafficLogSizeText || '0.00 MB' }} · {{ trafficLogTimeText }}</span><button class="open-log-btn" @click="openTrafficLog">打开日志</button></div>
          <div class="p-sub-traffic-time">{{ nowText }}</div>
        </div>
        <div class="sub-grid">
          <div class="sub-card" :class="{selected:s.id===currentSubId}" v-for="(s,idx) in subs" :key="s.id" draggable="true" @dragstart="dragIdx=idx" @dragover.prevent @drop="dropSub(idx)" @click="s.id!==currentSubId && subAction('switch-sub', s.id)" @contextmenu.prevent.stop="openSubMenu($event, s)">
            <div class="sub-head">
              <span class="drag" title="拖动排序"><Icon name="drag"/></span>
              <h2 :title="s.name">{{ s.name }}</h2>
              <button class="sub-refresh" :disabled="busy" title="刷新" @click.stop="subAction('refresh-sub', s.id)"><svg class="refresh-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg></button>
            </div>
            <div class="sub-line"><span>{{ s.count }} 个节点</span><span class="sub-types" v-if="s.types">{{ fmtTypes(s.types) }}</span></div>
            <div class="sub-data">
              <div class="sub-data-row"><span>来自：</span><span class="sub-url" :title="subUrls[s.id] || ''">{{ subUrls[s.id] || 0 }}</span></div>
              <div class="sub-data-row"><span>更新时间：</span><span>{{ s.updated || 0 }}</span></div>
              <div class="sub-data-row"><span>已使用/总量：</span><span>{{ fmtGB(s.used) }}/{{ fmtGB(s.total) }}</span></div>
              <div class="sub-data-row"><span>到期时间：</span><span>{{ fmtExpire(s.expire) || 0 }}</span></div>
            </div>
            <div class="progress sub-progress" :style="{opacity:s.total?1:0}"><i :style="{width: pct(s) + '%'}"></i></div>
          </div>
        </div>
        <p class="hint" v-if="!subs.length">还没有订阅，粘贴链接导入。</p>
        <div v-if="subMenu" class="ctx-mask" @click="subMenu=null" @contextmenu.prevent="subMenu=null">
          <div class="ctx-menu" :style="{left:subMenu.x+'px',top:subMenu.y+'px'}" @click.stop>
            <button v-if="subMenu.s.id!==currentSubId" @click="ctxAction('switch-sub')">切换到此订阅</button>
            <button @click="ctxAction('refresh-sub')">更新订阅</button>
            <button @click="ctxRename">修改名称</button>
            <button @click="ctxNodes">查看节点</button>
            <button @click="ctxEditProfile">编辑配置文件</button>
            <button @click="ctxCopyUrl">复制订阅链接</button>
            <div class="ctx-sep"></div>
            <button class="ctx-danger" @click="ctxAction('delete-sub')">删除订阅</button>
          </div>
        </div>
        <div v-if="renameSub" class="modal-mask"><div class="rename-box">
          <b>修改订阅名称</b>
          <input v-model="renameText" @keydown.enter="saveRename">
          <div class="rename-foot"><button @click="renameSub=null">取消</button><button class="contained" :disabled="!renameText.trim()" @click="saveRename">保存</button></div>
        </div></div>
      </section>

      <!-- 设置：照 Clash settings 两列网格，左系统/Clash、右基础/高级，分组标题+行式设置项 -->
      <section v-if="page==='settings'" class="grid">
        <div>
          <div class="card setting-box">
            <h3>系统设置</h3>
            <div class="setting-row"><span>系统代理</span><button class="switch" :class="{on:running,pending:busy}" @click="toggle"><i></i></button></div>
            <div class="setting-row"><span>TUN 模式</span><button class="switch" :class="{on:tun,pending:busy}" @click="toggleTun"><i></i></button></div>
            <p v-if="toggleError" class="toggle-error">{{ toggleError }}</p>
            <div class="setting-row"><span>开机自启</span><button class="switch" :class="{on:autostart}" @click="autostart=!autostart; saveSettings()"><i></i></button></div>
            <div class="setting-row"><span>终端注入</span><b>{{ running ? '已注入（新开终端走规则）' : '未注入' }}</b></div>
          </div>
          <div class="card setting-box">
            <h3>代理设置</h3>
            <div class="setting-row"><span>代理模式</span>
              <div class="btn-group small">
                <button v-for="m in modeList" :key="m[0]" :class="{contained:mode===m[0]}" @click="setMode(m[0])">{{ m[1] }}</button>
              </div></div>
            <div class="setting-row"><span>端口</span>
              <span class="port-edit"><input type="number" v-model.number="port"><button @click="saveSettings">保存</button></span></div>
            <div class="setting-row clickable" @click="call('geo-update')"><span>更新 GeoData</span><span class="chev"><Icon name="chevRight"/></span></div>
            <div v-if="forcedApps.length" class="setting-row"><span>强制代理应用</span><b>{{ forcedApps.map(x=>x.process).filter((v,i,a)=>a.indexOf(v)===i).join('、') }}</b></div>
            <div class="setting-row"><span>DNS 覆写</span><span class="port-edit"><input v-model="dnsOverride" placeholder="https://223.5.5.5/dns-query" style="width:220px"><button @click="saveDns">保存</button></span></div>
            <div class="setting-row"><span>IPv6</span><button class="switch" :class="{on:ipv6}" @click="ipv6=!ipv6; saveDns()"><i></i></button></div>
            <div class="setting-row"><span>日志等级</span><select v-model="logLevel" @change="saveLogLevel"><option value="debug">debug</option><option value="info">info</option><option value="warning">warning</option><option value="error">error</option></select></div>
            <div class="setting-row clickable" @click="call('open-log-dir')"><span>打开日志目录</span><span class="chev"><Icon name="chevRight"/></span></div>
          </div>
        </div>
        <div>
          <div class="card setting-box">
            <h3>内核 / 技术栈</h3>
            <div class="setting-row"><span>软件版本</span><b>v{{ appVersion }}</b></div>
            <div class="setting-row"><span>检查更新</span><span><button :disabled="updateChecking" @click="checkUpdate">{{ updateChecking ? '检查中…' : '检查更新' }}</button><button v-if="updateUrl" @click="openUpdateDownload">打开下载</button></span></div>
            <div v-if="updateMsg" class="setting-row"><span></span><span>{{ updateMsg }}</span></div>
            <div class="setting-row"><span>代理内核</span><b>mihomo {{ version }}</b></div>
            <div class="setting-row"><span>界面</span><b>Electron 33 + Vue 3 + Vite 6</b></div>
            <div class="setting-row"><span>打包</span><b>electron-builder 25</b></div>
            <div class="setting-row"><span>配置解析</span><b>yaml</b></div>
            <div class="setting-row"><span>规则/DNS</span><b>fake-ip · 国内 DoH · GeoIP/GeoSite</b></div>
            <div class="setting-row clickable" @click="openKernelConfig"><span>内核配置文件 config.yaml</span><span class="chev">点开修改 <Icon name="chevRight"/></span></div>
          </div>
          <div class="p-card">
            <div class="p-card-head"><span class="p-head-icon"><Icon name="mode"/></span><h2>端口监听</h2><span class="p-head-spacer"></span><button class="p-link" @click="copyPort">全部复制</button></div>
            <div class="p-port-row"><span><i class="dot-blue"></i>混合端口 Mixed</span><b>{{ port }}<button class="p-copy" title="复制" @click="copyText(String(port))"><Icon name="copy"/></button></b></div>
            <div class="p-port-row"><span><i class="dot-purple"></i>HTTP</span><b>{{ port }}<button class="p-copy" title="复制" @click="copyText(String(port))"><Icon name="copy"/></button></b></div>
            <div class="p-port-row"><span><i class="dot-green"></i>SOCKS5</span><b>{{ port }}<button class="p-copy" title="复制" @click="copyText(String(port))"><Icon name="copy"/></button></b></div>
            <div class="p-port-row"><span><i class="dot-orange"></i>TUN 网卡</span><b>{{ tun ? '已开启' : '未开启' }}</b></div>
            <div class="p-port-foot"><span>监听地址　{{ allowLan ? '0.0.0.0' : '127.0.0.1' }}</span><i>{{ allowLan ? '局域网' : '仅本机' }}</i></div>
          </div>
        </div>
      </section>

      <!-- 规则照 Clash rules 页：搜索行 + 全量列表（行号/类型/内容/目标/来源），每条可删 -->
      <section v-if="page==='rules'">
        <div class="search-row">
          <input v-model="ruleSearch" placeholder="搜索规则">
          <label class="chk"><input type="checkbox" v-model="ruleRegex">正则</label>
          <label class="chk"><input type="checkbox" v-model="ruleCase">区分大小写</label>
          <span class="hint">共 {{ rulesInfo?.total || 0 }} 条（订阅自带 {{ rulesInfo?.subscription || 0 }} 条，本软件内置/强制 {{ (rulesInfo?.total || 0) - (rulesInfo?.subscription || 0) }} 条）· 显示 {{ filteredRules.length }} 条</span>
        </div>
        <div class="kv" style="margin:4px 10px"><span>走代理 / 直连 / 拒绝</span><b>{{ rulesInfo?.byTarget?.PROXY || 0 }} / {{ rulesInfo?.byTarget?.DIRECT || 0 }} / {{ rulesInfo?.byTarget?.REJECT || 0 }}</b></div>
        <div class="rule-list">
          <div v-for="r in filteredRules" :key="r.index + r.rule" class="rule-row">
            <span class="rule-no">{{ r.index }}</span>
            <span class="rule-type">{{ r.type }}</span>
            <span class="rule-payload" :title="r.rule">{{ r.payload || r.rule }}</span>
            <span class="chip" :class="r.target==='PROXY'?'yes':r.target==='DIRECT'?'pending':'no'">{{ r.target }}</span>
            <span class="rule-src">{{ r.source }}</span>
            
          </div>
          <small v-if="!filteredRules.length" class="hint">没有匹配的规则。</small>
        </div>
      </section>

      <!-- 日志照 Clash logs 页：等级下拉（全部/debug/info/警告/错误）+ 搜索框（正则/区分大小写）+ 暂停/排序/清空 -->
      <section v-if="page==='logs'">
        <div class="search-row">
          <select v-model="logFilter" class="log-level-select">
            <option value="all">全部</option><option value="debug">debug</option><option value="info">info</option>
            <option value="warning">警告</option><option value="error">错误</option>
          </select>
          <input v-model="logSearch" placeholder="搜索日志">
          <label class="chk"><input type="checkbox" v-model="logRegex">正则</label>
          <label class="chk"><input type="checkbox" v-model="logCase">区分大小写</label>
          <button @click="logPaused=!logPaused">{{ logPaused ? '继续' : '暂停' }}</button>
          <button @click="logDesc=!logDesc">{{ logDesc ? '最新在上' : '最旧在上' }}</button>
          <button @click="clearLogs">清空</button>
          <button @click="loadLogs">刷新</button>
        </div>
        <div class="kv" style="margin:4px 10px"><span>V1 core.log（内核全级别：debug/info/警告/错误）</span><b>{{ paths?.dataDir || '~/Library/Application Support/VueClashMimo' }}/logs/core.log</b></div>
        <div class="kv" style="margin:4px 10px"><span>V1 error.log（只记错误，找错误看这个）</span><b>{{ paths?.errorLog || '~/Library/Application Support/VueClashMimo/logs/error.log' }}</b></div>
        <div class="kv" style="margin:4px 10px"><span>V1 traffic.log（流量，每小时整点追加上一小时）</span><b>{{ trafficLogPath }}</b></div>
        <div class="kv" style="margin:4px 10px"><span>错误 / 警告 / info / debug</span><b>{{ logCounts.error||0 }} / {{ logCounts.warning||0 }} / {{ logCounts.info||0 }} / {{ logCounts.debug||0 }} · 显示 {{ filteredLogs.length }} 条</b></div>
        <div class="log-box">
          <div v-for="(l,i) in filteredLogs" :key="i" class="log-line" :class="l.level"><span class="log-lv">{{ l.level }}</span>{{ l.line }}</div>
          <small v-if="!filteredLogs.length">没有匹配的日志。</small>
        </div>
      </section>

    </div>
        <div v-if="editor" class="modal-mask" @click.self="closeEditor(true)"><div class="editor" :class="{max:editorMax}"><div class="editor-head"><b>{{ editorTitle }}</b><span>{{ editorHint }}</span></div><div class="code-wrap"><pre class="line-nos">{{ editorText.split('\n').map((_,i)=>i+1).join('\n') }}</pre><pre class="code-hl" v-html="editor==='traffic-log'?highlightLog(editorText):highlight(editorText)"></pre><textarea v-model="editorText" spellcheck="false" @scroll="syncEditorScroll"></textarea></div><div class="editor-foot"><span><button @click="pasteEditor">粘贴</button><button @click="formatEditor">格式化</button><button v-if="editor==='traffic-log'" @click="openTrafficLog">刷新</button><button @click="editorMax=!editorMax">最大化</button></span><span><button @click="closeEditor(true)">取消</button><button class="contained" @click="saveEditor">保存</button></span></div></div></div>
  </main>
  </div>
</div>
</template>
<script setup>
import { ref, computed, onMounted, onUnmounted, h, watch } from 'vue'
import catIcon from './cat.png'
import { APP_VERSION, checkForUpdate } from './update-check.js'
const appVersion = APP_VERSION
const updateChecking = ref(false), updateMsg = ref(''), updateUrl = ref('')
async function checkUpdate() {
  if (updateChecking.value) return
  updateChecking.value = true; updateMsg.value = '正在检查更新…'; updateUrl.value = ''
  try { const r = await checkForUpdate('VueClashMimo'); updateMsg.value = r.message; updateUrl.value = r.status === 'available' ? r.url : '' }
  catch (e) { updateMsg.value = String(e?.message || e) }
  finally { updateChecking.value = false }
}
function openUpdateDownload() { if (updateUrl.value) window.open(updateUrl.value, '_blank') }

// 全站小图标统一内联 SVG：24 viewBox、stroke currentColor、线宽 1.8、圆头圆角；尺寸/颜色由 CSS 控制，hover 不变白。品牌 logo 仍用 cat.png（用户批准的 猫图标，桌面图标同图），不在此列。
const ICON_PATHS = {
  home: '<path d="M4 11.2 12 4l8 7.2"/><path d="M6.2 9.6V20h11.6V9.6"/><path d="M9.8 20v-5h4.4v5"/>',
  nodes: '<circle cx="6" cy="6" r="2.6"/><circle cx="18" cy="7" r="2.6"/><circle cx="12" cy="18" r="2.6"/><path d="M8.3 7.2 15.5 7M7.3 8.4l3.2 7M16.7 9.3l-3.2 6.2"/>',
  sub: '<path d="m12 3.5 8.5 4.7L12 12.9 3.5 8.2z"/><path d="m4.3 12.8 7.7 4.2 7.7-4.2"/><path d="m4.3 16.8 7.7 4.2 7.7-4.2"/>',
  rules: '<circle cx="6" cy="5" r="2.4"/><circle cx="6" cy="19" r="2.4"/><circle cx="18" cy="8" r="2.4"/><path d="M6 7.4v9.2M18 10.4c0 4.5-6.5 3.8-9.5 6"/>',
  logs: '<path d="M7 3.5h7L19 8v12.5H7z"/><path d="M14 3.5V8h5"/><path d="M9.8 12.5h4.6M9.8 16h4.6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1h.2a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1z"/>',
  globe: '<circle cx="12" cy="12" r="8.6"/><path d="M3.4 12h17.2M12 3.4c2.5 2.4 3.7 5.3 3.7 8.6s-1.2 6.2-3.7 8.6c-2.5-2.4-3.7-5.3-3.7-8.6S9.5 5.8 12 3.4z"/>',
  router: '<rect x="3.5" y="13.5" width="17" height="6.5" rx="2"/><path d="M7 13.5V8M17 13.5V8"/><circle cx="7.2" cy="16.8" r="1" fill="currentColor" stroke="none"/><path d="M11 16.8h6"/>',
  mode: '<circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="6" r="2.4"/><path d="M8 16.6C12 14 12 10 15.8 7.6"/><path d="M15.5 3.8 18.2 6l-2.9 1.6"/>',
  kernel: '<rect x="7" y="7" width="10" height="10" rx="2"/><rect x="10.2" y="10.2" width="3.6" height="3.6" rx="1"/><path d="M10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3"/>',
  download: '<path d="M12 4v10.5M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 19.5h15"/>',
  code: '<path d="M8.5 6 4.5 12l4 6M15.5 6l4 6-4 6"/>',
  wifi: '<path d="M3.5 10a13 13 0 0 1 17 0"/><path d="M6.5 13.5a8.5 8.5 0 0 1 11 0"/><path d="M9.6 16.8a4.2 4.2 0 0 1 4.8 0"/><circle cx="12" cy="19.6" r="1.1" fill="currentColor" stroke="none"/>',
  ethernet: '<rect x="4" y="4.5" width="16" height="6" rx="2"/><rect x="4" y="13.5" width="16" height="6" rx="2"/><circle cx="7.5" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="7.5" cy="16.5" r="1" fill="currentColor" stroke="none"/><path d="M11 7.5h6M11 16.5h6"/>',
  gauge: '<path d="M4.5 18a9 9 0 1 1 15 0"/><path d="M12 15.5 15.8 9"/><circle cx="12" cy="15.8" r="1.2" fill="currentColor" stroke="none"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  paste: '<rect x="5.5" y="4.5" width="13" height="17" rx="2"/><rect x="9" y="2.8" width="6" height="3.6" rx="1.2"/><path d="M9 12h6M9 15.8h4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  layers: '<path d="m12 3.5 8.5 4.7L12 12.9 3.5 8.2z"/><path d="m4.3 12.8 7.7 4.2 7.7-4.2"/><path d="m4.3 16.8 7.7 4.2 7.7-4.2"/>',
  terminal: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m7 9.5 3 2.7-3 2.7M12.5 15.2H17"/>',
  sysProxy: '<rect x="2.6" y="3.8" width="14.6" height="11.4" rx="1.8"/><path d="M6.6 20h6.6M9.9 15.2V20"/><path d="M5.8 9.5h5.4M9.2 7l2.5 2.5-2.5 2.5"/><circle cx="17.9" cy="16.9" r="3.7"/><path d="M14.2 16.9h7.4M17.9 13.2c1.2 1.1 1.8 2.3 1.8 3.7s-.6 2.6-1.8 3.7c-1.2-1.1-1.8-2.3-1.8-3.7s.6-2.6 1.8-3.7z"/>',
  nic: '<path d="M3.6 3.6v16.8"/><rect x="3.6" y="5.8" width="17.6" height="10.6" rx="1.4"/><rect x="6.6" y="8.6" width="5.2" height="5.2" rx="1"/><rect x="15.2" y="7.9" width="4.4" height="5.8" rx=".8"/><path d="M16.7 7.9v2.2M18.3 7.9v2.2"/><path d="M7 16.4v3M10.2 16.4v3M13.4 16.4v3M16.6 16.4v2.4"/>',
  file: '<path d="M7 3.5h7L19 8v12.5H7z"/><path d="M14 3.5V8h5"/>',
  chevDown: '<path d="m6 9.5 6 6 6-6"/>',
  chevRight: '<path d="m9.5 6 6 6-6 6"/>',
  check: '<path d="m4.5 12.5 5 5 10-11"/>',
  drag: '<circle cx="9" cy="6" r="1.15" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.15" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.15" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.15" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.15" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.15" fill="currentColor" stroke="none"/>',
}
const Icon = { props: { name: { type: String, required: true } }, render() { return h('svg', { class: 'ui-icon', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', innerHTML: ICON_PATHS[this.name] || '' }) } }
const menus = [{id:'home',name:'首页',icon:'home'},{id:'proxy',name:'节点',icon:'nodes'},{id:'sub',name:'订阅',icon:'sub'},{id:'rules',name:'规则',icon:'rules'},{id:'logs',name:'日志',icon:'logs'},{id:'settings',name:'设置',icon:'settings'}]
const modeTiles = [['rule','规则'],['global','全局'],['direct','直连']]
const modeList = [['rule','规则'],['global','全局'],['direct','直连']]
const subUrls = ref({})
const page = ref('home'), running = ref(false), coreRunning = ref(false), coreStartedAt = ref(0), nowTick = ref(Date.now()), busy = ref(false), switching = ref(false), closingWindow = ref(false)
const msg = ref(''), err = ref(''), toggleError = ref('') // 开关失败专用可见提示：显示在系统代理/TUN 开关下方，成功或再点即清
// 红色错误提示框已删除：所有 err 只写 error.log（后端 pushLog level=error 追加），界面不显示、不闪
let lastErrLogged='', lastErrLoggedAt=0
function logErr(v){ const m=String(v||'').trim(); if(!m||(m===lastErrLogged&&Date.now()-lastErrLoggedAt<60000))return; lastErrLogged=m; lastErrLoggedAt=Date.now(); try{ apiInvoke('client-error', m).catch(()=>{}) }catch{} }
watch(err, v=>logErr(v))
const mode = ref('rule'), sub = ref(null), subs = ref([]), currentSubId = ref(null), subUrl = ref(''), subName = ref(''), showName = ref(false)
const groups = ref([]), delays = ref({})
const collapsed = ref({})
// 延迟测试中间态：点测试先全部显示 test… 动画，至少 1 秒后才更新真实延迟，避免点了像没反应
const testing = ref(new Set())
const delayError = ref('') // 测速没测成（内核未起/端口冲突）的真实原因，节点页明说，不只写日志
const hideArmed = ref(false) // 本次开代理后真测速完成才允许隐藏；没测/没测成不藏，历史 Timeout/慢也不藏
const normDelayResult = r => (r && typeof r === 'object' && r.delays && typeof r.delays === 'object') ? { delays: r.delays, error: r.error || '' } : { delays: (r && typeof r === 'object') ? r : {}, error: '' } // 旧主进程回 plain map，新主进程回 {delays,failed,error}
// Timeout 计数（持久化）：测出连不通（1 次）记一笔。隐藏条件（用户规则）：系统代理/TUN 开启且本次开启后测速完成，
// Timeout/慢节点才隐藏；代理关闭时全部节点显示不隐藏（历史 Timeout/慢也不藏），开代理后自动测速再藏。
const timeoutCounts = ref((() => { try { return JSON.parse(localStorage.getItem('clashmimo-v1-timeoutCounts') || '{}') } catch { return {} } })())
const hidingActive = computed(() => (running.value || tun.value) && hideArmed.value)
// Timeout 节点隐藏（当前节点除外，免得看不见自己；测试中除外，测试时临时显示）；首页最快五和节点页共用
const isTimeoutNode = n => hidingActive.value && n !== currentNode.value && !testing.value.has(n) && !effDelay(n) && ((n in delays.value) || (timeoutCounts.value[n] || 0) > 0)
const isFolded = n => hidingActive.value && effDelay(n) > 500 && n !== currentNode.value && !currentGroupChain.value.includes(n) && !testing.value.has(n) // >500ms 慢节点同样隐藏，测试时临时显示
function recordDelayResults(d) { const c = { ...timeoutCounts.value }; if (Object.keys(c).length > 1000) for (const k of Object.keys(c)) if (!(k in (d || {}))) delete c[k]; for (const [n, v] of Object.entries(d || {})) { if (v > 0) delete c[n]; else c[n] = (c[n] || 0) + 1 } timeoutCounts.value = c; try { localStorage.setItem('clashmimo-v1-timeoutCounts', JSON.stringify(c)) } catch (e) { console.warn('Timeout 计数存 localStorage 失败（不影响本次显示）', e) } }
const wifi = ref(null), ethernet = ref([])
const eth = computed(() => ethernet.value[0] || null)
const port = ref(44617), autostart = ref(false), tun = ref(false), version = ref(''), delayMs = ref(0), forcedApps = ref([])
const ipInfo = ref(null), ipInfoAt = ref(''), ipLoading = ref(false), copiedProto = ref('')
// 代理 IP 只显示 IPv4（强制 IPv4 查询，不要 IPv6）+ 英文城市国家 + 中文翻译 + 服务商（不显示时区/本地IP）
const PLACE_CN = {'Los Angeles':'洛杉矶','San Jose':'圣何塞','San Francisco':'旧金山','Seattle':'西雅图','New York':'纽约','Chicago':'芝加哥','Dallas':'达拉斯','Phoenix':'凤凰城','Denver':'丹佛','Miami':'迈阿密','Atlanta':'亚特兰大','Houston':'休斯敦','Portland':'波特兰','Las Vegas':'拉斯维加斯','Salt Lake City':'盐湖城','Kansas City':'堪萨斯城','Ashburn':'阿什本','Toronto':'多伦多','Vancouver':'温哥华','London':'伦敦','Frankfurt':'法兰克福','Amsterdam':'阿姆斯特丹','Paris':'巴黎','Tokyo':'东京','Osaka':'大阪','Singapore':'新加坡','Hong Kong':'香港','Taipei':'台北','Seoul':'首尔','Sydney':'悉尼','Mumbai':'孟买','Bangkok':'曼谷','Kuala Lumpur':'吉隆坡','Jakarta':'雅加达','Manila':'马尼拉','Hanoi':'河内','Ho Chi Minh City':'胡志明市','United States':'美国','Canada':'加拿大','United Kingdom':'英国','Germany':'德国','Netherlands':'荷兰','France':'法国','Japan':'日本','South Korea':'韩国','Korea':'韩国','Australia':'澳大利亚','India':'印度','Thailand':'泰国','Malaysia':'马来西亚','Indonesia':'印度尼西亚','Philippines':'菲律宾','Vietnam':'越南','Taiwan':'台湾','China':'中国'}
const ipPlaceCn = computed(() => [PLACE_CN[ipInfo.value?.city], PLACE_CN[ipInfo.value?.country]].filter(Boolean).join('，'))
let ipSeq = 0, lastNodeForIp = '', lastIpQueriedNode = '', nodeTypes = ref({}), rulesInfo = ref(null), newRule = ref(''), logList = ref([]), logCounts = ref({}), logFilter = ref('all'), logLevel = ref('warning')
// 代理IP缓存（节点+结果）存 localStorage：热更新重挂载时同节点直接恢复显示，不再查一遍（多次热更新连着查看起来像定时刷新）
let ipCache = null; try { ipCache = JSON.parse(localStorage.getItem('clashmimo-v1-ip-cache') || 'null') } catch {}
const editor=ref(''),editorText=ref(''),editorMax=ref(false),editorSubId=ref(null)
const editorTitle=computed(()=>({merge:'全局扩展覆写配置',script:'全局扩展脚本',kernel:'内核配置文件 config.yaml',profile:'订阅配置文件','traffic-log':'traffic.log'}[editor.value]||''))
const editorHint=computed(()=>({merge:'对所有订阅生效',script:'对所有订阅生效',kernel:'只显示基础设施项；节点/分组/规则由订阅生成，不在此显示',profile:'保存后热更新内核','traffic-log':trafficLogPath.value}[editor.value]||''))
const subMenu=ref(null),renameSub=ref(null),renameText=ref('')
function openSubMenu(e,s){ subMenu.value={x:Math.min(e.clientX,innerWidth-220),y:Math.min(e.clientY,innerHeight-300),s} }
async function ctxAction(ch){ const id=subMenu.value.s.id; subMenu.value=null; await subAction(ch,id) }
function ctxRename(){ renameSub.value=subMenu.value.s; renameText.value=subMenu.value.s.name; subMenu.value=null }
async function saveRename(){ const id=renameSub.value.id; renameSub.value=null; busy.value=true; try{ await call('rename-sub',{id,name:renameText.value.trim()}); await refresh() }catch{} busy.value=false }
function ctxNodes(){ const name=subMenu.value.s.name; subMenu.value=null; nodeSearch.value=''; collapsed.value={...collapsed.value,[name]:false}; page.value='proxy'; refresh() }
async function ctxEditProfile(){ const s=subMenu.value.s; subMenu.value=null; editorSubId.value=s.id; editorText.value=await call('get-sub-profile',s.id)||''; editor.value='profile' }
async function ctxCopyUrl(){ const id=subMenu.value.s.id; subMenu.value=null; const url=await call('get-sub-url',id); await copyText(url) }
function closeEditor(clearMsg){ editor.value=''; editorText.value=''; editorSubId.value=null; editorMax.value=false; if(clearMsg) msg.value='' } // 取消/关闭即清文本，配置内容不留在页面内存里
async function openKernelConfig(){ editorText.value=await call('get-kernel-config')||''; editor.value='kernel' }
async function openEditor(k){editorText.value=await call('get-global-extend',k)||'';editor.value=k}
async function saveEditor(){ if(editor.value==='traffic-log'){ try{ const r=await call('save-traffic-log',editorText.value); if(Number.isFinite(r?.size)) trafficLogSize.value=r.size; msg.value='traffic.log 已保存' }catch(e){ if(!/No handler registered/.test(e.message)) throw e; err.value='保存日志需打包一次新版主进程后生效（当前运行的是旧主进程，没有保存接口）'; return } } else if(editor.value==='kernel') await call('save-kernel-config',editorText.value); else if(editor.value==='profile') await call('save-sub-profile',{id:editorSubId.value,text:editorText.value}); else await call('save-global-extend',{kind:editor.value,text:editorText.value}); closeEditor(); await refresh().catch(()=>{}) }
async function pasteEditor(){try{editorText.value=await navigator.clipboard.readText()}catch(e){err.value='粘贴失败：剪贴板读不到，用 Cmd+V 手动粘贴'}}
function formatEditor(){editorText.value=editorText.value.split('\n').map(x=>x.trimEnd()).join('\n')}
const highlight=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/^([A-Za-z0-9_-]+)(:)/gm,'<b class=hl-key>$1</b>$2').replace(/(#.*)$/gm,'<i class=hl-com>$1</i>')
// 日志高亮（类 Markdown/代码编辑器）：日期时间、[标签]、流量数字+单位、关键词分色；先转义再上色，日志内容不进 DOM 解析
const highlightLog=t=>String(t||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?|\[[^\]]+\]|\d+(?:\.\d+)?\s*(?:TB|GB|MB|KB|B)\b|全天下载流量|下载流量|流量统计)/g,m=>/^\d{4}-/.test(m)?'<span class=hl-date>'+m+'</span>':m.startsWith('[')?'<span class=hl-tag>'+m+'</span>':/\d/.test(m)?'<span class=hl-num>'+m+'</span>':'<span class=hl-kw>'+m+'</span>')
function syncEditorScroll(e){ const w=e.target.parentElement; if(!w) return; const hl=w.querySelector('.code-hl'), nos=w.querySelector('.line-nos'); if(hl) hl.style.transform='translate('+(-e.target.scrollLeft)+'px,'+(-e.target.scrollTop)+'px)'; if(nos) nos.style.transform='translateY('+(-e.target.scrollTop)+'px)' }
const nodeSearch=ref('')
const effDelay=n=>{ if(delays.value[n]) return delays.value[n]; const g=groups.value.find(x=>x.name===n); if(!g) return 0; if(g.now && delays.value[g.now]) return delays.value[g.now]; const a=(g.all||[]).map(x=>delays.value[x]).filter(Boolean); return a.length?Math.min(...a):0 }
const filteredNodes=g=>{let a=[...(g.all||[])];const q=nodeSearch.value.trim().toLowerCase();const dm=new Map(a.map(n=>[n,effDelay(n)]));if(q){const m=q.match(/delay<([0-9]+)/);a=a.filter(n=>m?(dm.get(n)&&dm.get(n)<+m[1]):displayNode(n).toLowerCase().includes(q))}const nm=new Map(a.map(n=>[n,displayNode(n)]));a.sort((x,y)=>((dm.get(x)||1e9)-(dm.get(y)||1e9))||nm.get(x).localeCompare(nm.get(y)));return a}
// 模板里 visibleNodes/usableCount 每组被调多次，computed 一次算好整表，渲染只查表
const visibleByGroup = computed(() => { const m = {}; for (const g of groups.value) m[g.name] = filteredNodes(g).filter(n => !isFolded(n) && !isTimeoutNode(n)); return m })
const visibleNodes = g => visibleByGroup.value[g.name] || []
const usableCount = g => visibleNodes(g).length
const ruleSearch = ref(''), ruleRegex = ref(false), ruleCase = ref(false)
const dnsOverride=ref(''),ipv6=ref(false); async function saveDns(){await call('settings',{dnsOverride:dnsOverride.value,ipv6:ipv6.value});msg.value='DNS/IPv6 已保存并热更新'}
const logSearch = ref(''), logRegex = ref(false), logCase = ref(false), logPaused = ref(false), logDesc = ref(true), logClearedAt = ref(0)
function makeMatcher(text, useRegex, caseSensitive) {
  if (!text) return { fn: () => true, err: '' }
  if (useRegex) { try { const re = new RegExp(text, caseSensitive ? '' : 'i'); return { fn: v => re.test(v), err: '' } } catch (e) { return { fn: () => false, err: '正则写错了：' + e.message } } }
  const needle = caseSensitive ? text : text.toLowerCase()
  return { fn: v => (caseSensitive ? v : v.toLowerCase()).includes(needle), err: '' }
}
const ruleMatcher = computed(() => makeMatcher(ruleSearch.value, ruleRegex.value, ruleCase.value))
const ruleSearchErr = computed(() => ruleMatcher.value.err)
const filteredRules = computed(() => (rulesInfo.value?.rules || []).filter(r => ruleMatcher.value.fn(r.rule + ' ' + r.source)))
const logMatcher = computed(() => makeMatcher(logSearch.value, logRegex.value, logCase.value))
const logSearchErr = computed(() => logMatcher.value.err)
const filteredLogs = computed(() => {
  let list = logList.value.slice(logClearedAt.value)
  if (logFilter.value !== 'all') list = list.filter(l => l.level === logFilter.value)
  list = list.filter(l => logMatcher.value.fn(l.level + ' ' + l.line))
  return logDesc.value ? [...list].reverse() : list
})
const proxyGroupNow = computed(() => groups.value.find(x=>x.name==='PROXY')?.now || '')
const switchGroups = computed(() => groups.value.find(x=>x.name==='PROXY')?.all || [])
const proxyGroups = computed(() => groups.value.filter(g => switchGroups.value.includes(g.name)))
const allNodes = computed(() => [...new Set(groups.value.filter(g=>switchGroups.value.includes(g.name)).flatMap(g=>(g.all||[]).filter(n=>!smartGroups.includes(n) && !isFolded(n) && !isTimeoutNode(n))))].map(n=>[n,displayNode(n)]).sort((x,y)=>((delays.value[x[0]]||1e9)-(delays.value[y[0]]||1e9))||x[1].localeCompare(y[1])).map(x=>x[0]))
// 已隐藏计数：节点页必须说清藏了多少、为什么藏（Timeout / >500ms 慢节点），全藏时更要说明，
// 不能订阅里有节点、节点页却空着像节点丢了。计数与 visibleByGroup 同源（filtered - visible），搜索过滤时按匹配结果算。
const hiddenByGroup = computed(() => { const m = {}; for (const g of groups.value) { const f = filteredNodes(g), vis = new Set(visibleByGroup.value[g.name] || []); const hid = f.filter(n => !vis.has(n)); m[g.name] = { total: f.length, visible: f.length - hid.length, hidden: hid.length, timeout: hid.filter(n => !(effDelay(n) > 500)).length, slow: hid.filter(n => effDelay(n) > 500).length } } return m })
const hiddenStats = g => hiddenByGroup.value[g.name] || { total: 0, visible: 0, hidden: 0, timeout: 0, slow: 0 }
const hiddenText = st => [st.timeout ? `Timeout ${st.timeout} 个` : '', st.slow ? `慢节点(>500ms) ${st.slow} 个` : ''].filter(Boolean).join(' · ')
const nodeHiddenTotal = computed(() => { const seen = new Map(); for (const g of proxyGroups.value) { const vis = new Set(visibleByGroup.value[g.name] || []); for (const n of filteredNodes(g)) { if (smartGroups.includes(n)) continue; if (vis.has(n)) seen.set(n, 'visible'); else if (!seen.has(n)) seen.set(n, effDelay(n) > 500 ? 'slow' : 'timeout') } } const v = [...seen.values()]; return { total: v.length, visible: v.filter(x => x === 'visible').length, timeout: v.filter(x => x === 'timeout').length, slow: v.filter(x => x === 'slow').length, hidden: v.filter(x => x !== 'visible').length } }) // 跨组去重，同一节点在智能组+订阅组不重复计数
// 美国节点判定与主进程 isUSNode 同一套（节点名认地区，不用出口 IP）
function isHKNode(n){ return /香港|🇭🇰|Hong ?Kong|\bHK\b/i.test(String(n || '').replace(/^\[[^\]]+\]\s*/, '')) }
function isUSNode(n){ return /美国|🇺🇸|洛杉矶|纽约|硅谷|西雅图|芝加哥|达拉斯|凤凰城|圣何塞|波特兰|丹佛|亚特兰大|迈阿密|United States|\bUSA\b|\bUS\b|Los Angeles|New York|Seattle|Chicago|Dallas|San Jose|Phoenix|Portland|Denver|Atlanta|Miami|Ashburn/i.test(String(n || '').replace(/^\[[^\]]+\]\s*/, '')) }
// 最快 5 个必须含 1 个美国节点：美国 AI 工具要用美国 IP，纯按延迟取前五全是香港/日本时打不开。
// 前五里没有美国时，拿延迟最低的美国节点（没测过速的美国节点也算，标「未测」）顶掉第 5 个；订阅里真没有美国节点才不硬凑。
function fastestFive(){ const tested = allNodes.value.filter(n => delays.value[n] > 0); const pool = tested.length ? tested : allNodes.value; const top = pool.slice(0, 5)
  if (top.length && !top.some(isUSNode)) { const us = pool.find(isUSNode) || allNodes.value.find(isUSNode); if (us) { if (top.length >= 5) top[4] = us; else top.push(us) } }
  return top }
// 首页自动选择展示：最快 5 个（内部仍保底美国节点供 AI 工具，界面不写）；只展示不可点击，避免误点切换 IP 断连接
const homeFastestNodes = computed(() => fastestFive())
// 自动选择下拉：按延迟升序 10 个，200ms 以内的优先排满，不够再用更慢的补到 10 个；手动点选无感切换
const autoMenuOpen = ref(false)
// 下载流量：主进程每秒推 traffic（内核 downloadTotal 累计大小 + 差分速度，所有连接合计）；标题显示累计下载大小，曲线/当前/峰值是速度
const downHistory = ref(Array(60).fill(0))
const downTotal = ref(0)
const fmtBytes = v => { if (v == null || !Number.isFinite(v) || v <= 0) return '0'; const u = ['B','KB','MB','GB','TB']; let i = 0, n = Math.max(0, v); while (n >= 1024 && i < u.length - 1) { n /= 1024; i++ } return (i === 0 ? String(Math.round(n)) : n.toFixed(2)) + ' ' + u[i] }
const downTotalText = computed(() => fmtBytes(downTotal.value))
// 每日流量统计由主进程记账（每小时追加 traffic.log、凌晨汇总昨日），界面只显示今日/昨日/本小时
const trafficStats = ref(null)
const todayDownText = computed(() => fmtBytes(trafficStats.value?.todayDown))
const yesterdayDownText = computed(() => fmtBytes(trafficStats.value?.yesterdayDown))
const hourDownText = computed(() => fmtBytes(trafficStats.value?.hourDown))
const trafficLogPath = computed(() => trafficStats.value?.logFile || paths.value?.trafficLog || '~/Library/Application Support/VueClashMimo/logs/traffic.log')
// traffic.log 大小：打开时读一次，之后每小时整点更新一次（整点刚追加完上一小时流量）；不每秒刷新
const trafficLogSize = ref(null)
let trafficLogSizeHour = ''
const trafficLogSizeText = computed(() => trafficLogSize.value == null ? '0.00 MB' : (trafficLogSize.value / 1048576).toFixed(2) + ' MB')
const trafficLogTimeText = computed(() => { const d = new Date(nowTick.value); const prev = String(d.getHours()).padStart(2,'0') + ':00'; const next = String((d.getHours()+1)%24).padStart(2,'0') + ':00'; return '已记到 ' + prev + '，下次 ' + next + ' 追加' }) // traffic.log 每小时整点才追加上一小时，文件时间滞后是正常的，界面明说记到几点
function refreshTrafficLogSize(force) { const d = new Date(), hk = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate() + ' ' + d.getHours(); if (!force && hk === trafficLogSizeHour) return; trafficLogSizeHour = hk
  const p = trafficLogPath.value
  if (p.startsWith('/')) { fetch('file://' + encodeURI(p)).then(r => r.arrayBuffer()).then(b => { trafficLogSize.value = b.byteLength }).catch(() => { if (Number.isFinite(trafficStats.value?.logSize)) trafficLogSize.value = trafficStats.value.logSize; else if (trafficLogSize.value == null) trafficLogSize.value = 0 }); return }
  if (Number.isFinite(trafficStats.value?.logSize)) trafficLogSize.value = trafficStats.value.logSize; else if (trafficLogSize.value == null) trafficLogSize.value = 0 }
async function openTrafficLog(){ const p=trafficLogPath.value; let text=''
  try{ if(!p.startsWith('/')) throw new Error('路径未就绪'); const r=await fetch('file://'+encodeURI(p)); if(!r.ok) throw new Error('HTTP '+r.status); const buf=await r.arrayBuffer(); trafficLogSize.value=buf.byteLength; text=new TextDecoder('utf-8').decode(buf) }
  catch(e){ text=''; console.warn('traffic.log 读取失败（可能还没生成）', e) }
  if(text.length>1000000) text='# 日志太长，只显示最后 1000000 个字符\n'+text.slice(-1000000)
  editorText.value=text; editor.value='traffic-log' }
const nowText = computed(() => { const d = new Date(nowTick.value); const p = x => String(x).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) })
const downNow = computed(() => downHistory.value[downHistory.value.length - 1] || 0)
const downMBs = computed(() => (downNow.value / 1048576).toFixed(2))
const downPeakMBs = computed(() => (Math.max(0, ...downHistory.value) / 1048576).toFixed(2))
const downHalfMBs = computed(() => (Math.max(0, ...downHistory.value) / 2097152).toFixed(2))
const downSpeedClass = computed(() => { const v = downNow.value / 1048576; return v >= 5 ? 'sp-fast' : v >= 1 ? 'sp-mid' : v > 0 ? 'sp-low' : 'sp-zero' })
const downLinePoints = computed(() => { const max = Math.max(1048576, ...downHistory.value); return downHistory.value.map((v,i) => (i/(downHistory.value.length-1)*600).toFixed(1) + ',' + (86 - v/max*80).toFixed(1)).join(' ') })
const downAreaPoints = computed(() => '0,90 ' + downLinePoints.value + ' 600,90')
const autoSelectNodes = computed(() => { const tested = allNodes.value.filter(n => delays.value[n] > 0); const pool = tested.length ? tested : allNodes.value; const fast = pool.filter(n => delays.value[n] && delays.value[n] <= 200); const fastSet = new Set(fast); const rest = pool.filter(n => !fastSet.has(n)); return [...fast, ...rest].slice(0, 10) })
async function pickAutoNode(n) { autoMenuOpen.value = false; if (n && n !== currentNode.value) await select('PROXY', n) }
const currentNode = computed(() => { let n = groups.value.find(x=>x.name==='PROXY')?.now || ''; for (let i=0;i<4;i++){ const g=groups.value.find(x=>x.name===n); if(!g?.now || g.now===n) break; n=g.now } return n })
const smartGroups = ['全球智能','香港智能','AI专用']
// 组链仅内部判定当前智能组，首页不显示
const currentGroupChain = computed(() => { const chain=[]; let n=groups.value.find(x=>x.name==='PROXY')?.now||''; for(let i=0;i<5&&n;i++){ chain.push(n); const g=groups.value.find(x=>x.name===n); if(!g?.now||g.now===n) break; n=g.now } return chain })
const currentNodeSelect = computed(() => smartGroups.find(sg=>currentGroupChain.value.includes(sg)) || currentNode.value)
const coreUptime = computed(() => { if (!coreRunning.value || !coreStartedAt.value) return '0:00:00'; const sec=Math.max(0,Math.floor((nowTick.value-coreStartedAt.value)/1000)); return Math.floor(sec/3600)+':'+String(Math.floor(sec%3600/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0') })

// 国旗/地区只认节点名，不用出口 IP（出口 IP 归属地可能与节点名对不上，如新加坡节点出口查成洛杉矶）
const REGION_TABLE = [['新加坡|Singapore|\bSG\b','🇸🇬','新加坡'],['洛杉矶|Los Angeles|美国|United States|\bUS\b|硅谷|西雅图|纽约|达拉斯|芝加哥|圣何塞|凤凰城','🇺🇸','美国'],['日本|Japan|东京|大阪|\bJP\b','🇯🇵','日本'],['香港|Hong ?Kong|\bHK\b','🇭🇰','香港'],['台湾|Taiwan|台北|\bTW\b','🇹🇼','台湾'],['韩国|Korea|首尔|\bKR\b','🇰🇷','韩国'],['德国|Germany|法兰克福|\bDE\b','🇩🇪','德国'],['英国|United Kingdom|伦敦|\bGB\b|\bUK\b','🇬🇧','英国'],['法国|France|巴黎|\bFR\b','🇫🇷','法国'],['加拿大|Canada|多伦多|温哥华|\bCA\b','🇨🇦','加拿大'],['澳大利亚|Australia|悉尼|\bAU\b','🇦🇺','澳大利亚'],['印度|India|孟买|\bIN\b','🇮🇳','印度'],['荷兰|Netherlands|阿姆斯特丹|\bNL\b','🇳🇱','荷兰'],['马来西亚|Malaysia|吉隆坡|\bMY\b','🇲🇾','马来西亚'],['泰国|Thailand|曼谷|\bTH\b','🇹🇭','泰国'],['越南|Vietnam|\bVN\b','🇻🇳','越南'],['菲律宾|Philippines|马尼拉|\bPH\b','🇵🇭','菲律宾'],['印尼|Indonesia|雅加达|\bID\b','🇮🇩','印度尼西亚'],['土耳其|Turkey|\bTR\b','🇹🇷','土耳其'],['俄罗斯|Russia|莫斯科|\bRU\b','🇷🇺','俄罗斯']]
const EXTRA_REGIONS=[['澳门|Macau|Macao','🇲🇴','澳门'],['迪拜|阿联酋|Dubai|UAE','🇦🇪','阿联酋'],['以色列|Israel','🇮🇱','以色列'],['西班牙|Spain|马德里','🇪🇸','西班牙'],['意大利|Italy|米兰','🇮🇹','意大利'],['瑞士|Switzerland|苏黎世','🇨🇭','瑞士'],['瑞典|Sweden|斯德哥尔摩','🇸🇪','瑞典'],['波兰|Poland|华沙','🇵🇱','波兰'],['捷克|Czech|布拉格','🇨🇿','捷克'],['奥地利|Austria|维也纳','🇦🇹','奥地利'],['比利时|Belgium','🇧🇪','比利时'],['爱尔兰|Ireland|都柏林','🇮🇪','爱尔兰'],['芬兰|Finland','🇫🇮','芬兰'],['挪威|Norway','🇳🇴','挪威'],['丹麦|Denmark','🇩🇰','丹麦'],['葡萄牙|Portugal','🇵🇹','葡萄牙'],['希腊|Greece','🇬🇷','希腊'],['匈牙利|Hungary','🇭🇺','匈牙利'],['罗马尼亚|Romania','🇷🇴','罗马尼亚'],['乌克兰|Ukraine','🇺🇦','乌克兰'],['哈萨克斯坦|Kazakhstan','🇰🇿','哈萨克斯坦'],['柬埔寨|Cambodia','🇰🇭','柬埔寨'],['缅甸|Myanmar','🇲🇲','缅甸'],['尼泊尔|Nepal','🇳🇵','尼泊尔'],['巴基斯坦|Pakistan','🇵🇰','巴基斯坦'],['新西兰|New Zealand|奥克兰','🇳🇿','新西兰'],['巴西|Brazil|圣保罗','🇧🇷','巴西'],['墨西哥|Mexico','🇲🇽','墨西哥'],['阿根廷|Argentina','🇦🇷','阿根廷'],['智利|Chile','🇨🇱','智利'],['南非|South Africa','🇿🇦','南非'],['埃及|Egypt','🇪🇬','埃及'],['尼日利亚|Nigeria','🇳🇬','尼日利亚'],['肯尼亚|Kenya','🇰🇪','肯尼亚'],['冰岛|Iceland','🇮🇸','冰岛'],['卢森堡|Luxembourg','🇱🇺','卢森堡']]
const ALL_REGIONS=[...REGION_TABLE,...EXTRA_REGIONS]
// 节点名自带国旗就用自带的（订阅原名），没带按名字认国家补国旗，美国也补；认不出用🌐
const flagOf=n=>{const t=displayNode(n);const m=t.match(/^[\u{1F1E6}-\u{1F1FF}]{2}/u);if(m)return m[0];const hit=ALL_REGIONS.find(r=>new RegExp(r[0],'i').test(t));return hit?hit[1]:'🌐'}
const cleanNodeName=n=>displayNode(n).replace(/^[\u{1F1E6}-\u{1F1FF}]{2}\s*/u,'').replace(/^🌐\s*/,'').replace(/[\uFFFD\uFFFC]/g,'').trim()
const labelCache=new Map()
const nodeLabel=n=>{ let v=labelCache.get(n); if(v===undefined){ if(labelCache.size>2000) labelCache.clear(); v=flagOf(n)+' '+cleanNodeName(n); labelCache.set(n,v) } return v } // 国旗要扫 40+ 地区正则，节点列表每行每帧都算太浪费
const nodeRegionInfo = computed(() => { const n = displayNode(currentNode.value); const hit = ALL_REGIONS.find(r => new RegExp(r[0], 'i').test(n)); return { flag: flagOf(currentNode.value), region: hit ? hit[2] : '' } })
const flagText = computed(() => nodeRegionInfo.value.flag)
const nodeRegion = computed(() => nodeRegionInfo.value.region)
async function copyPort(){ await copyText('127.0.0.1:'+port.value) }

// ---- 首页：节点详情/协议/局域网 ----
const allowLan = ref(false), nodeDetail = ref(null)
// 八协议均由打包的 mihomo v1.19.35 内核真支持（2026-12-20 逐个用内核 -t 验过配置可加载）；
// type 是订阅 YAML 里要写的真值：Shadowsocks 必须写 ss（写 shadowsocks 内核报错），模板字段按各协议真字段写。
const protocols = [
  { label: 'VLESS', type: 'vless', template: 'name: 节点名\ntype: vless\nserver: 服务器地址\nport: 443\nuuid: 你的UUID\nnetwork: tcp\ntls: true\nservername: 域名\nudp: true' },
  { label: 'VMess', type: 'vmess', template: 'name: 节点名\ntype: vmess\nserver: 服务器地址\nport: 443\nuuid: 你的UUID\nalterId: 0\ncipher: auto\ntls: true\nservername: 域名\nnetwork: tcp\nudp: true' },
  { label: 'Trojan', type: 'trojan', template: 'name: 节点名\ntype: trojan\nserver: 服务器地址\nport: 443\npassword: 你的密码\nsni: 域名\nudp: true' },
  { label: 'Shadowsocks', type: 'ss', template: 'name: 节点名\ntype: ss\nserver: 服务器地址\nport: 8388\ncipher: aes-128-gcm\npassword: 你的密码\nudp: true' },
  { label: 'Hysteria2', type: 'hysteria2', template: 'name: 节点名\ntype: hysteria2\nserver: 服务器地址\nport: 443\npassword: 你的密码\nsni: 域名' },
  { label: 'TUIC', type: 'tuic', template: 'name: 节点名\ntype: tuic\nserver: 服务器地址\nport: 443\nuuid: 你的UUID\npassword: 你的密码\nsni: 域名\ncongestion-controller: bbr\nalpn: [h3]' },
  { label: 'WireGuard', type: 'wireguard', template: 'name: 节点名\ntype: wireguard\nserver: 服务器地址\nport: 51820\nprivate-key: 你的私钥\npublic-key: 服务器公钥\nip: 172.16.0.2\nudp: true' },
  { label: 'AnyTLS', type: 'anytls', template: 'name: 节点名\ntype: anytls\nserver: 服务器地址\nport: 443\npassword: 你的密码\nsni: 域名\nudp: true' },
  { label: 'HTTP', type: 'http', template: 'name: 节点名\ntype: http\nserver: 服务器地址\nport: 8080\nusername: 用户名（没有可删）\npassword: 密码（没有可删）\ntls: false' },
  { label: 'SOCKS5', type: 'socks5', template: 'name: 节点名\ntype: socks5\nserver: 服务器地址\nport: 1080\nusername: 用户名（没有可删）\npassword: 密码（没有可删）\nudp: true' },
]
// 订阅实际协议构成：聚合所有订阅的 types（主进程按订阅原文统计），不是界面写死的
const subProtocolCounts = computed(() => { const c={}; for(const s of subs.value) for(const [k,v] of Object.entries(s.types||{})) c[k==='shadowsocks'?'ss':k]=(c[k==='shadowsocks'?'ss':k]||0)+v; return c })
const subProtocolKinds = computed(() => protocols.filter(p=>subProtocolCounts.value[p.type]).length)
const currentProtocol = computed(() => { const t = String(nodeDetail.value?.type || nodeTypes.value[currentNode.value] || '').toLowerCase(); return t === 'shadowsocks' ? 'ss' : t })
const localIp = computed(() => (eth.value?.active && eth.value?.ip) || wifi.value?.ip || eth.value?.ip || '')
const lastDelayAt = ref('')
const apiInvoke = (ch, arg) => { if (!window.api?.invoke) return Promise.reject(new Error('接口未加载（preload 没挂上），订阅还在本机没丢；请 Cmd+Q 完全退出 VueClashMimo 再重新打开')); return window.api.invoke(ch, arg) }
async function copyText(t){ if(!t) return false; try{ await apiInvoke('copy-text', String(t)); msg.value='已复制'; return true }catch{ try{ await navigator.clipboard.writeText(String(t)); return true }catch{ err.value='复制失败'; return false } } }
async function copyProtocol(pr){ if (!pr) return; if (await copyText(pr.template)) { copiedProto.value=pr.label; setTimeout(()=>{ if(copiedProto.value===pr.label) copiedProto.value='' }, 2500) } }
async function toggleLan(){ allowLan.value=!allowLan.value; await call('settings',{allowLan:allowLan.value}); msg.value=allowLan.value?'已允许局域网连接':'已关闭局域网连接' }
async function pickDns(e){ if(e.target.value==='custom'){ page.value='settings'; refresh() } else { dnsOverride.value=''; await saveDns() } }
async function loadNodeDetail(){ const name = currentNode.value; if (!name) { nodeDetail.value = null; return } try{ const d = await apiInvoke('node-detail', name); if (currentNode.value === name) nodeDetail.value = d }catch{ /* 查失败保留上次详情，不闪空 */ } }
const pageTitle = computed(() => ({home:'首页',proxy:'节点',sub:'订阅',rules:'规则',logs:'日志',settings:'设置'})[page.value])
// 延迟浅色配色：≤200 绿三档(≤66浅绿/≤133青绿/≤200葱绿)、201–300 浅蓝三档(≤233/≤266/≤300)、>300 浅黄；>500 折叠不展示（见 isFolded）
const delayClass = d => !d?'timeout':d<=66?'g1':d<=133?'g2':d<=200?'g3':d<=233?'b1':d<=266?'b2':d<=300?'b3':'slow'
// 节点名清洗：订阅下载旧版按分片解码，emoji/汉字被切开会留下 �(U+FFFD) 黑菱形问号，显示前全清掉再补国旗
const displayNode = n => String(n || '').replace(/^\[[^\]]+\]\s*/, '').replace(/[\uFFFD\uFFFC\u0000-\u001F\u007F]/g, '').replace(/\s{2,}/g, ' ').trim() // 只显示节点名，不显示 [订阅名] 前缀
const dragIdx=ref(-1); async function dropSub(idx){if(dragIdx.value<0||dragIdx.value===idx)return;const a=[...subs.value];const [x]=a.splice(dragIdx.value,1);a.splice(idx,0,x);subs.value=a;dragIdx.value=-1;await call('reorder-subs',a.map(x=>x.id))}
const fmtExpire=v=>{if(!v)return '';const d=new Date(v);return isNaN(d)?String(v).slice(0,10):d.toISOString().slice(0,10)}
const paths = ref(null)
const fmtTypes = t => Object.entries(t || {}).sort((a,b)=>b[1]-a[1]).map(([k,v]) => (k==='ss'?'Shadowsocks':k) + ' ' + v).join(' · ')
const pct = s => s && s.total ? Math.min(100, Math.round(s.used / s.total * 100)) : 0
const fmtGB = n => (n ? String(parseFloat((n/1024**3).toFixed(2))) : '0') + 'GB'
async function loadSubUrls(){ const m={...subUrls.value}; await Promise.all(subs.value.map(async x=>{ try{ m[x.id]=await apiInvoke('get-sub-url',x.id)||'' }catch{ m[x.id]='' } })); subUrls.value=m }
// get-* 是读数据（config/订阅原文/链接），返回值绝不能当提示文字打到页面上
async function call(ch, arg) { err.value=''; try { const r = await apiInvoke(ch, arg); if (typeof r === 'string' && !ch.startsWith('get-') && ch !== 'toggle' && ch !== 'tun') msg.value = r; return r } catch(e) { err.value = e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); throw e } } // 系统代理/TUN 开关不弹任何提示，开关状态本身就是反馈；真出错仍走 err 红字
async function loadIpInfo(manual) { if (!running.value && !tun.value) { if (manual) err.value='系统代理/TUN 未开，内核未运行，不查代理 IP（已记 error.log）'; return } if (!subs.value.length) { ipInfo.value=null; return }
  // 只在切换节点时更新：同节点已查过/正在查就不重复查（挂载时 doRefresh 与 onMounted、切换时 refresh 与 seamlessSwitch 会各调一次，原来每次都真查两遍）；手动点刷新才强制重查
  if (!manual && (ipLoading.value || (ipInfo.value && lastIpQueriedNode === currentNode.value))) return
  const node = currentNode.value; lastIpQueriedNode = node; const seq=++ipSeq; ipLoading.value=true
  try { const r=await apiInvoke('proxy-info'); if(seq!==ipSeq) return; if(r && r.ok===false) throw new Error(r.err||'查询失败'); ipInfo.value=r; ipInfoAt.value=new Date().toLocaleTimeString(); ipCache = { node, info: r }; try { localStorage.setItem('clashmimo-v1-ip-cache', JSON.stringify(ipCache)) } catch {} }
  catch(e){ /* 查询失败不提示（主进程已写日志）：保留上次结果，同节点不重试，等下次切换节点或手动刷新再查 */ }
  finally{ if(seq===ipSeq) ipLoading.value=false } }
async function loadRules() { try { rulesInfo.value = await apiInvoke('rules-info') } catch (e) { console.warn('规则读取失败', e); if (page.value === 'rules') err.value = '规则读取失败：' + String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') } }
async function addRule() { try { await call('add-rule', newRule.value); newRule.value=''; await loadRules() } catch {} }
async function delRule(r) { try { await call('delete-rule', r); await loadRules() } catch {} }
async function restoreRules() { try { await call('restore-rules'); await loadRules() } catch {} }
async function clearLogs(){await call('clear-logs');logList.value=[];logCounts.value={};logClearedAt.value=0}
async function loadLogs() { try { const r = await apiInvoke('logs'); logList.value = r.logs; logCounts.value = r.counts; logLevel.value = r.logLevel } catch (e) { console.warn('日志读取失败', e); if (page.value === 'logs') err.value = '日志读取失败：' + String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') } }
async function saveLogLevel() { await call('settings', { logLevel: logLevel.value }) }
let networkInFlight = false
async function loadNetwork(force) { if (networkInFlight && !force) return; networkInFlight = true; try { const n = await apiInvoke('network-info', !!force); wifi.value = n.wifi; ethernet.value = n.ethernet || [] } catch(e) { wifi.value = { ok:false, err:e.message } } finally { networkInFlight = false } }
// refresh 合并：3 秒定时器与手动操作撞车时不并发跑两遍；进行中再调只排队补跑一次，保证操作后状态不丢
let refreshPromise = null, refreshQueued = false
let wasProxyOn = null // null=还没判定过（启动时代理已开也算刚开启，要自动测速后才隐藏）
const scheduleAutoDelayTest = (tries = 0) => setTimeout(() => { if (!(running.value || tun.value)) return; if (testing.value.size) { if (tries < 10) scheduleAutoDelayTest(tries + 1); return } testDelay('全部') }, tries ? 1000 : 0)
function refresh() { if (refreshPromise) { refreshQueued = true; return refreshPromise } refreshPromise = (async () => { do { refreshQueued = false; await doRefresh() } while (refreshQueued) })().finally(() => { refreshPromise = null }); return refreshPromise }
let lastSubsSig = '', lastProxiesSig = '', lastRulesAt = 0, lastDetailNode = ''
async function doRefresh() {
  const s = await call('state'); running.value = s.running; coreRunning.value = !!s.coreRunning; coreStartedAt.value = s.coreStartedAt || 0; nowTick.value = Date.now(); mode.value = s.mode; sub.value = s.subscription; const subsSig = JSON.stringify(s.subscriptions || []); if (subsSig !== lastSubsSig) { lastSubsSig = subsSig; subs.value = s.subscriptions || []; loadSubUrls() } currentSubId.value = s.currentSubId; port.value = s.port; autostart.value = s.autostart; tun.value = !!s.tun; forcedApps.value = s.forcedProxyApps || []; dnsOverride.value=s.dnsOverride||''; ipv6.value=!!s.ipv6; allowLan.value=!!s.allowLan; paths.value=s.paths||null; if (s.traffic) trafficStats.value = s.traffic
  if (!version.value || version.value.includes('启动中')) version.value = (await call('version')).version || ''; logLevel.value = s.logLevel || 'warning' // 内核版本定下来后不再每 3 秒问一遍
  // 规则全量列表不每 3 秒拉：首页只要统计数，15 秒刷一次够；规则页同理（加/删规则后会主动 loadRules）
  if ((page.value==='rules' || page.value==='home') && Date.now() - lastRulesAt > 15000) { lastRulesAt = Date.now(); loadRules() }
  if (page.value==='logs' && !logPaused.value) loadLogs()
  // 内核启动自动运行；没起来时主进程按订阅原文返回分组/节点，打开即显示，不等系统代理
  const p = await call('proxies')
  // 分组/订阅没变就不换新数组，避免每 3 秒全量重渲染（最快五/下拉排序等 computed 跟着重算）
  const proxiesSig = JSON.stringify(Object.values(p.proxies || {}).map(x => [x.name, x.now || '', (x.all || []).join(',')]))
  if (proxiesSig !== lastProxiesSig) { lastProxiesSig = proxiesSig; groups.value = Object.values(p.proxies || {}).filter(x => x.all && x.all.length); nodeTypes.value = Object.fromEntries(Object.values(p.proxies||{}).map(x=>[x.name,x.type||''])) }
  let delaysChanged = false; const nextDelays = { ...delays.value }
  for (const x of Object.values(p.proxies||{})) { const h=x.history||[]; const d = h.length ? h[h.length-1].delay : 0; if (h.length && nextDelays[x.name] !== d) { nextDelays[x.name] = d; delaysChanged = true } } // history 里 delay=0 是测过连不通，也要记下；是否隐藏看 hidingActive（代理/TUN 开且本次测速后）
  if (delaysChanged) delays.value = nextDelays
  if (currentNode.value && currentNode.value !== lastNodeForIp) { lastNodeForIp = currentNode.value
    if (!ipInfo.value && ipCache?.node === currentNode.value && ipCache.info?.ip) { ipInfo.value = ipCache.info; lastIpQueriedNode = currentNode.value } // 热更新重挂载同节点恢复缓存，不查
    else loadIpInfo() } // 节点真变了才查，保留旧 IP 显示直到新结果回来，不闪空白/断开；无定时查询
  const hist = p.proxies?.[currentNode.value]?.history || []
  delayMs.value = delays.value[currentNode.value] || hist[hist.length - 1]?.delay || 0
  if (currentNode.value !== lastDetailNode) { lastDetailNode = currentNode.value; loadNodeDetail() } // 节点没变不每 3 秒查详情（主进程要翻订阅原文）
  // 开系统代理/TUN 后自动测速，测完才隐藏 Timeout/慢节点；关着全部显示。自动测速没测成（内核/端口问题）不隐藏、不重试刷屏，原因显示在节点页
  const proxyOn = !!(running.value || tun.value)
  if (!proxyOn) { wasProxyOn = false; hideArmed.value = false }
  else if (wasProxyOn !== true && !subs.value.length) { wasProxyOn = true; hideArmed.value = false }
  else if (wasProxyOn !== true && proxyGroups.value.length) { wasProxyOn = true; hideArmed.value = false; scheduleAutoDelayTest() }
  maybeAutoSwitch() // 延迟数据更新后才判定：美国 ≤300 不动、>300/连不通才换、香港兜底
}
async function toggle() { if (busy.value) return; if (!running.value && !subs.value.length) { msg.value=''; err.value='没有订阅，不能打开系统代理：先到「订阅」页导入订阅链接（错误已记入日志）'; page.value='sub'; return } busy.value = true; msg.value = ''; toggleError.value=''; try { await call('toggle', !running.value); await refresh() } catch(e) { msg.value=''; toggleError.value='打开失败：'+String(e?.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'')+'（系统代理已回滚未指向本软件，网络不受影响；详情记入 error.log）'; await refresh().catch(()=>{}) } busy.value = false }
async function toggleTun() { if (busy.value) return; busy.value = true; msg.value = ''; toggleError.value=''; try { await call('tun', !tun.value); await refresh() } catch(e) { toggleError.value='TUN 操作失败：'+String(e?.message||e).replace(/^Error invoking remote method '[^']+': (Error: )?/,'')+'（详情记入 error.log）'; await refresh().catch(()=>{}) } busy.value = false }
// 无感切换：先预热新节点（delay 拨号建连+DNS），再只改选择器指向；不关现有连接、不重启内核、不动系统代理。
// 切换中不设 busy、不清旧 IP，状态显示「切换中…」而非断开；旧连接走旧节点自然结束，新请求走新节点。
async function seamlessSwitch(target, doSwitch) {
  if (switching.value) return
  switching.value = true; msg.value = ''
  try {
    if (target && !smartGroups.includes(target) && !groups.value.some(x => x.name === target)) {
      const warm = apiInvoke('delay', target).then(r => { const d = normDelayResult(r).delays; if (d[target]) delays.value = { ...delays.value, ...d } }).catch(() => {}) // 预热没测成不记 Timeout、不打扰切换
      await Promise.race([warm, new Promise(r => setTimeout(r, 1800))]) // 预热最多等1.8s，超时照常切不卡住
    }
    await doSwitch()
    await refresh(); loadIpInfo()
  } catch {} finally { switching.value = false }
}
// 粘性自动选择（只管「全球智能」）：当前美国节点 ≤300ms 不动（≤200 更不用切），不因别的节点快几十 ms 就换 IP；
 // 美国 >300ms 或连不通才换：优先 ≤300ms 的最快美国，美国全不可用才换香港；已在香港时美国 ≤200ms 才切回（200/300 迟滞防来回跳）。
 // 全球智能在主进程是 select 组（旧主进程还是 url-test 时 type 不是 Selector，直接跳过不乱切）；手动选的节点不在此列，永不自动动。
let lastAutoSwitchAt = 0
function autoSwitchTarget(cur, pool, dl) {
  const best = pred => pool.filter(n => n !== cur && pred(n) && dl[n] > 0).sort((a, b) => dl[a] - dl[b])[0] || ''
  const bestUS = best(isUSNode), bestHK = best(isHKNode)
  const d = dl[cur] || 0, tested = cur in dl
  if (isUSNode(cur)) {
    if (!tested || (d > 0 && d <= 300)) return ''
    return (bestUS && dl[bestUS] <= 300) ? bestUS : (bestHK && (!d || dl[bestHK] < d) ? bestHK : '')
  }
  if (isHKNode(cur)) {
    if (bestUS && dl[bestUS] <= 200) return bestUS
    if (tested && (!d || d > 300) && bestUS && dl[bestUS] <= 300) return bestUS
  }
  return ''
}
function maybeAutoSwitch() {
  if (!coreRunning.value || switching.value || busy.value || testing.value.size) return
  if (!currentGroupChain.value.includes('全球智能') || nodeTypes.value['全球智能'] !== 'Selector') return
  if (Date.now() - lastAutoSwitchAt < 60000) return
  const cur = currentNode.value; if (!cur || smartGroups.includes(cur)) return
  const pool = groups.value.find(x => x.name === '全球智能')?.all || []
  const target = autoSwitchTarget(cur, pool, delays.value)
  if (!target) return
  lastAutoSwitchAt = Date.now()
  seamlessSwitch(target, async () => { await apiInvoke('select-proxy', { group: '全球智能', name: target }) })
}
async function setMode(m) { mode.value = m; await call('mode', m) }
async function importSub() { if (!subUrl.value) return; busy.value = true; try { const r = await call('import-sub', {url: subUrl.value, name: subName.value}); msg.value = r.msg; subUrl.value=''; subName.value=''; await refresh() } catch {} busy.value = false }
async function pasteSub() { try { subUrl.value = (await navigator.clipboard.readText()).trim() } catch (e) { err.value = '粘贴失败：剪贴板读不到，用 Cmd+V 手动粘贴订阅链接' } }
async function refreshAllSubs() { busy.value = true; let fail = 0; for (const s of subs.value) { try { await call('refresh-sub', s.id) } catch { fail++ } } await refresh().catch(()=>{}); if (fail) err.value = `全部更新：${subs.value.length - fail} 个成功，${fail} 个失败（原因看日志）`; busy.value = false }
async function subAction(ch, id) { if (ch === 'switch-sub') msg.value = ''; busy.value = true; try { await call(ch, id); await refresh() } catch {} busy.value = false }
const isActiveNode = (g, n) => g.now === n || currentNode.value === n
async function select(g, n) {
  await seamlessSwitch(n, async () => { if (groups.value.some(x => x.name === n)) await call('select-proxy', {group:g, name:n}); else await call('select-node', n) })
}
async function testDelay(g) {
  if (testing.value.size) return
  // 先把要测的节点全部切到 test…（含平时隐藏的 Timeout/慢节点，手动测试时才临时显示一起测，通了回来、仍连不通继续隐藏）
  const names = g === '全部' ? [...new Set(proxyGroups.value.flatMap(x => x.all || []))] : [...(groups.value.find(x => x.name === g)?.all || [])]
  testing.value = new Set(names); msg.value = ''; delayError.value = ''
  const t0 = Date.now()
  try {
    const r = normDelayResult(await call('delay', g))
    const wait = 1000 - (Date.now() - t0); if (wait > 0) await new Promise(r2 => setTimeout(r2, wait)) // test 至少显示 1 秒再更新
    const d = r.delays // 只含真测到的（0=节点真 Timeout）；内核未起/端口冲突没测成的节点不在里面，不写 delay=0、不记计数、不隐藏
    if (Object.keys(d).length) { delays.value = { ...delays.value, ...d }; recordDelayResults(d); hideArmed.value = true } // 真测到了才允许隐藏（且还要代理/TUN 开着，见 hidingActive）；全没测成不藏
    if (currentNode.value in d) { delayMs.value = d[currentNode.value] || 0; lastDelayAt.value = new Date().toLocaleTimeString() }
    if (r.error) { delayError.value = r.error; err.value = r.error } // 界面明说 + error.log 落一份
  } catch (e) { delayError.value = '测速没测成：' + String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') + '。这次不记 Timeout，节点不会被隐藏' } finally { testing.value = new Set() }
}
async function testCurrentNode() { if (!currentNode.value || busy.value || testing.value.size) return; busy.value = true; testing.value = new Set([currentNode.value]); delayError.value = ''; const t0 = Date.now(); try { const r = normDelayResult(await call('delay', currentNode.value)); const wait = 1000 - (Date.now() - t0); if (wait > 0) await new Promise(r2 => setTimeout(r2, wait)); const d = r.delays; if (currentNode.value in d) { delays.value = {...delays.value, ...d}; recordDelayResults(d); delayMs.value = d[currentNode.value] || 0; lastDelayAt.value = new Date().toLocaleTimeString() } if (r.error) { delayError.value = r.error; err.value = r.error } } catch (e) { delayError.value = '测速没测成：' + String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') + '。这次不记 Timeout，节点不会被隐藏' } testing.value = new Set(); busy.value = false } // 没测成保留原延迟显示，不改成 Timeout
async function saveSettings() { await call('settings', {port: port.value, autostart: autostart.value}) }
// 定时器/监听句柄全保存，卸载时清理：热更新重挂载不叠加（traffic 监听 preload 没暴露 off，用 disposed 守卫挡住旧回调）
let disposed = false, networkTimer = null, refreshTimer = null, clockTimer = null, trafficOff = null
const onDocClick = e => { if (!e.target.closest?.('.p-auto-wrap')) autoMenuOpen.value = false }
// 点 X 关闭动画（热更新版）：旧主进程没拦截 close、窗口直接销毁像闪退，界面层用 beforeunload 先拦住，
// 240ms 缩小+下沉+淡出收下去再真关。热更新重载不能误拦：轮询 index.html 内容，变了说明主进程马上要
// loadFile 热刷新，放行；Cmd+Q 退出也放行不拦。打包新版主进程后 close 被主进程拦截 hide，本逻辑不触发。
let allowUnload = false, hotReloadPending = false, indexSig = '', hotPollTimer = null, closeTimer = null
async function checkHotIndex(){ if (disposed || document.hidden || closingWindow.value || hotReloadPending) return; try { const t = await (await fetch(location.href, { cache: 'no-store' })).text(); if (!indexSig) indexSig = t; else if (t !== indexSig) hotReloadPending = true } catch {} }
const onBeforeUnload = e => { if (allowUnload || hotReloadPending) return; e.preventDefault(); e.returnValue = false; if (closingWindow.value) return; closingWindow.value = true; closeTimer = setTimeout(() => { allowUnload = true; window.close() }, 240) }
const onQuitKey = e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'q') allowUnload = true }
onMounted(() => { trafficOff = window.api?.on?.('traffic', t => { if (disposed) return; const hist = downHistory.value; hist.push(Math.max(0, t?.down || 0)); hist.shift(); if (Number.isFinite(t?.downTotal)) downTotal.value = Math.max(0, t.downTotal); if (Number.isFinite(t?.todayDown)) trafficStats.value = t }); clockTimer = setInterval(() => { nowTick.value = Date.now(); refreshTrafficLogSize(false) }, 1000); document.addEventListener('click', onDocClick); window.addEventListener('beforeunload', onBeforeUnload); window.addEventListener('keydown', onQuitKey); checkHotIndex(); hotPollTimer = setInterval(checkHotIndex, 2000); refresh().then(() => { refreshTrafficLogSize(true); loadIpInfo() }).catch(() => {}); networkTimer = setInterval(() => { if (!document.hidden) loadNetwork(false) }, 5000); refreshTimer = setInterval(() => { nowTick.value = Date.now(); if (!busy.value && !document.hidden) refresh().catch(()=>{}) }, 3000) })
onUnmounted(() => { disposed = true; trafficOff?.(); clearInterval(networkTimer); clearInterval(refreshTimer); clearInterval(clockTimer); clearInterval(hotPollTimer); clearTimeout(closeTimer); document.removeEventListener('click', onDocClick); window.removeEventListener('beforeunload', onBeforeUnload); window.removeEventListener('keydown', onQuitKey) })
</script>
<style>
/* 照 Clash Verge 源码布局与主题（_theme.tsx / layout.scss / page.scss / enhanced-card），logo 用自己的，不抄 Clash 图标 */
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei UI","Microsoft YaHei",Roboto,"Helvetica Neue",Arial,sans-serif;background:#F5F5F5;color:#000}
.layout{display:flex;height:100vh;overflow:hidden}
/* 侧栏：宽200px，右边框，logo区58px，菜单居中粗体，底部流量 */
aside{width:200px;flex:0 0 200px;background:#F5F5F5;border-right:1px solid #0000001f;padding:0 0 8px;display:flex;flex-direction:column;user-select:none}
.logo{flex:0 0 58px;display:flex;align-items:center;gap:8px;padding:0 20px;font-weight:700;font-size:17px}
.logo-mark{width:36px;height:36px;flex:none;border-radius:10px;background:linear-gradient(135deg,#0e7490,#3730a3);color:#fff;display:flex;align-items:center;justify-content:center;font-size:18px}
aside nav{flex:1;overflow-y:auto;padding-top:4px}
aside nav button{position:relative;display:flex;align-items:center;gap:4px;width:calc(100% - 20px);margin:4px 10px;padding:8px;border:0;border-radius:16px;background:transparent;font-size:14px;cursor:pointer;color:#000}
aside nav button:hover{background:#007aff14}
aside nav button.active{background:#007aff26}
.menu-icon{width:24px;flex:none;text-align:center;font-size:16px;margin-left:6px}
.menu-text{font-weight:700;text-align:left}
/* 右侧：页头58px + 内容滚动区（上下10px，左右各留10px） */
main{flex:1;min-width:0;display:flex;flex-direction:column}
.page-head{flex:0 0 58px;display:flex;align-items:center;justify-content:space-between;padding:0 20px;border-bottom:1px solid #0000001f}
.page-head h1{font-size:18px;margin:0}
.head-actions{display:flex;align-items:center;gap:8px}
.ver{color:#3C3C4399;font-size:13px}
.page-body{flex:1;overflow:auto;padding:10px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}
@media (max-width:900px){.grid{grid-template-columns:1fr}}
/* 卡片照 EnhancedCard：白底圆角16，卡头图标盒38px+标题18px+底边框，卡身内边距16 */
.card{background:#fff;border-radius:16px;height:100%;display:flex;flex-direction:column}
.card-head{display:flex;align-items:center;gap:12px;padding:8px 16px;border-bottom:1px solid #0000001f}
.card-head h2{font-size:18px;font-weight:500;margin:0;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.icon-box{width:38px;height:38px;flex:none;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:18px}
.icon-box.blue{background:#007aff1f;color:#007AFF}
.icon-box.green{background:#06943d1f;color:#06943D}.icon-box.orange{background:#ff95001f;color:#FF9500}.icon-box svg{width:24px;height:24px;fill:currentColor}.span2{grid-column:span 2}@media(max-width:900px){.span2{grid-column:span 1}}.kv.divider{border-bottom:1px solid #0000001f;padding-bottom:8px}.network-mode-row{flex-direction:row;align-items:center;flex-wrap:wrap;gap:16px 28px}.switch-inline,.mode-inline{display:flex;align-items:center;gap:12px;font-size:14px}.mode-inline{flex:1;min-width:320px}.mode-inline .mode-row{flex:1;padding:0}.forced{flex-basis:100%}.ip-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 32px}.ip-grid small{grid-column:span 2}@media(max-width:900px){.ip-grid{grid-template-columns:1fr}.ip-grid small{grid-column:span 1}}
.icon-btn{border:0;background:transparent;font-size:28px;line-height:1;padding:8px 12px;min-width:48px;min-height:44px;cursor:pointer;border-radius:10px}
.icon-btn:hover{background:#007aff14}
.card-body{padding:16px;display:flex;flex-direction:column;gap:8px;flex:1}
.card-body small{color:#3C3C4399;line-height:1.6}
.kv{display:flex;justify-content:space-between;gap:12px;font-size:14px}
.kv span{color:#3C3C4399;flex:none}.kv b{font-weight:500;text-align:right}
.progress{height:8px;border-radius:4px;background:#007aff1f;overflow:hidden}
.progress i{display:block;height:100%;background:#007AFF;border-radius:4px}
.proxy-now{display:flex;align-items:center;gap:8px}
.proxy-now-name{font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* 开关行与模式按钮照 proxy-tun-card / clash-mode-card */
.switch-row,.setting-row{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px;padding:5px 0}
.switch{width:46px;height:28px;flex:none;border:0;border-radius:999px;background:#d1d1d6;cursor:pointer;padding:2px;transition:background .2s}
.switch i{display:block;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 1px 3px #0003;transition:transform .2s}
.switch.on{background:#007AFF}.switch.on i{transform:translateX(18px)}
.switch.pending{opacity:.75}
.big-select{flex:1;font-size:15px}
.mode-row{display:flex;gap:8px;justify-content:center;padding:8px 0}
.mode-btn{flex:1;padding:10px 16px;border:0;border-radius:12px;background:#F5F5F5;font-size:14px;cursor:pointer}
.mode-btn.active{background:#007AFF;color:#fff;font-weight:600;box-shadow:0 2px 6px #007aff55}
.mode-desc{width:95%;margin:8px auto 0;text-align:center;color:#3C3C4399;font-size:12px;padding:7px;border:1px solid #007AFF;border-radius:8px;background:#F5F5F5}
/* 通用按钮：描边/实心照 MUI Button，按钮组照代理页头 */
button{padding:6px 16px;border:1px solid #007aff80;border-radius:8px;background:transparent;color:#007AFF;cursor:pointer;font-size:14px}
button:hover{background:#007aff0d}
button.contained{background:#007AFF;color:#fff;border-color:#007AFF;font-weight:600}
button:disabled{opacity:.45;cursor:default}
.btn-group{display:flex}
.btn-group button{border-radius:0;margin-left:-1px}
.btn-group button:first-child{border-radius:8px 0 0 8px;margin-left:0}
.btn-group button:last-child{border-radius:0 8px 8px 0}
.btn-group.small button{padding:4px 12px;font-size:13px}
input{flex:1;min-width:0;padding:8px 12px;border:1px solid #0000003b;border-radius:8px;font-size:14px;background:#fff;outline:none}
input:focus{border-color:#007AFF}
select{max-width:72%;padding:10px 12px;min-height:44px;border:1px solid #0000003b;border-radius:8px;background:#fff;font-size:13px}
/* 代理页：分组头 + 节点小卡（高56圆角12，选中左侧3px主色条+主色15%底） */
.group{background:#fff;border-radius:16px;margin-bottom:12px;padding:8px 16px 16px}
.group-head{display:flex;align-items:center;gap:12px;padding:8px 0;cursor:pointer}
.group-head b{font-size:15px}
.group-now{flex:1;color:#3C3C4399;font-size:13px;white-space:normal;word-break:break-all;line-height:1.35}
.nodes{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
.node{height:56px;border:0;border-radius:12px;background:#F5F5F5;padding:0 8px 0 12px;display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left;color:#000}
.node:hover{background:#007aff0d}
.node.active{background:#007aff26;border-left:3px solid #007AFF;padding-left:9px}
.node-main{display:flex;flex-direction:column;overflow:hidden}.node-name{font-size:14px;white-space:normal;overflow:visible;word-break:break-all;line-height:1.35}.node-type{font-size:11px;color:#3C3C4399;margin-top:4px;text-transform:uppercase}
.delay{font-size:12px;font-weight:600;flex:none;padding:2px 8px;border-radius:999px}
.delay.g1{color:#3F6212;background:#ECFCCB}.delay.g2{color:#0F766E;background:#CCFBF1}.delay.g3{color:#15803D;background:#BBF7D0}.delay.b1{color:#0369A1;background:#E0F2FE}.delay.b2{color:#075985;background:#BAE6FD}.delay.b3{color:#1D4ED8;background:#BFDBFE}.delay.slow{color:#92400E;background:#FEF3C7}.delay.timeout{color:#991B1B;background:#FEE2E2}.delay.untested{color:#0369A1;background:#E0F2FE}.delay-num.g1{color:#84CC16}.delay-num.g2{color:#14B8A6}.delay-num.g3{color:#22C55E}.delay-num.b1{color:#38BDF8}.delay-num.b2{color:#0EA5E9}.delay-num.b3{color:#3B82F6}.delay-num.slow{color:#F59E0B}.delay-num.timeout{color:#EF4444}.clash-logo{display:inline-flex;width:36px;height:36px}.clash-logo svg{width:36px;height:36px}
/* 订阅页 1:1 Clash profiles：导入行 pt8 mb4 mx10 高36 gap8，按钮圆角6；卡网格 gap8 px4；卡 padding8/16 圆角8 白底，选中左侧3px主色条 */
.head-icon{border:0;background:transparent;font-size:20px;padding:6px;cursor:pointer;border-radius:50%;color:#000}
.head-icon:hover{background:#007aff14}
.import-row{display:flex;gap:8px;align-items:center;margin:0 10px 4px;padding-top:8px;height:44px}
.import-row.name-row{padding-top:0;height:36px}
.url-box{flex:1;position:relative;display:flex}
.url-box input{flex:1;height:36px;padding-right:36px}
.url-icon{position:absolute;right:4px;top:50%;transform:translateY(-50%);border:0;background:transparent;padding:4px;font-size:15px;color:#3C3C4399;cursor:pointer}
.import-btn{height:36px;border-radius:6px;padding:0 16px;flex:none}
.sub-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(clamp(260px,calc((100% - 24px)/4),480px),1fr));gap:8px;padding:8px 4px 12px;margin:0 6px}
.sub-card{position:relative;background:#fff;border-radius:8px;padding:8px 16px;cursor:pointer;color:#3C3C4399;box-sizing:border-box}
.sub-card.selected{border-left:3px solid #007AFF;margin-left:-3px;width:calc(100% + 3px);padding-left:13px}
.sub-head{position:relative;display:flex;align-items:center}
.sub-head .drag{margin-left:-6px;cursor:move;color:#000;font-size:15px}
.sub-head h2{font-size:18px;font-weight:600;line-height:26px;margin:0;width:calc(100% - 36px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#000}
.sub-card.selected .sub-head h2{color:#007AFF}
.sub-refresh{position:absolute;top:-1px;right:-5px;border:0;background:transparent;padding:3px;font-size:17px;color:#000;cursor:pointer}
.sub-line{height:26px;display:flex;align-items:center;justify-content:space-between;font-size:14px}
.sub-updated{text-align:right}
.sub-progress{height:4px;border-radius:2px;margin:2px 0 4px}
.sub-del{position:absolute;right:8px;bottom:14px;border:0;background:transparent;color:#FF3B30;font-size:12px;padding:2px 4px;cursor:pointer;opacity:0}
.sub-card:hover .sub-del{opacity:1}
/* 设置页：分组盒 + 标题16粗体 + 行式设置项 */
.setting-box{padding:8px 16px 12px;margin-bottom:12px;height:auto}
.setting-box h3{font-size:16px;font-weight:700;margin:8px 0 4px}
.setting-row{padding:5px 8px;border-radius:8px}
.setting-row:hover{background:#0000000a}
.setting-row.clickable{cursor:pointer}
.setting-row b{font-weight:500}
.chev{color:#3C3C4399;font-size:18px}
.port-edit{display:flex;gap:6px;align-items:center}
.port-edit input{width:100px;flex:none;padding:5px 8px}
.ip-info{border-top:1px solid #0000001f;padding-top:8px;display:flex;flex-direction:column;gap:8px}.mini{padding:2px 10px;font-size:12px}
.tbl{width:100%;border-collapse:collapse;font-size:14px;margin:12px 0}.tbl th,.tbl td{border:1px solid #0000001f;padding:8px;text-align:left}.tbl .ok{color:#06943D}.tbl .bad{color:#FF3B30}
.log-box{max-height:55vh;overflow:auto;font-family:ui-monospace,Menlo,monospace;font-size:12px;line-height:1.7}
.log-line{white-space:pre-wrap;word-break:break-all}.log-lv{display:inline-block;width:64px;font-weight:700;text-transform:uppercase}
.log-line.error{color:#FF3B30}.log-line.warning{color:#FF9500}.log-line.debug{color:#3C3C4399}
.msg{color:#06943D}.err{color:#FF3B30}.hint{color:#3C3C4399}
.node-hidden-hint{color:#92400E;background:#FEF3C7;border-radius:999px;padding:2px 9px;font-size:12px;white-space:nowrap}
.node-all-hidden{margin:6px 10px;padding:10px 12px;border-radius:10px;background:#FEF3C7;color:#92400E;font-size:13.5px;line-height:1.55}
.toggle-error{margin:6px 10px;padding:10px 12px;border-radius:10px;background:#FEE2E2;color:#991B1B;font-size:13.5px;line-height:1.55}
.node-delay-error{margin:6px 10px;padding:10px 12px;border-radius:10px;background:#FEE2E2;color:#991B1B;font-size:13.5px;line-height:1.55}
.node-group-empty{grid-column:1/-1;margin:2px 0}
.ok-text{color:#06943D}.bad-text{color:#FF3B30}
.search-row{display:flex;align-items:center;gap:8px;margin:8px 10px 4px;min-height:39px;flex-wrap:wrap}
.search-row input[type=text],.search-row>input{height:36px}
.chk{display:flex;align-items:center;gap:4px;font-size:13px;white-space:nowrap}
.chk input{flex:none;width:16px;height:16px}
.log-level-select{min-height:36px;height:36px;padding:4px 8px}
.chip{font-size:12px;font-weight:600;padding:2px 10px;border-radius:999px;background:#3c3c431a;color:#3C3C4399}
.chip.yes{background:#06943d1a;color:#06943D}.chip.no{background:#ff3b301a;color:#FF3B30}.chip.pending{background:#007aff1a;color:#007AFF}
.rule-list{background:#fff;border-radius:16px;margin:10px;padding:8px 16px;max-height:60vh;overflow:auto}
.rule-row{display:flex;align-items:center;gap:10px;min-height:40px;border-bottom:1px solid #0000000d;font-size:13px}
.rule-no{width:36px;flex:none;color:#3C3C4399;text-align:right}
.rule-type{width:130px;flex:none;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rule-payload{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:ui-monospace,Menlo,monospace}
.rule-src{width:72px;flex:none;color:#3C3C4399}
button.mini.danger{color:#FF3B30;border-color:#ff3b3080}
.modal-mask{position:fixed;inset:0;background:#0006;display:flex;align-items:center;justify-content:center;z-index:9}.editor{background:#fff;width:min(860px,92vw);height:min(640px,88vh);border-radius:16px;display:flex;flex-direction:column;padding:16px;gap:12px}.editor.max{width:98vw;height:96vh}.editor-head,.editor-foot{display:flex;justify-content:space-between;gap:8px}.code-wrap{flex:1;display:flex;position:relative;background:#1e1e1e;border-radius:12px;overflow:hidden;font:13px/1.6 ui-monospace,monospace}.line-nos{margin:0;padding:12px 8px;color:#888;text-align:right;overflow:hidden}.code-hl{position:absolute;left:44px;top:0;margin:0;padding:12px;color:#d4d4d4;white-space:pre;pointer-events:none;min-width:calc(100% - 44px)}.hl-key{color:#9cdcfe}.hl-com{color:#6a9955}.hl-date{color:#dcdcaa}.hl-tag{color:#c586c0;font-weight:600}.hl-num{color:#b5cea8}.hl-kw{color:#4ec9b0}.code-wrap textarea{flex:1;background:transparent;color:transparent;caret-color:#fff;border:0;outline:0;resize:none;padding:12px;font:inherit;white-space:pre;overflow:auto;z-index:1}
.node-box{display:flex;justify-content:space-between;align-items:center;background:#007aff14;border-radius:12px;padding:14px 16px}.field{display:flex;flex-direction:column;gap:2px;font-size:12px;color:#3C3C4399}.field select{height:44px;font-size:15px}.ip-inline{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px;border-top:1px solid #0000001f;padding-top:8px}.network-mode-cols{display:grid;grid-template-columns:1fr 1fr;gap:24px}.net-col{display:flex;flex-direction:column;gap:14px}.sub-card{position:relative}.sub-del.corner{position:absolute;right:10px;bottom:8px;color:#d70015;border-color:#d7001555;padding:2px 8px;font-size:12px}.drag{font-size:20px;letter-spacing:-6px;cursor:grab;padding:4px}

/* 原型图 1:1 首页（桌面代理 ProxyDesk） */
body{background:#f4f6fb;color:#111827}
aside{width:232px;flex:0 0 232px;background:#fbfcfe;border-right:1px solid #e5e9f2;padding:24px 20px 16px}
.brand{display:flex;align-items:center;gap:12px;padding:2px 4px 26px}
.brand-icon{width:52px;height:52px;flex:none;border-radius:14px;background:linear-gradient(145deg,#1d7cf2,#0b4fd6);display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px #1d7cf255}
.brand-icon svg{width:34px;height:34px;fill:none;stroke:#fff;stroke-width:1.7}
.brand-text{display:flex;flex-direction:column;line-height:1.25;white-space:nowrap}.brand-text b{font-size:20px}.brand-text small{color:#6b7280;font-size:14px}
.ver-badge{margin-left:auto;background:#e3edff;color:#2563eb;border-radius:7px;padding:3px 8px;font-size:13px;font-weight:600}
aside nav button{gap:14px;width:100%;margin:3px 0;padding:12px 16px;border-radius:12px;font-size:18px;color:#1f2937}
aside nav button.active{background:#e3edff;color:#2563eb;box-shadow:inset 3px 0 #2563eb}
.menu-icon{width:26px;margin:0;font-size:19px}.menu-text{font-weight:500}aside nav button.active .menu-text{font-weight:700}
.menu-badge{margin-left:auto;background:#e3edff;color:#2563eb;border-radius:999px;padding:2px 9px;font-size:13px;font-weight:600}
.side-status{margin-top:auto;display:flex;align-items:center;gap:12px;background:#eef3ff;border-radius:14px;padding:16px}
.dot{width:13px;height:13px;border-radius:50%;background:#9ca3af;flex:none}.dot.on{background:#22c55e;box-shadow:0 0 0 5px #22c55e22}
.side-status-text{display:flex;flex-direction:column}.side-status-text b{font-size:16px}.side-status-text small{color:#6b7280;margin-top:3px}
.bars{margin-left:auto;display:flex;align-items:flex-end;gap:3px}.bars i{width:5px;background:#2563eb;border-radius:2px}.bars i:nth-child(1){height:12px}.bars i:nth-child(2){height:20px}.bars i:nth-child(3){height:27px}
.side-speed{display:flex;justify-content:space-between;padding:14px 6px;color:#374151;font-size:14px;border-bottom:1px solid #e5e9f2}
.side-user{display:flex;align-items:center;gap:12px;padding:16px 4px 0}.help{font-size:20px;color:#374151}
.avatar{width:42px;height:42px;border-radius:50%;background:#2f7df6;display:flex;align-items:center;justify-content:center;flex:none}
.avatar svg{width:28px;height:28px;fill:none;stroke:#fff;stroke-width:1.8}
.side-user-text{display:flex;flex-direction:column}.side-user-text small{color:#6b7280}.side-user .chev{margin-left:auto;color:#6b7280;font-size:22px}
.page-head.home{flex-basis:104px;border-bottom:0;padding:22px 30px 6px;align-items:flex-start}
.home-title h1{font-size:32px}.home-title p{margin:6px 0 0;color:#6b7280;font-size:15px}
.head-search{display:flex;align-items:center;gap:8px;background:#eef1f7;border-radius:11px;padding:0 12px;height:46px;width:340px;color:#6b7280}
.head-search input{border:0;background:transparent;padding:0;font-size:15px}.head-search kbd{background:#e2e8f0;border-radius:5px;padding:2px 7px;font-size:12px;white-space:nowrap}
.head-round{position:relative;width:46px;height:46px;border:0;background:transparent;color:#111827;font-size:24px;border-radius:50%}
.bell-dot{position:absolute;top:8px;right:9px;width:8px;height:8px;border-radius:50%;background:#ef4444}
.page-body{padding:12px 28px 22px}
.proto-grid{display:grid;grid-template-columns:minmax(320px,572fr) 852fr;gap:16px;align-items:stretch}
.proto-left{display:flex;flex-direction:column;gap:18px}.proto-bottom{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr 1fr;gap:18px}
.proto-card{border:1px solid #e3e8f2;border-radius:16px;padding:18px 20px;box-shadow:0 2px 10px #1e3a5f08;height:auto;gap:14px}
.proto-head{display:flex;align-items:center;gap:12px}.proto-head h2{font-size:21px;margin:0;flex:1}
.proto-head .icon-box{width:42px;height:42px;border-radius:11px;font-size:20px}
.icon-box.purple{background:#ede9fe;color:#7c3aed}
.link-btn{border:0;color:#2563eb;padding:4px;font-size:14px;white-space:nowrap}
.pill{border-radius:9px;padding:5px 12px;font-size:14px;font-weight:600}.pill.green{background:#dcfce7;color:#16a34a}.pill.grey{background:#e5e7eb;color:#6b7280}.pill.blue{background:#dbeafe;color:#2563eb}
.net-row{display:flex;align-items:center;gap:16px;padding:10px 0;border-bottom:1px solid #eef1f7}
.net-icon{width:48px;height:48px;flex:none;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:23px}
.net-icon.blue{background:#e3edff;color:#2563eb}.net-icon.green{background:#dcfce7;color:#16a34a}
.net-text{flex:1;display:flex;flex-direction:column;gap:4px}.net-text b{font-size:18px}.net-text small{color:#6b7280;font-size:14px}
.switch.big{width:58px;height:34px}.switch.big i{width:30px;height:30px}.switch.big.on i{transform:translateX(24px)}
.info-bar{display:flex;align-items:center;gap:8px;background:#eaf1ff;color:#1d4ed8;border-radius:10px;padding:12px 14px;font-size:14px}
.info-bar.grey{background:#f1f5f9;color:#475569}.info-bar .chev{margin-left:auto}
.mode-tiles{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px}
.mode-tile{display:flex;flex-direction:column;align-items:center;gap:5px;padding:20px 6px 16px;border:1px solid #dbe2ef;border-radius:14px;background:#fff;color:#111827}
.mode-tile-icon{font-size:25px}.mode-tile b{font-size:18px}.mode-tile small{color:#6b7280}
.mode-tile.active{background:#1668e8;border-color:#1668e8;color:#fff;box-shadow:0 8px 18px #1668e844}.mode-tile.active small{color:#dbeafe}
.proto-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;color:#4b5563;font-size:14px;border-top:1px solid #eef1f7;padding-top:13px}
.node-main-row{display:flex;align-items:center;gap:22px;padding:12px 2px}
.flag-box{width:84px;height:64px;flex:none;border:1px solid #e5e9f2;border-radius:14px;background:#f8fafc;display:flex;align-items:center;justify-content:center;font-size:40px;box-shadow:0 4px 14px #0001}
.node-title{flex:1;min-width:0;display:flex;flex-direction:column;gap:7px}.node-title b{font-size:30px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.node-title small{color:#4b5563;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tags{display:flex;gap:8px}.tags i{font-style:normal;background:#e3edff;color:#2563eb;border-radius:7px;padding:3px 10px;font-size:13px;font-weight:600}
.tags i.green{background:#dcfce7;color:#16a34a}.tags i.purple{background:#ede9fe;color:#7c3aed}
.latency{display:flex;flex-direction:column;align-items:flex-start;min-width:150px}.latency small{color:#4b5563}
.latency b{font-size:46px;color:#1668e8;line-height:1.1}.latency b em{font-style:normal;font-size:22px}
.better{color:#16a34a;font-size:14px;font-weight:600}.spark{width:150px;height:30px;margin-top:5px}.spark polyline{fill:none;stroke:#3b82f6;stroke-width:2}
.stat-tiles{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px}
.stat-tiles>button{text-align:left;cursor:pointer;border:0;font:inherit;color:inherit}.stat-tiles>div{display:flex;align-items:center;gap:13px;background:#f5f8ff;border-radius:13px;padding:16px}
.stat-tiles small{display:block;color:#4b5563;margin-bottom:4px}.stat-tiles b{font-size:23px}
.stat-icon{width:38px;height:38px;border-radius:9px;display:flex;align-items:center;justify-content:center;font-weight:800}
.stat-icon.blue{background:#dbeafe;color:#2563eb}.stat-icon.purple{background:#ede9fe;color:#7c3aed}.stat-icon.grey{background:#e5e7eb;color:#374151}
.node-actions{display:flex;gap:14px}.big-btn{flex:1;height:56px;border-radius:12px;font-size:18px}
.switch-select{flex:1.15;max-width:none;height:56px;border-radius:12px;font-size:16px;text-align:center}
.more-btn{width:64px;border:1px solid #dbe2ef;border-radius:12px;color:#111827;font-size:20px}
.updated{text-align:right;color:#6b7280;font-size:14px}
.proto-bottom .kv{padding:7px 0;font-size:15px}.tag-blue{font-style:normal;background:#e3edff;color:#2563eb;border-radius:7px;padding:3px 9px;font-size:13px}
.mini-bars{display:flex;align-items:flex-end;gap:7px;height:52px;background:#f8fafc;border-radius:10px;padding:8px 14px}
.mini-bars i{flex:1;background:#cbd5e1;border-radius:3px 3px 0 0}.mini-bars i:nth-child(3n){background:#2563eb}
.port-big{font-size:46px;font-weight:800;line-height:1.1}.port-big small{font-size:16px;color:#6b7280;font-weight:500}
.port-row{display:flex;gap:12px}.port-addr{flex:1;border:1px solid #dbe2ef;border-radius:11px;padding:13px 16px;font-size:16px}
.port-row button{border:1px solid #dbe2ef;border-radius:11px;padding:0 18px;color:#2563eb}
button.side-status,button.side-speed,button.side-user{border:0;font:inherit;color:inherit;cursor:pointer;text-align:left;width:100%}
button.side-speed{background:transparent}
button.info-bar{border:0;cursor:pointer;font:inherit;width:100%}
.page-body{overflow-y:auto}
@media(max-width:1250px){aside{width:220px;flex-basis:220px}.proto-grid{grid-template-columns:minmax(300px,1fr) 1.2fr}.proto-bottom{grid-template-columns:1fr 1fr 1fr}.head-search{width:220px}}
@media(max-width:980px){aside{width:180px;flex-basis:180px;padding:16px 12px 12px}.brand-text b{font-size:19px}.brand-icon{width:40px;height:40px}aside nav button{font-size:15px;padding:9px 10px}.proto-grid{grid-template-columns:1fr}.proto-bottom{grid-template-columns:1fr}.node-title b{font-size:22px}.latency b{font-size:32px}.home-title h1{font-size:24px}.head-search{display:none}.page-body{padding:10px 14px 16px}}

/* ===== 最新原型图 1:1 首页（紧凑自适应：1120×740 一屏，缩小不变形） ===== */
.p-layout{display:flex;flex-direction:column;height:100vh;background:#f4f6fb;transform-origin:50% 100%;transition:transform .24s cubic-bezier(.32,.72,.35,1),opacity .24s ease,border-radius .24s ease}
.p-layout.closing{transform:translateY(26px) scale(.9);opacity:0;border-radius:18px;pointer-events:none}
.p-topbar{flex:0 0 46px;display:flex;align-items:center;gap:16px;padding:0 16px;background:#fbfcfe;border-bottom:1px solid #e5e9f2}
.p-brand{display:flex;align-items:center;gap:9px;min-width:0}
.p-brand-icon{width:34px;height:34px;flex:none;display:flex;align-items:center;justify-content:center}
.p-brand-icon img{width:34px;height:34px;display:block;border-radius:8px}
.p-brand-text{display:flex;flex-direction:column;line-height:1.15;white-space:nowrap}.p-brand-text b{font-size:15px}.p-brand-text small{color:#6b7280;font-size:10px}
.p-ver{background:#eef1f7;color:#6b7280;border-radius:6px;padding:2px 7px;font-size:11px;white-space:nowrap}
.p-ver-placeholder{min-width:44px;min-height:20px;background:transparent;border:1px dashed #c9d2e0}
.ctx-mask{position:fixed;inset:0;z-index:20}
.ctx-menu{position:fixed;width:200px;background:#fff;border:1px solid #e5e7eb;border-radius:12px;box-shadow:0 12px 32px #0003;padding:6px;display:flex;flex-direction:column}
.ctx-menu button{border:0;background:transparent;text-align:left;padding:8px 10px;border-radius:8px;font:inherit;font-size:13px;cursor:pointer;color:#111827}
.ctx-menu button:hover{background:#007aff14}
.ctx-menu .ctx-danger{color:#d70015}
.ctx-sep{height:1px;background:#eef1f7;margin:5px 4px}
.rename-box{background:#fff;border-radius:16px;padding:18px;width:min(360px,92vw);display:flex;flex-direction:column;gap:12px}
.rename-box input{height:38px;border:1px solid #d1d5db;border-radius:10px;padding:0 12px;font:inherit}
.rename-foot{display:flex;justify-content:flex-end;gap:8px}
.p-config-link{border:0;background:transparent;font:inherit;font-weight:600;color:#007aff;cursor:pointer;padding:2px 4px;border-radius:6px}
.p-config-link:hover{background:#007aff14}
.p-search{flex:0 1 420px;margin:0 auto;display:flex;align-items:center;gap:8px;background:#eef1f7;border-radius:9px;padding:0 12px;height:34px;color:#6b7280}
.p-search input{border:0;background:transparent;padding:0;font-size:13px}.p-search kbd{background:#e2e8f0;border-radius:4px;padding:1px 6px;font-size:11px;white-space:nowrap}
.p-top-actions{display:flex;gap:4px;margin-left:auto}
.p-icon-btn{position:relative;width:36px;height:36px;border:0;background:transparent;color:#111827;font-size:17px;border-radius:50%;padding:0}
.p-shell{flex:1;min-height:0;display:flex}
.p-aside{width:152px;flex:0 0 152px;background:#fbfcfe;border-right:1px solid #e5e9f2;padding:12px 10px 10px;display:flex;flex-direction:column}
.p-aside nav{flex:1}
.p-aside nav button,.p-side-set{display:flex;align-items:center;gap:10px;white-space:nowrap;flex-wrap:nowrap;width:100%;margin:2px 0;padding:9px 12px;border:0;border-radius:9px;background:transparent;font-size:14px;color:#1f2937;cursor:pointer;text-align:left}
.p-aside nav button.active{background:#e3edff;color:#2563eb;box-shadow:inset 3px 0 #2563eb}
.p-aside .menu-icon{width:18px;font-size:15px;text-align:center}
.p-aside .menu-badge{margin-left:auto;background:#dbeafe;color:#2563eb;border-radius:999px;padding:0 7px;font-size:11px}
.p-side-set.active{background:#e3edff;color:#2563eb}
.p-side-user{display:flex;align-items:center;gap:9px;width:100%;border:0;border-top:1px solid #eef1f7;background:transparent;padding:12px 4px 2px;cursor:pointer;text-align:left;font:inherit;color:inherit}
.p-avatar{width:32px;height:32px;flex:none;border-radius:50%;background:#2f7df6;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700}
.p-side-user-text{display:flex;flex-direction:column;line-height:1.25;min-width:0;white-space:nowrap}.p-side-user-text b{font-size:13px;white-space:nowrap}.p-side-user-text small{color:#6b7280;font-size:11px}
.p-side-user .chev{margin-left:auto;color:#6b7280}
.p-statusbar{flex:0 0 26px;display:flex;align-items:center;gap:22px;padding:0 16px;background:#fbfcfe;border-top:1px solid #e5e9f2;font-size:12px;color:#374151;white-space:nowrap;overflow:hidden}
.p-status-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#9ca3af;margin-right:6px}.p-status-dot.on{background:#22c55e}
.p-status-right{margin-left:auto;display:flex;align-items:center;gap:8px}
main{min-width:0}
.page-body{padding:8px 12px}
.p-home{display:flex;flex-direction:column;gap:8px;font-size:13px}
.p-top-grid{display:grid;grid-template-columns:minmax(0,2.18fr) minmax(250px,1fr);gap:8px;align-items:stretch}
.p-right-col{display:flex;flex-direction:column;gap:8px;min-width:0}
.p-bottom-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.p-card{background:#fff;border:1px solid #e3e8f2;border-radius:12px;padding:9px 14px;box-shadow:0 1px 6px #1e3a5f08;display:flex;flex-direction:column;gap:5px;min-width:0}
.p-card-head{display:flex;align-items:center;gap:8px;min-height:24px}
.p-card-head h2{font-size:14px;margin:0;white-space:nowrap}
.p-head-icon{color:#2563eb;font-size:16px}
.p-head-spacer{flex:1}
.p-link{border:0;background:transparent;color:#2563eb;padding:2px 4px;font-size:13px;white-space:nowrap;cursor:pointer}
.p-conn{border-radius:7px;padding:3px 10px;font-size:12px;font-weight:600;white-space:nowrap}
.p-conn.on{background:#dcfce7;color:#16a34a}.p-conn.off{background:#e5e7eb;color:#6b7280}
.p-node-item{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;border:0;background:transparent;border-radius:8px;padding:7px 9px;font:inherit;font-size:13px;color:#111827;cursor:pointer;text-align:left}
.p-node-item:hover{background:#E3EDFF;color:#111827}
.p-node-item.active{background:#eaf1ff;font-weight:600}
.p-node-item.active:hover{background:#dbeafe;color:#111827}
.p-node-item-name{white-space:normal;overflow:visible;word-break:break-all;line-height:1.35;flex:1;min-width:0}
.p-node-empty{padding:10px 9px;color:#6b7280;font-size:13px}
.p-node-grid{display:grid;grid-template-columns:minmax(0,1fr);border:1px solid #eef1f7;border-radius:10px;overflow:hidden}
.p-node-info{padding:6px 10px;display:flex;flex-direction:column;gap:4px;min-width:0}
.p-node-name-row{display:flex;align-items:center;gap:10px;flex-wrap:nowrap;margin-bottom:2px}
.p-flag{width:36px;height:36px;flex:none;border:1px solid #e5e9f2;border-radius:12px;background:#f8fafc;display:flex;align-items:center;justify-content:center;font-size:20px}
.p-node-name{display:flex;flex-direction:column;gap:5px;min-width:0;flex:1}
.p-node-name b{font-size:15px;white-space:normal;overflow:visible;word-break:break-all;line-height:1.35}
.p-tags{display:flex;gap:5px;flex-wrap:nowrap;align-items:center}
.p-tags i{font-style:normal;background:#eef1f7;color:#4b5563;border-radius:5px;padding:2px 5px;font-size:10px;white-space:nowrap;font-weight:600}
.p-tags i.blue{background:#1668e8;color:#fff}
.green-text{color:#16a34a!important;background:transparent!important;font-size:12px}
.p-kv{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:12.5px}
.p-kv span{color:#6b7280;flex:none}.p-kv b{font-weight:500;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.refresh-icon{width:1.05em;height:1.05em;vertical-align:-.14em;flex:none}.refresh-icon.spin{animation:refresh-spin .8s linear infinite}@keyframes refresh-spin{to{transform:rotate(360deg)}}
.p-copy{border:0;background:transparent;color:#6b7280;padding:1px 3px;font-size:13px;cursor:pointer}
.p-home button:not(.p-btn-primary):not(.active):hover{color:#111827}.node:hover{color:#111827}.p-aside nav button:hover,.p-side-set:hover{background:#E3EDFF;color:#111827}
.p-node-title{display:flex;align-items:center;gap:8px;min-width:0}.p-node-delay{border:0;cursor:pointer;font-family:inherit}
.p-fastest{margin-top:2px;border-top:1px solid #eef1f7;padding-top:3px;display:flex;flex-direction:column;gap:0}.p-fastest-head{font-size:11px;color:#6b7280;padding:1px 9px 2px}.p-fastest-item{padding:2.5px 9px;font-size:12.5px;cursor:default}.p-fastest-item:hover{background:transparent}.p-fastest-item.active:hover{background:#eaf1ff}
.p-node-btns{display:flex;gap:12px;justify-content:flex-start}
.p-off-note{margin:0 0 10px;padding:7px 10px;border-radius:8px;background:#FEF3C7;color:#92400E;font-size:12px;line-height:1.5}.p-off-note.tun-on{background:#DCFCE7;color:#166534}
.p-btn-primary{background:#1668e8;color:#fff;border:0;border-radius:9px;padding:8px 34px;font-size:14px;font-weight:600;cursor:pointer}
.p-btn-primary:hover{background:#0f4fb8;color:#fff}.p-btn-primary:active{background:#0b3d8f;color:#fff}.p-btn-plain:hover{background:#E3EDFF;color:#111827}button.contained:hover{background:#0062cc;color:#fff}.mode-btn.active:hover{background:#0062cc;color:#fff}.mode-tile.active:hover{background:#0f4fb8;color:#fff}.mode-tile.active:hover small{color:#dbeafe}.p-mode-seg button.active:hover{background:#0f4fb8;color:#fff}
.p-btn-plain{background:#fff;color:#111827;border:1px solid #dbe2ef;border-radius:9px;padding:8px 22px;font-size:14px;cursor:pointer}
.p-net-row{display:flex;align-items:center;gap:11px;padding:4px 0;border-bottom:1px solid #eef1f7}
.p-net-row.last{border-bottom:0;padding-bottom:2px}
.p-net-icon{width:38px;height:38px;flex:none;border-radius:9px;background:#eef1f7;color:#374151;display:flex;align-items:center;justify-content:center;font-size:16px}
.p-net-icon.tun{font-size:10px;font-weight:800;line-height:1.1;text-align:center}
.p-net-text{flex:1;display:flex;flex-direction:column;gap:2px;min-width:0}.p-net-text b{font-size:14px}.p-net-text small{color:#6b7280;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.p-dns-select{min-height:32px;height:32px;padding:3px 8px;font-size:13px;border-radius:8px}
.p-mode-card{padding-bottom:10px}.p-mode-seg{display:flex;background:#eef1f7;border-radius:10px;padding:4px;gap:4px}
.p-mode-seg button{flex:1;border:0;background:transparent;border-radius:8px;padding:5px 2px;font-size:13.5px;color:#111827;cursor:pointer;white-space:nowrap}
.p-mode-seg button.active{background:#1668e8;color:#fff;font-weight:600;box-shadow:0 3px 8px #1668e844}
.p-exit-row{display:flex;gap:10px;align-items:stretch}
.p-exit-info{flex:1;display:flex;flex-direction:column;gap:3px;font-size:12.5px;color:#374151;min-width:0}
.p-exit-info>div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.p-exit-info>div.p-provider{white-space:normal;word-break:break-word}
.p-exit-ip{font-size:15px;font-weight:800;color:#111827;display:flex;align-items:center;gap:8px;white-space:nowrap}
.p-exit-ip i{font-style:normal;background:#dbeafe;color:#2563eb;border-radius:5px;padding:1px 7px;font-size:11px;font-weight:600}
.p-exit-foot{display:flex;gap:14px;background:#f5f8ff;border-radius:8px;padding:7px 10px;font-size:11.5px;color:#4b5563;white-space:nowrap;overflow:hidden;margin-top:auto}
.p-pill{border-radius:7px;padding:2px 9px;font-size:12px;font-weight:600;white-space:nowrap;flex:none}.p-pill.green{background:#dcfce7;color:#16a34a}.p-pill.grey{background:#e5e7eb;color:#6b7280}
.p-kernel-name{font-size:16px;font-weight:800}.p-kernel-name i{font-style:normal;background:#eef1f7;color:#4b5563;border-radius:5px;padding:1px 7px;font-size:11px;font-weight:600;vertical-align:middle}
.p-kernel-ver{color:#6b7280;font-size:12.5px;margin-top:-4px}
.p-mem-bar{flex:1;height:7px;background:#e5e9f2;border-radius:4px;overflow:hidden;margin:0 4px}.p-mem-bar i{display:block;height:100%;background:#1668e8}
.p-port-row{display:flex;justify-content:space-between;align-items:center;font-size:13px;padding:3px 0}
.p-port-row span{display:flex;align-items:center;gap:8px}
.dot-blue,.dot-purple,.dot-green,.dot-orange{width:9px;height:9px;border-radius:50%;display:inline-block}
.dot-blue{background:#1668e8}.dot-purple{background:#7c3aed}.dot-green{background:#22c55e}.dot-orange{background:#f59e0b}
.p-port-foot{display:flex;justify-content:space-between;align-items:center;border-top:1px solid #eef1f7;padding-top:9px;font-size:12.5px;color:#4b5563;margin-top:auto}
.p-port-foot i{font-style:normal;background:#eef1f7;border-radius:6px;padding:2px 8px}
.p-proto-count{font-size:12.5px;font-weight:600}
.p-protos{display:flex;flex-wrap:wrap;gap:5px}
.p-protos button{border:1px solid #e3e8f2;background:#f8fafc;color:#111827;border-radius:8px;padding:3px 7px;font-size:12px;cursor:pointer;white-space:nowrap}
.p-protos button.active{border-color:#1668e8;background:#eaf1ff;color:#1668e8;font-weight:600}
.p-node-item-group{color:#6b7280;font-size:11px;margin-left:6px}
.p-ip-err{color:#b91c1c;font-size:12px;line-height:1.5}
.p-proto-note{color:#4b5563;font-size:12px;line-height:1.55}
.p-protos button.absent{color:#9ca3af;background:#fff}
.p-proto-num{color:#6b7280;font-size:11px;margin-left:5px}
.p-protos button.active .p-proto-num{color:#2563eb}
.p-proto-now{background:#1668e8;color:#fff;border-radius:4px;padding:0 4px;font-size:10px;margin-left:5px}
.p-proto-foot{color:#4b5563;font-size:12px;border-top:1px solid #eef1f7;padding-top:8px;margin-top:auto}
@media(max-width:1050px){.p-node-name b{font-size:16px}.p-flag{width:42px;height:42px;font-size:23px}.p-bottom-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}

.delay.testing{color:#1D4ED8;background:#dbeafe;animation:testPulse .6s ease-in-out infinite alternate}
@keyframes testPulse{from{opacity:.45}to{opacity:1}}
.testing-num{color:#1D4ED8;animation:testPulse .6s ease-in-out infinite alternate}


/* 窗口自适应：菜单文字永不换行，窄窗侧栏收窄、首页改单列 */
.p-aside .menu-text{white-space:nowrap;flex:none}.p-aside .menu-icon{flex:none}.p-aside .menu-badge{flex:none}
@media(max-width:1050px){.p-aside{width:138px;flex-basis:138px;padding:12px 8px 10px}.p-aside nav button,.p-side-set{gap:7px;padding:9px 8px;font-size:13.5px}.p-top-grid{grid-template-columns:minmax(0,1.7fr) minmax(220px,1fr)}}
@media(max-width:900px){.p-aside{width:122px;flex-basis:122px;padding:10px 6px}.p-aside nav button,.p-side-set{gap:5px;padding:8px 6px;font-size:13px}.p-aside .menu-icon{width:15px;font-size:13px}.p-top-grid{grid-template-columns:minmax(0,1fr)}.p-bottom-grid{grid-template-columns:minmax(0,1fr)}}
.node-swap{animation:nodeSwap .45s ease both}.p-node-delay{transition:background .35s,color .35s}@keyframes nodeSwap{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}

/* 当前节点紧凑 + 自动选择下拉（2026-12-21） */
.p-top-grid{align-items:start}
.p-node-card{padding:7px 10px;gap:3px;overflow:visible}
.p-node-grid{overflow:visible}
.p-node-head{min-height:44px;gap:7px}
.p-node-card .p-off-note{margin:0;padding:4px 8px;font-size:11px;line-height:1.35}
.p-node-info{padding:4px 8px;gap:2px}
.p-node-name-row{gap:7px;margin-bottom:0}
.p-flag{width:30px;height:30px;border-radius:9px;font-size:17px}
.p-node-name{gap:2px}.p-node-name b{font-size:14px}
.p-tags i{padding:1px 4px;font-size:9.5px}
.p-fastest{margin-top:1px;padding-top:2px}
.p-fastest-item{padding:1.5px 8px;font-size:12px;max-width:430px}
.p-auto-wrap{position:relative;padding:2px 2px 6px}
.p-auto-btn{width:100%;min-height:46px;border:1.5px solid #bfd4f5;background:linear-gradient(135deg,#eef5ff,#e3edff);color:#174a9c;font:inherit;font-size:16px;font-weight:700;padding:11px 16px;border-radius:12px;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;box-shadow:0 2px 8px #2563eb1f;transition:background .25s,color .25s,transform .15s,box-shadow .25s}.p-auto-btn:active{transform:scale(.99)}
.p-auto-btn:hover,.p-auto-btn.open{background:linear-gradient(135deg,#dbeafe,#bfdbfe);color:#0f3f8f;box-shadow:0 4px 14px #2563eb33}
.p-auto-chev{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:999px;background:#fff;color:#2563eb;transition:transform .3s ease;font-size:16px;flex:none}
.p-auto-btn.open .p-auto-chev{transform:rotate(180deg)}
.p-auto-menu{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:40;width:100%;min-width:min(420px,92vw);max-height:440px;overflow:auto;background:#fff;border:1px solid #dbe2ef;border-radius:10px;box-shadow:0 12px 32px #1118272b;padding:4px;transform-origin:top left}
@keyframes autoDrop{from{opacity:0;transform:translateY(-5px) scale(.98)}to{opacity:1;transform:none}}
.p-auto-item{min-height:44px;padding:10px 14px;font-size:15px;cursor:pointer;border-radius:10px}
@media(max-width:1050px){.p-flag{width:30px;height:30px;font-size:17px}.p-node-name b{font-size:14px}}

/* logo/名字只占左侧菜单栏列，不占顶部整行，下方整体上挪（2026-12-21） */
.p-aside{padding-top:10px}
.p-aside .p-brand{gap:7px;padding:2px 4px 12px;min-width:0}
.p-aside .p-brand-icon,.p-aside .p-brand-icon img{width:30px;height:30px}
.p-aside .p-brand-text b{font-size:14px;white-space:nowrap}
@media(max-width:900px){.p-aside .p-brand{gap:5px;padding:2px 2px 10px}.p-aside .p-brand-icon,.p-aside .p-brand-icon img{width:26px;height:26px}.p-aside .p-brand-text b{font-size:12.5px}}

/* 首页两列（2026-12-21）：删圆形电源按钮，只点系统代理开关；左列网络设置+代理模式+内核，右列当前节点+代理IP紧贴 */
.p-home-cols{display:grid;grid-template-columns:minmax(250px,1fr) minmax(0,2.18fr);gap:8px;align-items:start}
.p-left-col{order:2}.p-right-col{order:1}
.p-left-col{display:flex;flex-direction:column;gap:8px;min-width:0}
.p-node-head{min-height:24px}
@media(max-width:1050px){.p-home-cols{grid-template-columns:minmax(220px,1fr) minmax(0,1.7fr)}}
@media(max-width:900px){.p-home-cols{grid-template-columns:minmax(0,1fr)}.p-left-col{order:2}.p-right-col{order:1}}
.p-traffic-card{margin-top:8px}
.p-down-now{font-size:20px;color:#2563eb;font-variant-numeric:tabular-nums}
.p-traffic-svg{width:100%;height:90px;display:block}
.p-down-area{fill:#2563eb22;stroke:none}
.p-down-line{fill:none;stroke:#2563eb;stroke-width:2.5;stroke-linejoin:round;stroke-linecap:round}
.p-traffic-foot{display:flex;justify-content:space-between;color:#64748b;font-size:12px}

/* 统一 SVG 图标尺寸（2026-12-21 全图标重做）：颜色跟随 currentColor，hover 只加浅底不变白 */
.ui-icon{width:1.12em;height:1.12em;flex:none;vertical-align:-.18em}
.menu-icon{display:inline-flex;align-items:center;justify-content:center}
.menu-icon .ui-icon{width:18px;height:18px}
.p-head-icon{display:inline-flex;align-items:center}
.p-head-icon .ui-icon{width:17px;height:17px}
.head-icon{display:inline-flex;align-items:center;justify-content:center}
.head-icon .ui-icon{width:19px;height:19px}
.head-icon:hover{color:#111827}
.p-copy{display:inline-flex;align-items:center}
.p-copy .ui-icon{width:14px;height:14px}
.p-copy:hover{color:#2563eb}
.url-icon{display:inline-flex;align-items:center}
.url-icon .ui-icon{width:16px;height:16px}
.url-icon:hover{color:#111827}
.p-net-icon .ui-icon{width:27px;height:27px}
.icon-box .ui-icon{width:20px;height:20px}
.p-auto-chev .ui-icon{width:16px;height:16px}
.grp-chev{display:inline-flex;vertical-align:-.2em;transition:transform .2s ease}
.grp-chev .ui-icon{width:15px;height:15px}
.grp-chev.open{transform:rotate(90deg)}
.drag{display:inline-flex;align-items:center}
.drag .ui-icon{width:16px;height:16px}
.chev{display:inline-flex;align-items:center;gap:2px}
.chev .ui-icon{width:15px;height:15px}
.p-link .ui-icon{width:15px;height:15px}
.p-config-link{display:inline-flex;align-items:center;gap:4px}
.p-config-link .ui-icon{width:14px;height:14px}
.p-proto-foot .ui-icon{width:14px;height:14px;color:#06943d}

/* 全字体字号优化（2026-12-21）：正文基准放大，左菜单重点放大，标题/正文/辅助三档拉开 */
body{font-size:15px;line-height:1.45}
.p-aside{width:172px;flex-basis:172px;padding:14px 12px 12px}
.p-aside .p-brand{gap:9px;padding:4px 6px 16px}
.p-aside .p-brand-icon,.p-aside .p-brand-icon img{width:38px;height:38px}
.p-aside .p-brand-text b{font-size:17px;letter-spacing:.2px}
.p-aside .p-brand-text small{font-size:12px}
.p-aside nav button,.p-side-set{gap:12px;margin:4px 0;padding:12px 14px;border-radius:11px;font-size:16.5px;line-height:1.25}
.p-aside .menu-icon{width:22px;font-size:18px}
.menu-icon .ui-icon{width:21px;height:21px}
.p-aside .menu-badge{font-size:12px;padding:1px 8px}
.page-head h1{font-size:21px}.ver{font-size:14px}
.card-head h2,.p-card-head h2{font-size:16.5px;font-weight:650}
.p-head-icon .ui-icon{width:19px;height:19px}
.p-home{font-size:14.5px;gap:10px}
.p-card{padding:12px 16px;gap:7px}
.p-link{font-size:14px}.p-conn{font-size:13px;padding:4px 11px}
.p-node-name b{font-size:16.5px}.p-tags i{font-size:11px;padding:2px 6px}
.p-fastest-head{font-size:12.5px}.p-fastest-item{font-size:13.5px;padding:3.5px 9px}
.p-auto-btn{font-size:17px;min-height:50px}.p-auto-item{font-size:15.5px}
.p-net-text b{font-size:15.5px}.p-net-text small{font-size:13px}
.p-mode-seg button{font-size:15px;padding:8px 2px}
.p-exit-info{font-size:14px;gap:5px}.p-exit-ip{font-size:17px}.p-exit-ip i{font-size:12px}
.p-exit-foot{font-size:12.5px}.p-pill{font-size:13px}
.p-kernel-name{font-size:18px}.p-kernel-ver{font-size:13.5px}
.p-port-row{font-size:14.5px;padding:5px 0}.p-port-foot{font-size:13.5px}
.p-proto-count{font-size:13.5px}.p-protos button{font-size:13px;padding:5px 9px}
.p-proto-note,.p-proto-foot{font-size:13px}.p-ip-err{font-size:13px}
.p-down-now{font-size:23px}.p-traffic-foot{font-size:13px}
.kv,.switch-row,.setting-row,.sub-line,.tbl{font-size:15px}
button,input{font-size:15px}select{font-size:14.5px}
.btn-group.small button{font-size:14px}.mini{font-size:13px}
.group-head b{font-size:16px}.group-now{font-size:14px}
.node-name{font-size:15.5px}.node-type{font-size:12px}.delay{font-size:13px;padding:3px 9px}
.p-node-item{font-size:14.5px;padding:9px 10px}.p-node-empty{font-size:14px}
.ctx-menu button{font-size:14.5px;padding:10px 12px}
.sub-head h2{font-size:19px}.setting-box h3{font-size:17px}
.log-box{font-size:13px}.rule-row{font-size:14px;min-height:44px}
.chk{font-size:14px}.chip{font-size:13px}.mode-btn{font-size:15px}
@media(max-width:1050px){.p-aside{width:154px;flex-basis:154px;padding:12px 9px 10px}.p-aside nav button,.p-side-set{gap:9px;padding:11px 10px;font-size:15.5px}.p-aside .p-brand-text b{font-size:15.5px}}
@media(max-width:900px){.p-aside{width:140px;flex-basis:140px;padding:11px 7px}.p-aside nav button,.p-side-set{gap:7px;padding:10px 8px;font-size:14.5px}.p-aside .menu-icon{width:19px;font-size:16px}.menu-icon .ui-icon{width:19px;height:19px}.p-aside .p-brand{gap:6px;padding:3px 3px 12px}.p-aside .p-brand-icon,.p-aside .p-brand-icon img{width:30px;height:30px}.p-aside .p-brand-text b{font-size:14px}}

/* 菜单栏照 Clash Verge 比例（2026-12-21）：只改菜单栏，首页布局/字体恢复原样不动 */
.p-home{font-size:13px;gap:8px}
.p-home .p-card{padding:9px 14px;gap:5px}
.p-home .p-card-head h2{font-size:14px}
.p-home .p-link{font-size:13px}.p-home .p-conn{font-size:12px;padding:3px 10px}
.p-home .p-node-name b{font-size:14px}.p-home .p-tags i{font-size:9.5px;padding:1px 4px}
.p-home .p-fastest-head{font-size:11px}.p-home .p-fastest-item{font-size:12px;padding:1.5px 8px}
.p-home .p-auto-btn{font-size:16px;min-height:46px}.p-home .p-auto-item{font-size:15px}
.p-home .p-net-text b{font-size:14px}.p-home .p-net-text small{font-size:12px}
.p-home .p-mode-seg button{font-size:13.5px;padding:5px 2px}
.p-home .p-exit-info{font-size:12.5px;gap:3px}.p-home .p-exit-ip{font-size:15px}.p-home .p-exit-ip i{font-size:11px}
.p-home .p-exit-foot{font-size:11.5px}.p-home .p-pill{font-size:12px}
.p-home .p-kernel-name{font-size:16px}.p-home .p-kernel-ver{font-size:12.5px}
.p-home .p-down-now{font-size:20px}.p-home .p-traffic-foot{font-size:12px}
.p-aside{width:210px;flex-basis:210px;padding:16px 14px 14px}
.p-aside .p-brand{gap:10px;padding:4px 8px 20px}
.p-aside .p-brand-icon,.p-aside .p-brand-icon img{width:42px;height:42px}
.p-aside .p-brand-text b{font-size:19px;letter-spacing:.3px}
.p-aside nav button{gap:14px;margin:5px 0;padding:13px 16px;min-height:52px;border-radius:13px;font-size:19.5px;font-weight:600;letter-spacing:.18em;line-height:1.2}
.p-aside .menu-icon{width:26px;font-size:20px}
.p-aside .menu-icon .ui-icon{width:25px;height:25px;stroke-width:2.2}
.p-aside .menu-badge{font-size:13px;padding:2px 9px;letter-spacing:0}
@media(max-width:1050px){.p-aside{width:178px;flex-basis:178px;padding:14px 10px 12px}.p-aside nav button{gap:11px;padding:12px 12px;min-height:50px;font-size:17.5px}.p-aside .menu-icon .ui-icon{width:23px;height:23px}.p-aside .p-brand-text b{font-size:17px}}
@media(max-width:900px){.p-aside{width:156px;flex-basis:156px;padding:12px 8px}.p-aside nav button{gap:9px;padding:11px 9px;min-height:48px;font-size:16px;letter-spacing:.12em}.p-aside .menu-icon{width:22px}.p-aside .menu-icon .ui-icon{width:21px;height:21px}.p-aside .p-brand-icon,.p-aside .p-brand-icon img{width:34px;height:34px}.p-aside .p-brand-text b{font-size:15px}}

/* 下行流量移到菜单栏「设置」下方小展示（2026-12-21）：首页不再占一整行大图，菜单空处紧凑显示当前/峰值/近60秒曲线 */
.p-aside nav{flex:0 0 auto}
/* 订阅页流量按原大卡显示（2026-12-21 恢复）；一行显示的是订阅卡（订阅1），不是流量 */
.p-sub-traffic-card{margin:8px 10px 4px;padding:12px 16px 10px;background:#fff;border:1px solid #e3e8f2;border-radius:12px;box-shadow:0 1px 6px #1e3a5f08;font-variant-numeric:tabular-nums}
.p-sub-traffic-head{display:flex;align-items:baseline;justify-content:space-between;color:#475569;font-size:13px;font-weight:600}
.p-sub-traffic-head b{color:#2563eb;font-size:15px}
.p-sub-traffic-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:8px}
.p-sub-traffic-stats span{display:block;color:#94a3b8;font-size:12px}
.p-sub-traffic-stats b{display:block;margin-top:2px;color:#1e293b;font-size:17px;min-height:21px}
.p-sub-traffic-card .p-traffic-svg{height:64px;margin-top:4px}
.p-sub-traffic-log{margin-top:4px;color:#94a3b8;font-size:12px;white-space:nowrap;display:flex;align-items:center;gap:10px}.open-log-btn{padding:2px 10px;border:1px solid #cbd5e1;border-radius:999px;background:#fff;color:#2563eb;font-size:12px;cursor:pointer}.open-log-btn:hover{background:#eff6ff}
.p-sub-traffic-time{margin-top:6px;padding-top:6px;border-top:1px solid #eef2f7;text-align:center;color:#64748b;font-size:12px;font-weight:600}
/* 订阅卡数据分行：来自/更新时间/已使用总量/到期时间 各一行，不挤一行 */
.sub-grid{display:flex;flex-direction:column;gap:8px}
.sub-card{display:block;padding:10px 16px 12px}
.sub-card .sub-line{justify-content:flex-start;gap:16px}
.sub-data{margin-top:2px;font-size:14px;line-height:1.9;color:#475569;font-variant-numeric:tabular-nums}
.sub-data-row{display:flex;gap:4px;min-width:0}
.sub-data-row>span:first-child{flex:none}
.sub-url{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sub-card .sub-progress{margin:8px 0 2px}
.p-side-traffic{margin:14px 2px 0;padding:10px 12px 8px;background:#fff;border:1px solid #e3e8f2;border-radius:12px;box-shadow:0 1px 6px #1e3a5f08}
.p-side-traffic-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;color:#475569;font-size:13px;font-weight:600;white-space:nowrap}
.p-side-traffic-head b{color:#2563eb;font-size:15px;font-variant-numeric:tabular-nums}
.p-side-traffic-svg{width:100%;height:52px;display:block;margin-top:4px}
.p-side-traffic-svg .p-down-line{stroke-width:5;vector-effect:non-scaling-stroke}
.p-side-traffic-foot{display:flex;justify-content:space-between;gap:8px;color:#94a3b8;font-size:11px;white-space:nowrap;font-variant-numeric:tabular-nums}
.p-side-traffic-time{margin-top:5px;padding-top:5px;border-top:1px solid #eef2f7;text-align:center;color:#64748b;font-size:12px;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
@media(max-width:900px){.p-side-traffic{padding:9px 9px 7px}.p-side-traffic-head{font-size:12px}.p-side-traffic-head b{font-size:13px}.p-side-traffic-foot{font-size:10px}}

/* 首页上下均分填满（2026-12-21）：下行流量挪走后首页底部空一大截，改两列等高拉满窗口、卡片按比例分高、卡内行距均分；字号不动，只调高度/间距 */
.page-body:has(>.p-home){display:flex;flex-direction:column}
.p-home{flex:1;min-height:0}
.p-home-cols{flex:1;min-height:0;align-items:stretch;gap:12px}
.p-home .p-left-col,.p-home .p-right-col{gap:12px;min-height:0}
.p-home .p-card{padding:14px 16px;gap:8px}
/* 右列（当前节点+代理IP）：节点卡占大头，IP 卡占小头 */
.p-home .p-left-col>.p-node-card{flex:2.15 1 0;min-height:0}
.p-home .p-left-col>.p-card:last-child{flex:1 1 0;min-height:0;justify-content:space-evenly}
.p-home .p-node-grid{flex:1;min-height:0;display:flex}
.p-home .p-node-info{flex:1;min-height:0;padding:10px 12px;gap:8px}
.p-home .p-fastest{flex:1;min-height:0;justify-content:space-evenly;padding-top:6px}
.p-home .p-fastest-item{padding:6px 8px}
.p-home .p-auto-btn{min-height:54px}
.p-home .p-exit-row{flex:1;min-height:0}
.p-home .p-exit-info{justify-content:space-evenly;gap:6px}
/* 左列（系统代理/TUN+代理模式+内核）：三卡按内容比例分高，卡内上下均分 */
.p-home .p-right-col>.p-card:nth-child(1){flex:1.15 1 0;min-height:0;justify-content:space-evenly}
.p-home .p-right-col>.p-card:nth-child(2){flex:.8 1 0;min-height:0;justify-content:space-evenly}
.p-home .p-right-col>.p-card:nth-child(3){flex:1.45 1 0;min-height:0;justify-content:space-evenly}
.p-home .p-net-row{padding:10px 0}
.p-home .p-net-row.last{padding-bottom:10px}
.p-home .p-mode-seg button{padding:10px 2px}
.p-home .p-kv{padding:3px 0}
@media(max-width:900px){
  .page-body:has(>.p-home){display:block}
  .p-home-cols{align-items:start}
  .p-home{flex:none;height:auto}.p-home .p-left-col>.p-card,.p-home .p-right-col>.p-card,.p-home .p-left-col>.p-node-card,.p-home .p-left-col>.p-card:last-child,.p-home .p-right-col>.p-card:nth-child(1),.p-home .p-right-col>.p-card:nth-child(2),.p-home .p-right-col>.p-card:nth-child(3){flex:none!important;min-height:auto}
  .p-home .p-node-grid,.p-home .p-node-info,.p-home .p-fastest,.p-home .p-exit-row{flex:none}
}

/* 首页自适应+流量高亮（2026-12-21）：小窗口不硬挤——窄/矮时单列自然高度滚动；流量数字分色，波形带速度刻度与当前速度 */
.p-home-cols{grid-template-columns:minmax(230px,.95fr) minmax(0,1.75fr)}
.p-home .p-card{min-width:0}.p-home .p-fastest-item{max-width:none}.p-exit-foot{flex-wrap:wrap}
.p-sub-traffic-stats{grid-template-columns:repeat(auto-fit,minmax(118px,1fr))}
.p-sub-traffic-stats b.hl-today{color:#059669}.p-sub-traffic-stats b.hl-yesterday{color:#2563eb}.p-sub-traffic-stats b.hl-hour{color:#0891b2}.p-sub-traffic-stats b.hl-total{color:#0f766e}
.p-sub-traffic-head b{color:#059669}
.p-wave{position:relative;margin-top:4px}.p-wave .p-traffic-svg{margin-top:0}
.p-wave-grid{stroke:#e2e8f0;stroke-width:1;vector-effect:non-scaling-stroke}
.p-wave-scale{position:absolute;left:2px;font-size:10px;color:#94a3b8;font-variant-numeric:tabular-nums;pointer-events:none}
.p-wave-scale.top{top:0}.p-wave-scale.mid{top:42%}.p-wave-scale.bot{bottom:0}
.p-wave-now{position:absolute;right:4px;top:2px;padding:1px 9px;border-radius:999px;background:#ecfdf5;color:#059669;font-size:13px;font-weight:800;font-variant-numeric:tabular-nums;pointer-events:none}
.p-traffic-foot b{font-variant-numeric:tabular-nums}.hl-speed{color:#059669;font-size:15px}.hl-peak{color:#2563eb;font-size:14px}
.hl-speed.sp-fast,.p-wave-now.sp-fast{color:#047857}.hl-speed.sp-mid,.p-wave-now.sp-mid{color:#059669}.hl-speed.sp-low,.p-wave-now.sp-low{color:#0284c7}.hl-speed.sp-zero,.p-wave-now.sp-zero{color:#94a3b8}
.p-wave-now.sp-low{background:#f0f9ff}.p-wave-now.sp-zero{background:#f8fafc}
@media(max-width:1080px){.p-aside{width:172px;flex-basis:172px}.p-aside nav button{font-size:17px;padding:12px 12px}.page-body{padding:12px 16px 18px}.p-home-cols{grid-template-columns:minmax(210px,.9fr) minmax(0,1.5fr)}}
@media(max-width:960px){
  .p-aside{width:148px;flex-basis:148px;padding:12px 8px}.p-aside nav button{font-size:15px;letter-spacing:.06em;padding:10px 9px;min-height:46px;gap:8px}.p-aside .p-brand-text b{font-size:14px}.p-aside .p-brand-icon,.p-aside .p-brand-icon img{width:32px;height:32px}
  .page-body:has(>.p-home){display:block}.p-home-cols{grid-template-columns:minmax(0,1fr);align-items:start}
  .p-home{flex:none;height:auto}.p-home .p-left-col>.p-card,.p-home .p-right-col>.p-card,.p-home .p-left-col>.p-node-card,.p-home .p-left-col>.p-card:last-child,.p-home .p-right-col>.p-card:nth-child(1),.p-home .p-right-col>.p-card:nth-child(2),.p-home .p-right-col>.p-card:nth-child(3){flex:none!important;min-height:auto}
  .p-home .p-node-grid,.p-home .p-node-info,.p-home .p-fastest,.p-home .p-exit-row{flex:none}
  .p-home .p-auto-btn{min-height:46px}
}
@media(max-height:680px){
  .page-body:has(>.p-home){display:block}.p-home-cols{align-items:start}
  .p-home{flex:none;height:auto}.p-home .p-left-col>.p-card,.p-home .p-right-col>.p-card,.p-home .p-left-col>.p-node-card,.p-home .p-left-col>.p-card:last-child,.p-home .p-right-col>.p-card:nth-child(1),.p-home .p-right-col>.p-card:nth-child(2),.p-home .p-right-col>.p-card:nth-child(3){flex:none!important;min-height:auto}
  .p-home .p-node-grid,.p-home .p-node-info,.p-home .p-fastest,.p-home .p-exit-row{flex:none}
  .p-home .p-card{padding:10px 14px}.p-home .p-auto-btn{min-height:44px}.p-home .p-fastest-item{padding:3px 8px}.p-home .p-net-row{padding:6px 0}
}

/* 品牌图标+名字不超侧栏边框（2026-12-21 ClashMimoV1，真机溢出后收紧） */
.p-aside{overflow:hidden}
.p-aside .p-brand{width:100%;max-width:100%;box-sizing:border-box;overflow:hidden;gap:7px;padding:4px 2px 18px}
.p-aside .p-brand-icon,.p-aside .p-brand-icon img{width:34px;height:34px;flex:none}
.p-aside .p-brand-text{flex:1 1 auto;min-width:0;overflow:hidden}
.p-aside .p-brand-text b{display:block;font-size:15.5px;letter-spacing:-.2px;white-space:nowrap}
@media(max-width:1100px){.p-aside .p-brand{gap:6px;padding:4px 0 16px}.p-aside .p-brand-icon,.p-aside .p-brand-icon img{width:28px;height:28px}.p-aside .p-brand-text b{font-size:13.5px}}
@media(max-width:960px){.p-aside .p-brand{gap:5px;padding:3px 0 12px}.p-aside .p-brand-icon,.p-aside .p-brand-icon img{width:24px;height:24px}.p-aside .p-brand-text b{font-size:11.5px}}
</style>
