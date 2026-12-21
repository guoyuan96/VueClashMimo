// 版本号唯一来源 package.json；检查更新只手动触发，查 GitHub Releases 最新版比对。
// 仓库私有/未发 Release 时接口返回 404，如实提示，不假装已是最新。
// 不做自动下载安装：未签名 macOS 自动更新会被 Gatekeeper 拦，有新版打开下载页手动装 DMG。
import pkg from '../package.json'
export const APP_VERSION = pkg.version
export function compareVersion(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map(x => parseInt(x, 10) || 0)
  const pb = String(b || '').replace(/^v/i, '').split('.').map(x => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d > 0 ? 1 : -1
  }
  return 0
}
export async function checkForUpdate(repo, current = APP_VERSION, fetchFn = fetch) {
  const res = await fetchFn(`https://api.github.com/repos/guoyuan96/${repo}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' }
  })
  if (res.status === 404) return { status: 'no-release', current, latest: '', url: `https://github.com/guoyuan96/${repo}/releases`,
    message: `当前 v${current}；未找到公开版本（仓库私有或还没发 Release），无法确认有没有新版` }
  if (!res.ok) throw new Error(`检查更新失败：GitHub 返回 ${res.status}`)
  const data = await res.json()
  const latest = String(data.tag_name || '').replace(/^v/i, '')
  if (!latest) throw new Error('检查更新失败：Release 没有版本号标签')
  const dmg = (data.assets || []).find(a => /\.dmg$/i.test(a.name || ''))
  const url = dmg?.browser_download_url || data.html_url || `https://github.com/guoyuan96/${repo}/releases`
  if (compareVersion(latest, current) > 0)
    return { status: 'available', current, latest, url, message: `有新版本 v${latest}（当前 v${current}），点「打开下载」下载 DMG 安装` }
  return { status: 'latest', current, latest, url, message: `已是最新版本 v${current}` }
}
