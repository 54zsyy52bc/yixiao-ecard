/**
 * 线上验收（只读）：登录管理员走一遍新页面，检查是否正常渲染、无控制台报错
 * 运行：node scripts/prod-v2.mjs
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs/promises'

const BASE = 'https://yixiao-ecard.pages.dev'
const OUT = 'shots/prod-v2'
await fs.mkdir(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const problems = []
const check = (ok, msg) => { if (!ok) problems.push(msg); console.log(`${ok ? '✓' : '✗'} ${msg}`) }

async function open(width, height, { mobile = false, path = '/' } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height }, isMobile: mobile, hasTouch: mobile,
    userAgent: mobile ? 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' : undefined,
  })
  const page = await ctx.newPage()
  const errs = []
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
  page.on('pageerror', e => errs.push('PAGEERROR ' + e.message))
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.waitForSelector('.login, .app, .public, .public-card', { timeout: 40000 })
  return { ctx, page, errs }
}

async function login(page) {
  await page.click('.role-tabs button:has-text("管理员")')
  await page.fill('input[placeholder="请输入学号或工号"]', 'admin')
  await page.fill('input[placeholder="请输入密码"]', process.env.ADMIN_PW || '8649344274')
  await page.click('button[type="submit"]')
  await page.waitForSelector('.app', { timeout: 40000 })
  await sleep(1200)
}

// 桌面
{
  const { ctx, page, errs } = await open(1440, 900)
  await page.screenshot({ path: `${OUT}/01-login.png` })
  await login(page)
  await page.screenshot({ path: `${OUT}/02-dash.png` })

  await page.click('.nav .tab:has-text("学生名册")')
  await sleep(900)
  await page.screenshot({ path: `${OUT}/03-students.png` })
  await page.click('button:has-text("批量导入")')
  await page.waitForSelector('.modal.wide')
  await page.click('button:has-text("载入示例")')
  await sleep(400)
  const stat = (await page.textContent('.batch-stat')).replace(/\s+/g, ' ')
  check(stat.includes('2'), `线上批量导入解析正常：${stat}`)
  await page.screenshot({ path: `${OUT}/04-batch.png` })
  await page.click('.modal-head .icon-btn')

  await page.click('.nav .tab:has-text("个人中心")')
  await sleep(800)
  check(await page.isVisible('.profile-hero'), '线上个人中心渲染')
  await page.screenshot({ path: `${OUT}/05-profile.png` })

  await page.click('.nav .tab:has-text("关于")')
  await sleep(700)
  check(await page.isVisible('.about-hero'), '线上关于页渲染')
  await page.screenshot({ path: `${OUT}/06-about.png` })

  await page.click('.nav .tab:has-text("NFC 写卡")')
  const nfcOk = await page.waitForSelector('.nfc-unsupported, .nfc-grid', { timeout: 40000 }).then(() => true).catch(() => false)
  check(nfcOk, '线上 NFC 页渲染（懒加载完成后）')
  await page.screenshot({ path: `${OUT}/07-nfc.png` })

  check(errs.length === 0, `线上桌面无控制台报错${errs.length ? '：' + errs.slice(0, 2).join(' | ') : ''}`)
  await ctx.close()
}

// 手机
{
  const { ctx, page, errs } = await open(390, 844, { mobile: true })
  await login(page)
  const tabs = await page.$$eval('.nav .tab', els => els.filter(e => e.offsetParent !== null).map(e => e.textContent.trim()))
  check(tabs.includes('更多') && tabs.length === 5, `线上手机底部导航：${tabs.join(' / ')}`)
  await page.screenshot({ path: `${OUT}/08-mobile-dash.png` })
  await page.click('.nav .tab:has-text("更多")')
  await page.waitForSelector('.sheet')
  await page.screenshot({ path: `${OUT}/09-mobile-sheet.png` })
  await page.click('.sheet-item:has-text("关于")')
  await sleep(700)
  await page.screenshot({ path: `${OUT}/10-mobile-about.png` })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check(overflow <= 1, `手机无横向溢出（${overflow}px）`)
  // 输入框字号（登录页）
  const fs2 = await page.evaluate(() => {
    const el = document.createElement('input'); document.body.appendChild(el)
    const v = getComputedStyle(el).fontSize; el.remove(); return v
  })
  check(parseFloat(fs2) >= 16, `手机输入框字号 ${fs2}（≥16 防 iOS 缩放）`)
  check(errs.length === 0, `线上手机无控制台报错${errs.length ? '：' + errs.slice(0, 2).join(' | ') : ''}`)
  await ctx.close()
}

// 公开核验：不存在的凭证
{
  const { ctx, page, errs } = await open(390, 844, { mobile: true, path: '/verify/DZ20261299ZZZZ' })
  await page.waitForTimeout(1500)
  const t = await page.textContent('.public-card')
  check(t.includes('核验未通过'), '线上公开核验页：无效凭证提示正确')
  await page.screenshot({ path: `${OUT}/11-public-invalid.png` })
  check(errs.length === 0, `公开页无报错${errs.length ? '：' + errs[0] : ''}`)
  await ctx.close()
}

await browser.close()
console.log('\n问题汇总：' + (problems.length ? '\n - ' + problems.join('\n - ') : '无'))
process.exit(problems.length ? 1 : 0)
