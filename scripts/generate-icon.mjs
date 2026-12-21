// VueClashMimo 图标已重新设计为 build/icon.png（1024x1024）：白底猫标志（尾巴带节点）（绿到蓝渐变，无紫色）。
// 打包时保留这张设计图，不再用旧的程序绘制图覆盖；缺失时直接报错，避免悄悄换回旧图标。
import fs from 'node:fs'; import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const icon = path.join(root, 'build/icon.png')
if (!fs.existsSync(icon) || fs.statSync(icon).size < 10000) throw new Error('build/icon.png 缺失或过小，请恢复 VueClashMimo 图标')
console.log('图标已保留 build/icon.png', fs.statSync(icon).size, '字节')
