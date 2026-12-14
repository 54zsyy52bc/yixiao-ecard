// 快速 UI 验收：管理员团队页面 + 权限勾选弹窗
import { chromium } from 'playwright-core'

const BASE = 'https://yixiao-ecard.pages.dev'
const PW = '8649344274'

const b = await chromium.launch({ channel: 'msedge' })
const p = await b.newPage({ viewport: { width: 1360, height: 900 } })
await p.goto(BASE, { waitUntil: 'networkidle' })
await p.getByRole('button', { name: '管理员' }).first().click()
await p.locator('input').nth(0).fill('admin')
await p.locator('input[type=password]').fill(PW)
await p.getByRole('button', { name: '登录' }).click()
await p.waitForTimeout(1800)

await p.getByRole('button', { name: /管理员团队/ }).first().click()
await p.waitForSelector('.admin-card', { timeout: 15000 }).catch(() => {})
await p.waitForTimeout(600)
await p.screenshot({ path: 'shots/perms-01-team.png', fullPage: false })

await p.getByRole('button', { name: /新增管理员/ }).first().click()
await p.waitForTimeout(500)
await p.screenshot({ path: 'shots/perms-02-new.png', fullPage: false })

// 关掉弹窗，看手机端
await p.keyboard.press('Escape').catch(() => {})
await p.locator('.modal-head .icon-btn').first().click().catch(() => {})
const m = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true })
await m.goto(BASE, { waitUntil: 'networkidle' })
await m.getByRole('button', { name: '管理员' }).first().click()
await m.locator('input').nth(0).fill('admin')
await m.locator('input[type=password]').fill(PW)
await m.getByRole('button', { name: '登录' }).click()
await m.waitForTimeout(1800)
await m.getByRole('button', { name: '更多' }).first().click()
await m.waitForTimeout(400)
await m.screenshot({ path: 'shots/perms-03-mobile-sheet.png' })
await m.getByRole('button', { name: /管理员团队/ }).first().click()
await m.waitForSelector('.admin-card', { timeout: 15000 }).catch(() => {})
await m.waitForTimeout(600)
await m.screenshot({ path: 'shots/perms-04-mobile-team.png' })

console.log('ok')
await b.close()
