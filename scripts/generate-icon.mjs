// VueClashMimo 图标为 build/icon.png（1024x1024）：白底猫标志（尾巴带节点）（绿到蓝渐变，无紫色）。
// fresh clone 时 build/icon.png 与 src/cat.png 不在仓库二进制里（连接器只能推文本），
// 先从 assets/*.b64 还原并校验 sha256；还原失败直接报错，避免悄悄换回旧图标或缺图打包。
import fs from 'node:fs'; import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { restoreAssets } from './restore-assets.mjs'
restoreAssets()
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const icon = path.join(root, 'build/icon.png')
if (!fs.existsSync(icon) || fs.statSync(icon).size < 10000) throw new Error('build/icon.png 缺失或过小，请运行 node scripts/restore-assets.mjs 恢复 VueClashMimo 图标')
console.log('图标已保留 build/icon.png', fs.statSync(icon).size, '字节')
