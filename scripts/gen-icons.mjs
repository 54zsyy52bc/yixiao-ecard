/**
 * 由原始 500x500 白底图标生成整套站点标识：
 *  - logo-mark.png    透明底黑色标识（用于浅色背景）
 *  - logo-white.png   透明底白色标识（用于蓝色顶栏 / 蓝色底）
 *  - favicon-32.png   透明底小图标
 *  - icon-192/512.png 蓝底白标应用图标（圆角矩形外的方形，交给系统裁切）
 *  - apple-touch-icon.png 180
 * 用法：node scripts/gen-icons.mjs "../../Downloads/e.png"
 */
import sharp from 'sharp'
import path from 'node:path'
import fs from 'node:fs/promises'

const src = process.argv[2] || 'C:/Users/Administrator/Downloads/e.png'
const outDir = path.resolve('public')
await fs.mkdir(outDir, { recursive: true })

// 1) 白底 → 透明：白色越白越透明，像素统一为纯黑，保留原有明暗过渡
const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const { width, height, channels } = info
const out = Buffer.alloc(width * height * 4)
let minX = width, minY = height, maxX = -1, maxY = -1

for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * channels
    const r = data[i], g = data[i + 1], b = data[i + 2], a0 = channels === 4 ? data[i + 3] : 255
    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    // 白底(255) → 0；纯黑(0) → 255。a0 用于处理已有半透明像素
    const alpha = Math.round((255 - lum) * (a0 / 255))
    const j = (y * width + x) * 4
    out[j] = 0; out[j + 1] = 0; out[j + 2] = 0; out[j + 3] = alpha
    if (alpha > 8) {
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
}
if (maxX < 0) throw new Error('未能识别图标内容')

const pad = 2
const left = Math.max(0, minX - pad), top = Math.max(0, minY - pad)
const boxW = Math.min(width - left, maxX - minX + 1 + pad * 2)
const boxH = Math.min(height - top, maxY - minY + 1 + pad * 2)
console.log(`内容区域 ${boxW}x${boxH}（裁剪起点 ${left},${top}）`)

const markBuf = await sharp(out, { raw: { width, height, channels: 4 } })
  .extract({ left, top, width: boxW, height: boxH })
  .png()
  .toBuffer()

// 2) 黑色版 / 白色版（统一缩放到高 256，宽度按比例）
const blackMark = await sharp(markBuf).resize({ height: 256, fit: 'inside' }).png().toBuffer()
await fs.writeFile(path.join(outDir, 'logo-mark.png'), blackMark)

// 白版：单色反白（墨色实心，抗锯齿边缘保留过渡），避免蓝色底上灰条被稀释
const { data: md, info: mi } = await sharp(blackMark).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const white = Buffer.alloc(md.length)
for (let p = 0; p < md.length; p += 4) {
  const a = md[p + 3]
  white[p] = 255; white[p + 1] = 255; white[p + 2] = 255
  white[p + 3] = a >= 72 ? 255 : Math.min(255, Math.round(a * 3.5))
}
const whiteMark = await sharp(white, { raw: { width: mi.width, height: mi.height, channels: 4 } }).png().toBuffer()
await fs.writeFile(path.join(outDir, 'logo-white.png'), whiteMark)

// 3) favicon：透明底，四周留 2px
await sharp(blackMark)
  .resize({ width: 28, height: 28, fit: 'inside' })
  .extend({ top: 2, bottom: 2, left: 2, right: 2, background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .resize(32, 32)
  .png()
  .toFile(path.join(outDir, 'favicon-32.png'))

// 4) 应用图标：品牌蓝底 + 白标（留 24% 安全边距）
async function plate(size, file) {
  const inner = await sharp(whiteMark).resize({ width: Math.round(size * 0.6), height: Math.round(size * 0.6), fit: 'inside' }).png().toBuffer()
  await sharp({ create: { width: size, height: size, channels: 4, background: '#0F6CBD' } })
    .composite([{ input: inner, gravity: 'center' }])
    .png()
    .toFile(path.join(outDir, file))
}
await plate(192, 'icon-192.png')
await plate(512, 'icon-512.png')
await plate(180, 'apple-touch-icon.png')

const list = await fs.readdir(outDir)
console.log('已生成：', list.filter(f => /png$/.test(f)).join(', '))
