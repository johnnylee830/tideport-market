import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { createCollector } from '../src/research/server.mjs'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
async function course(page: Page) {
  const modal = page.getByRole('dialog')
  await expect(modal).toContainText('金融小學堂')
  const slider = modal.getByRole('slider')
  const before = await slider.inputValue()
  await slider.press('End')
  if ((await slider.inputValue()) === before) await slider.press('Home')
  await expect(button(page, '送出答案')).toBeDisabled()
  await modal.locator('.lesson-quiz button').first().click()
  await button(page, '送出答案').click()
  await expect(modal.getByRole('status').last()).toContainText(/答對|正解/)
  await button(page, '完成課程，回到遊戲').click()
}
test('手機遊玩可查預告、選讀課程、按可見價放空後回補', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await page.goto('./')
  await button(page, /^10 日試玩/).click()
  await button(page, '開始 10 日試玩').click()
  await button(page, '坐到書桌前').click()
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await fits()
  await button(page, '事件日曆').click()
  await page.locator('.ti-title').first().click()
  await expect(page.locator('.ti-item').first()).toHaveAttribute('data-channel', 'calendar')
  await button(page, '查閱來源').click()
  await button(page, '相關課程').click()
  await course(page)
  await expect(page.locator('.ti-evidence').first()).toBeVisible()
  await fits()
  await button(page, '手機').click()
  await expect(page.locator('.ti-item[data-channel=phone]')).toHaveCount(2)
  await button(page, '小學堂').click()
  await expect(page.locator('.shelf-grid .barlink')).toHaveCount(19)
  await expect(page.locator('.school-shelf .tag')).toHaveText('已完成 1 / 19')
  await page.locator('.shelf-grid').getByRole('button', { name: /升息/ }).click()
  await expect(page.getByLabel('年利率')).toBeVisible()
  await button(page, '關閉').click()
  for (const side of ['放空', '回補']) {
    const day = (await page.locator('.dateblock b').innerText()).replaceAll('.', '-')
    await button(page, '市場').click()
    await page.locator('.stocklist').getByRole('button', { name: /蘋果/ }).click()
    const quote = await page.locator('.markets .quote').innerText()
    await button(page, side).click()
    if (side === '放空') {
      await page.getByLabel('放空金額').fill('500')
      await button(page, '了解放空與回補').click()
      await course(page)
      await expect(page.getByLabel('放空金額')).toHaveValue('500')
    } else await button(page, '全部').click()
    await button(page, '加入委託').click()
    await button(page, /^睡覺/).click()
    const modal = page.getByRole('dialog')
    await expect(modal).toContainText('按 ' + day + ' 當日報價成交')
    await expect(modal).toContainText(quote)
    await fits()
    await button(page, '確認並睡覺').click()
    const fill = modal
      .locator('.statement')
      .filter({ hasText: side + ' ' })
      .first()
    await expect(fill).toContainText(day)
    await expect(fill).toContainText(quote)
    await button(page, '開始今天').click()
  }
  await button(page, '資產').click()
  await expect(page.locator('.tf-positions')).toContainText('實現損益')
  await fits()
})

for (const [design, group] of [
  ['school', 'A'],
  ['school', 'B'],
  ['required', 'A'],
  ['required', 'B'],
] as const) {
  test('隔離研究服務 ' + design + ' ' + group + ' 的學堂權限和真實操作資料格式', async ({ browser }) => {
    const origins: string[] = [],
      password = randomUUID()
    const api = createCollector({ database: ':memory:', password, origins, staticDir: resolve('dist') })
    api.listen(0, '127.0.0.1')
    await once(api, 'listening')
    const address = api.address()
    if (!address || typeof address === 'string') throw Error('無法啟動')
    const url = 'http://127.0.0.1:' + address.port
    origins.push(url)
    const r = await browser.newPage(),
      s = await browser.newPage()
    try {
      await r.goto(url + '/#research')
      await button(r, '集中回收').click()
      await r.locator('input[type=url]').fill(url)
      await r.locator('input[type=password]').fill(password)
      await button(r, '登入工作站').click()
      await r.getByLabel('活動名稱').fill('記憶體驗收')
      await r.getByLabel('研究設計').selectOption(design)
      await r.getByLabel('分派方式').selectOption(group)
      await button(r, '產生活動代碼').click()
      const code = await r.locator('.tp-r-activity strong').first().innerText()
      await s.goto(url + '/#join=' + code)
      await s.locator('input[type=url]').fill(url)
      await s.getByRole('checkbox').check()
      await button(s, '確認加入').click()
      for (let i = 0; i < 5; i++) {
        await s.locator('.choices button').first().click()
        await button(s, i === 4 ? '確認提交' : '下一題').click()
      }
      await button(s, '坐到書桌前').click()
      const enabled = design === 'required' || group === 'A',
        forced = design === 'required' && group === 'A'
      await expect(button(s, '小學堂')).toHaveCount(enabled ? 1 : 0)
      await button(s, '事件日曆').click()
      await s.locator('.ti-title').first().click()
      await expect(button(s, '相關課程')).toHaveCount(enabled ? 1 : 0)
      await button(s, '查閱來源').click()
      await button(s, '市場').click()
      await button(s, '放空').click()
      await expect(button(s, '了解放空與回補')).toHaveCount(enabled ? 1 : 0)
      await button(s, '書桌').click()
      await button(s, /^睡覺/).click()
      if (forced) {
        await expect(button(s, '確認並睡覺')).toBeDisabled()
        await s.getByRole('dialog').locator('.lesson-call').click()
        await button(s, '關閉').click()
        await expect(button(s, '確認並睡覺')).toBeDisabled()
        await s.getByRole('dialog').locator('.lesson-call').click()
        await course(s)
      } else if (enabled) {
        await expect(button(s, '確認並睡覺')).toBeEnabled()
        await button(s, '繼續查看').click()
        await s.locator('.brief .lesson-call').click()
        await course(s)
        await button(s, /^睡覺/).click()
      }
      await expect(button(s, '確認並睡覺')).toBeEnabled()
      const sync = s.waitForResponse(
        (x) => x.url().endsWith('/v1/sync') && x.request().postDataJSON().decisions.length === 1,
        { timeout: 10000 },
      )
      await button(s, '確認並睡覺').click()
      expect((await sync).ok()).toBe(true)
      await button(r, '重新整理').click()
      await expect(r.locator('.tp-r-counts b').first()).toContainText('1 人')
      await button(r, '學習成效').click()
      await expect(r.locator('body')).toContainText('小學堂')
      await button(r, '資料匯出').click()
      const dl = r.waitForEvent('download')
      await button(r, '完整 JSON').click()
      const {
        records: [record],
      } = JSON.parse(await readFile(await (await dl).path(), 'utf-8'))
      expect(record.activity).toMatchObject({ version: 'tideport-v3', design, group })
      const events = record.events as { code: string; action: string; detail: string }[]
      expect(events.some((e) => e.code === 'F')).toBe(true)
      expect(
        events
          .filter((e) => 'LIQK'.includes(e.code))
          .map((e) => e.code)
          .join(''),
      ).toBe(enabled ? (forced ? 'LLIQK' : 'LIQK') : '')
      expect(events.filter((e) => e.action === 'lesson-time')).toHaveLength(enabled ? (forced ? 2 : 1) : 0)
      if (enabled) {
        const k = events.find((e) => e.code === 'K')!
        expect(k.action.startsWith('forced:')).toBe(forced)
        expect(JSON.parse(k.detail).required).toBe(forced)
        expect(typeof JSON.parse(events.find((e) => e.code === 'Q')!.detail).correct).toBe('boolean')
      }
    } finally {
      await r.close()
      await s.close()
      api.closeAllConnections()
      api.close()
    }
  })
}
