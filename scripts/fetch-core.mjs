// 打包前自动下载官方 mihomo darwin-arm64 内核 + geo 数据库（已存在且非空则跳过）
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const VER = 'v1.19.35'
const jobs = [
  { url: `https://github.com/MetaCubeX/mihomo/releases/download/${VER}/mihomo-darwin-arm64-${VER}.gz`, out: 'core/mihomo-darwin-arm64', gz: true, exec: true },
  { url: 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geoip.dat', out: 'core/geo/geoip.dat' },
  { url: 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geosite.dat', out: 'core/geo/geosite.dat' },
]
for (const j of jobs) {
  const dest = path.join(root, j.out)
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) { console.log('已有，跳过', j.out); continue }
  console.log('下载', j.url)
  const r = await fetch(j.url, { redirect: 'follow' })
  if (!r.ok) throw new Error(`下载失败 ${r.status} ${j.url}`)
  let buf = Buffer.from(await r.arrayBuffer())
  if (j.gz) buf = zlib.gunzipSync(buf)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, buf)
  if (j.exec) fs.chmodSync(dest, 0o755)
  console.log('完成', j.out, buf.length, '字节')
}
// 图标缺失时生成占位 PNG（512x512 纯色），避免 electron-builder 因缺图标失败
const icon = path.join(root, 'build/icon.png')
if (!fs.existsSync(icon)) {
  const crcTable = [...Array(256)].map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(512, 0); ihdr.writeUInt32BE(512, 4); ihdr[8] = 8; ihdr[9] = 2
  const raw = Buffer.alloc(512 * (1 + 512 * 3))
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const o = y * (1 + 512 * 3) + 1 + x * 3; raw[o] = 37; raw[o + 1] = 99; raw[o + 2] = 235 }
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
  fs.mkdirSync(path.dirname(icon), { recursive: true }); fs.writeFileSync(icon, png); console.log('已生成占位图标 build/icon.png')
}
console.log('内核与 geo 就绪')
