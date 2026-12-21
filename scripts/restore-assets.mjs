// 还原二进制资产：GitHub 连接器只能推 UTF-8 文本，图标 PNG 以 base64 文本存 assets/*.b64。
// fresh clone 后运行 `node scripts/restore-assets.mjs`（打包命令里的 generate-icon 也会自动调用），
// 解码还原 build/icon.png 与 src/cat.png，并逐个校验 sha256，不一致直接报错、不写坏文件。
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
export const ASSETS = [
  { b64: 'assets/icon.png.b64', out: 'build/icon.png', sha256: '878982ea79e10be4c44466cc62d04e55c2734295b8e4e5531f49053f5df54b83', bytes: 171038 },
  { b64: 'assets/cat.png.b64', out: 'src/cat.png', sha256: '3aea7e34cc257f77f1851c332c25aa7ec4fd70c6bd8a77d58287c9e9eeaed11e', bytes: 29896 },
]
export function restoreAssets() {
  for (const a of ASSETS) {
    const outPath = path.join(root, a.out)
    if (fs.existsSync(outPath)) {
      const cur = crypto.createHash('sha256').update(fs.readFileSync(outPath)).digest('hex')
      if (cur === a.sha256) { console.log('资产已存在且校验一致', a.out); continue }
      console.log('资产存在但校验不一致，用仓库 base64 还原覆盖', a.out)
    }
    const b64Path = path.join(root, a.b64)
    if (!fs.existsSync(b64Path)) throw new Error(`${a.b64} 缺失，无法还原 ${a.out}`)
    const buf = Buffer.from(fs.readFileSync(b64Path, 'utf8').replace(/\s+/g, ''), 'base64')
    const sha = crypto.createHash('sha256').update(buf).digest('hex')
    if (buf.length !== a.bytes || sha !== a.sha256) throw new Error(`${a.out} 还原校验失败：${buf.length} 字节 sha256=${sha}，期望 ${a.bytes} 字节 ${a.sha256}`)
    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, buf)
    console.log('资产已还原并校验一致', a.out, buf.length, '字节')
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) restoreAssets()
