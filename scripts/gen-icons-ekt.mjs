/**
 * 由 ekt.png（500x500 白底）生成小尺寸用的标识：
 *  - src/assets/ekt.png        透明底、保留彩色花瓣（浅色背景用）
 *  - src/assets/ekt-white.png  透明底全白（彩色/深色背景用）
 *  - public/favicon-32.png     白底 32
 *  - public/apple-touch-icon.png / icon-192.png / icon-512.png 白底方图
 * 用法：node scripts/gen-icons-ekt.mjs "C:/Users/Administrator/Downloads/ekt.png"
 */
import sharp from 'sharp'
import path from 'node:path'
import fs from 'node:fs/promises'

const src = process.argv[2] || 'C:/Users/Administrator/Downloads/ekt.png'
const pub = path.resolve('public')
const assets = path.resolve('src/assets')

// 白底 → 透明（保留原色）：alpha = 1 - min(r,g,b)/255，再按白底反预乘还原颜色
const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const { width, height, channels } = info
const out = Buffer.alloc(width * height * 4)
let minX = width, minY = height, maxX = -1, maxY = -1

for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * channels
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const a0 = channels === 4 ? data[i + 3] : 255
    const m = Math.min(r, g, b)
    const a = Math.round((1 - m / 255) * (a0 / 255) * 255)
    const j = (y * width + x) * 4
    if (a === 0) { out[j] = out[j + 1] = out[j + 2] = out[j + 3] = 0; continue }
    const k = a / 255
    out[j] = Math.max(0, Math.min(255, Math.round((r - (1 - k) * 255) / k)))
    out[j + 1] = Math.max(0, Math.min(255, Math.round((g - (1 - k) * 255) / k)))
    out[j + 2] = Math.max(0, Math.min(255, Math.round((b - (1 - k) * 255) / k)))
    out[j + 3] = a
    if (a > 10) {
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
}
if (maxX < 0) throw new Error('没有识别到内容区域')

const pad = 3
const left = Math.max(0, minX - pad), top = Math.max(0, minY - pad)
const w = Math.min(width - left, maxX - minX + 1 + pad * 2)
const h = Math.min(height - top, maxY - minY + 1 + pad * 2)
console.log(`内容区域 ${w}x${h}`)

const trimmed = await sharp(out, { raw: { width, height, channels: 4 } })
  .extract({ left, top, width: w, height: h }).png().toBuffer()

// 透明彩色版（高 256，等比）
const mark = await sharp(trimmed).resize({ height: 256, fit: 'inside' }).png().toBuffer()
await fs.writeFile(path.join(assets, 'ekt.png'), mark)

// 全白版：保留 alpha，RGB 全白
const white = await sharp(trimmed).resize({ height: 256, fit: 'inside' })
  .ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const wd = Buffer.alloc(white.data.length)
for (let p = 0; p < white.data.length; p += 4) {
  wd[p] = 255; wd[p + 1] = 255; wd[p + 2] = 255
  wd[p + 3] = white.data[p + 3] >= 40 ? white.data[p + 3] : 0
}
const whiteBuf = await sharp(wd, { raw: { width: white.info.width, height: white.info.height, channels: 4 } }).png().toBuffer()
await fs.writeFile(path.join(assets, 'ekt-white.png'), whiteBuf)

// 白底方图：白色版面 + 居中标示（favicon 用更大占比，保证 16/32px 还能认出）
async function plate(size, relWidth, file, bg = '#ffffff') {
  const innerW = Math.round(size * relWidth)
  const inner = await sharp(mark).resize({ width: innerW, height: innerW, fit: 'inside' }).png().toBuffer()
  await sharp({ create: { width: size, height: size, channels: 4, background: bg } })
    .composite([{ input: inner, gravity: 'center' }])
    .png()
    .toFile(path.join(pub, file))
}
await plate(32, 0.92, 'favicon-32.png')
await plate(180, 0.72, 'apple-touch-icon.png')
await plate(192, 0.7, 'icon-192.png')
await plate(512, 0.68, 'icon-512.png')

const [m1, m2] = [await sharp(path.join(assets, 'ekt.png')).metadata(), await sharp(path.join(assets, 'ekt-white.png')).metadata()]
console.log('ekt.png', `${m1.width}x${m1.height}`, '| ekt-white.png', `${m2.width}x${m2.height}`)
