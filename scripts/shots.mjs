import { chromium } from 'playwright-core'
import fs from 'node:fs/promises'

const BASE = process.env.SHOT_BASE || 'https://yixiao-ecard.pages.dev'
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy || ''
await fs.mkdir('shots', { recursive: true })

const browser = await chromium.launch({
  channel: 'msedge', headless: true,
  proxy: proxy ? { server: proxy } : undefined,
})
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

async function open(width, height, mobile = false) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
  const page = await ctx.newPage()
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForSelector('.login, .app', { timeout: 30000 })
  return { ctx, page }
}

async function waitImages(page) {
  await page.evaluate(() => Promise.all([...document.images].map(img =>
    img.complete ? 1 : new Promise(res => { img.onload = img.onerror = res; setTimeout(res, 6000) }))))
  await sleep(250)
}

async function login(page, sid, pw, roleLabel) {
  if (roleLabel) await page.click(`.role-tabs button:has-text("${roleLabel}")`)
  await page.fill('input[placeholder="请输入学号或工号"]', sid)
  await page.fill('input[placeholder="请输入密码"]', pw)
  await page.click('button[type="submit"]')
  await page.waitForSelector('.app', { timeout: 40000 })
  await sleep(1200)
  await waitImages(page)
}

const shot = (page, f) => page.screenshot({ path: `shots/${f}` })

// 1 登录（桌面）
{
  const { ctx, page } = await open(1440, 900)
  await waitImages(page)
  await shot(page, '01-login-desktop.png')
  await ctx.close()
}

// 2 管理员桌面
{
  const { ctx, page } = await open(1440, 900)
  await login(page, 'admin', '8649344274', '管理员')
  await shot(page, '02-dashboard-desktop.png')
  for (const [label, file] of [['活动管理', '03-activities-desktop.png'], ['申请审批', '04-review-desktop.png'], ['账号管理', '05-accounts-desktop.png']]) {
    await page.click(`.nav .tab:has-text("${label}")`)
    await sleep(1200)
    await shot(page, file)
  }
  await page.locator('.topbar').screenshot({ path: 'shots/06-topbar.png' })
  await ctx.close()
}

// 3 学生桌面
{
  const { ctx, page } = await open(1440, 900)
  await login(page, '20240115', 'stu123456', '学生')
  await page.click('.nav .tab:has-text("活动报名")')
  await sleep(1200)
  await shot(page, '07-activities-student.png')
  await page.click('.nav .tab:has-text("扫码核验")')
  await sleep(1200)
  await shot(page, '08-verify-student.png')
  await ctx.close()
}

// 4 平板
{
  const { ctx, page } = await open(834, 1000)
  await login(page, 'admin', '8649344274', '管理员')
  await shot(page, '09-dashboard-tablet.png')
  await ctx.close()
}

// 5 手机
{
  const { ctx, page } = await open(390, 844, true)
  await waitImages(page)
  await shot(page, '10-login-mobile.png')
  await login(page, 'admin', '8649344274', '管理员')
  await shot(page, '11-dashboard-mobile.png')
  await ctx.close()
}

await browser.close()
console.log('截图完成')
