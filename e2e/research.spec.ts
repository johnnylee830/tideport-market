import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { createCollector } from '../src/research/server.mjs'
for (const duration of [10, 36] as const) {
  test('獨立學生端送出 ' + duration + ' 日研究紀錄，研究者端收到並可匯出', async ({ browser }) => {
    const origins: string[] = []
    const pass = randomUUID()
    const api = createCollector({
      database: ':memory:',
      password: pass,
      origins,
      staticDir: resolve('dist'),
    })
    api.listen(0, '127.0.0.1')
    await once(api, 'listening')
    const address = api.address()
    if (!address || typeof address === 'string') throw Error('測試服務啟動失敗')
    const url = 'http://127.0.0.1:' + address.port
    origins.push(url)
    const researcher = await browser.newPage(
      duration === 10 ? { viewport: { width: 375, height: 720 } } : {},
    )
    const s = await browser.newPage({ viewport: { width: 389, height: 825 } })
    const button = (p: Page, name: string | RegExp) =>
      p.getByRole('button', { name, exact: typeof name === 'string' })
    const errors: string[] = []
    for (const page of [researcher, s]) page.on('pageerror', (err) => errors.push(err.message))
    try {
      await researcher.goto(url)
      await button(researcher, '研究者後台').click()
      const stats = researcher.locator('.tp-r-counts b')
      await expect(stats).toHaveText(['0 人', '0 筆', '0 次'])
      await button(researcher, '集中回收').click()
      await researcher.locator('input[type=url]').fill(url)
      await researcher.locator('input[type=password]').fill(pass)
      await button(researcher, '登入工作站').click()
      await expect(stats).toHaveText(['0 人', '0 筆', '0 次'])
      const short = researcher.getByRole('radio', { name: '10 日試玩版' })
      const full = researcher.getByRole('radio', { name: '36 日完整版' })
      await expect(short).toBeChecked()
      await expect(short).toBeInViewport({ ratio: 1 })
      await expect(full).toBeInViewport({ ratio: 1 })
      if (duration === 36) await full.check()
      await expect(researcher.getByText('已選 ' + duration + ' 個決策日')).toBeVisible()
      await researcher.getByLabel('活動名稱').fill('自動測試・不留資料')
      await button(researcher, '產生活動代碼').click()
      const invitation = await researcher.locator('.tp-r-activity strong').first().innerText()
      await expect(researcher.locator('.tp-r-activity strong')).toBeInViewport({ ratio: 1 })
      await expect(stats).toHaveText(['0 人', '0 筆', '0 次'])
      await button(researcher, '行為分析').click()
      await expect(researcher.getByText('尚無可分析的行為轉換')).toBeVisible()
      await expect(researcher.locator('.tp-r-matrix, .tp-r-network')).toHaveCount(0)
      await researcher.locator('.tp-r-tabs button').first().click()
      const code = s.getByPlaceholder('輸入研究者提供的代碼')
      if (duration === 10) {
        await s.goto(url + '/#join=' + invitation)
        await expect(code).toHaveValue(invitation)
        await expect(s.getByText('10 日試玩版', { exact: true })).toBeVisible()
        await expect(s.getByRole('checkbox')).not.toBeChecked()
      } else {
        await s.goto(url)
        await button(s, /加入研究/).click()
        await button(s, '集中回收').click()
        await code.fill(invitation)
        await expect(s.getByText('36 日完整版', { exact: true })).toBeVisible()
      }
      await s.locator('input[type=url]').fill(url)
      await s.getByRole('checkbox').check()
      await button(s, '確認加入').click()
      async function quiz() {
        for (let i = 0; i < 5; i++) {
          await s.locator('.choices button').first().click()
          await button(s, i === 4 ? '確認提交' : '下一題').click()
        }
      }
      await quiz()
      await expect(s.locator('.guide')).toContainText(duration + ' 個決策日')
      await expect(s).toHaveURL(url + '/')
      await button(s, '坐到書桌前').click()
      await expect(s.locator('.ticker')).not.toContainText('AAPL')
      await button(s, '閱讀快訊').click()
      await s.getByRole('dialog').getByText('查閱來源').click()
      await button(s, '回到桌面').click()
      await expect(s.locator('.navrow')).toContainText('已同步', { timeout: 8000 })
      for (let i = 0; i < duration; i++) {
        if (duration === 10 && i === 5) {
          await button(s, '存檔與選單').click()
          await button(s, '儲存並回主畫面').click()
          await s.reload()
          await button(s, /^繼續遊戲/).click()
          await button(s, /研究活動.*10 日.*第 6 日/).click()
        }
        await expect(s.locator('.chap')).toContainText(String(i + 1).padStart(2, '0') + ' / ' + duration)
        await button(s, /^睡覺/).click()
        if (duration === 10 ? i === 2 || i === 6 : i % 6 === 2) {
          await expect(button(s, '確認並睡覺')).toBeDisabled()
          await s.getByLabel('睡前理由').fill('根據新聞調整現金，準備交學費。')
        }
        if (i === 0) await button(s, '我決定主動觀望').click()
        await button(s, '確認並睡覺').click()
        if (i < duration - 1) await button(s, '開始今天').click()
      }
      await expect(button(s, '直接查看試玩結果')).toHaveCount(0)
      for (let i = 0; i < 2; i++) {
        await s.locator('.choices button').first().click()
        await s.getByRole('textbox').fill('來源相同，先保留現金。')
        await button(s, i ? '確認提交' : '下一題').click()
      }
      await quiz()
      await s.getByRole('textbox').fill('重新檢查風險')
      const synced = s.waitForResponse(
        (r) => r.url().endsWith('/v1/sync') && r.ok() && r.request().postDataJSON()?.completed,
      )
      await button(s, '完成航程').click()
      await synced
      await button(researcher, '重新整理').click()
      await expect(researcher.locator('body')).toContainText('已完成')
      await expect(stats).toHaveText(['1 人', '3 筆', '2 次'])
      await expect(researcher.locator('.tp-r-completion')).toContainText('100.0%')
      await expect(researcher.locator('.tp-r-completion')).toContainText('完成時間中位數')
      await expect(researcher.locator('body')).toContainText(duration + '/' + duration)
      await button(researcher, '行為分析').click()
      await expect(researcher.getByText(/Lag ＋?\+?1/).first()).toBeVisible()
      await expect(researcher.locator('.tp-r-matrix [title^="N → S"]')).toHaveText('1')
      await button(researcher, '匿名盲評').click()
      await expect(researcher.getByText('評閱依據')).toBeVisible()
      await button(researcher, '資料匯出').click()
      const downloading = researcher.waitForEvent('download')
      await button(researcher, '完整 JSON').click()
      const data = JSON.parse(await readFile(await (await downloading).path(), 'utf8'))
      expect(data.records).toHaveLength(1)
      const record = data.records[0]
      expect(record.decisions).toHaveLength(duration)
      expect(data.activity.studyDays ?? 36).toBe(duration)
      expect(record.activity.studyDays ?? 36).toBe(duration)
      expect(record.decisions.filter((d: { reason: string }) => d.reason)).toHaveLength(
        duration === 10 ? 2 : 6,
      )
      if (duration === 10) {
        const next = researcher.waitForEvent('download')
        await button(researcher, '參與者 CSV').click()
        const csv = await readFile(await (await next).path(), 'utf8')
        expect(csv).toContain('"studyDays"')
        expect(csv).toContain('"10"')
        await button(researcher, '＋ 建立活動').click()
        await expect(short).toBeChecked()
        await expect(full).toBeInViewport()
        await full.check()
        await researcher.getByLabel('活動名稱').fill('另一活動・記憶體')
        await button(researcher, '產生活動代碼').click()
        await expect(stats).toHaveText(['0 人', '0 筆', '0 次'])
        await expect(researcher.locator('.tp-r-activity strong')).toBeInViewport({ ratio: 1 })
        await researcher.getByLabel('版本篩選').selectOption('10')
        await expect(stats).toHaveText(['1 人', '3 筆', '2 次'])
      }
      expect(record.completed).toBe(true)
      expect(record.pre.length + record.post.length).toBe(10)
      expect(record.transfer).toHaveLength(2)
      expect(
        record.events
          .filter((e: { code: string }) => e.code !== 'system')
          .map((e: { code: string }) => e.code),
      ).toEqual(['N', 'S', 'W'])
      expect(errors).toEqual([])
    } finally {
      await s.close()
      await researcher.close()
      api.closeAllConnections()
      api.close()
    }
  })
}
