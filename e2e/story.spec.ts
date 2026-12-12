import { expect, test, type Page } from '@playwright/test'

const target = process.env.TIDEPORT_URL
if (target) test.use({ baseURL: target.endsWith('/') ? target : target + '/' })

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })

async function start(page: Page, mode: '歷史戰役' | '自由遊玩') {
  await page.goto('./')
  await button(page, new RegExp('^' + mode)).click()
  await expect(page.getByRole('heading', { name: /從誰的人生出發/ })).toBeVisible()
  await button(page, mode === '歷史戰役' ? /大學生/ : /家庭支柱/).click()
  await button(page, '開始' + mode).click()
  await button(page, '坐到書桌前').click()
}

async function sleep(page: Page, day: number) {
  const dialog = page.getByRole('dialog')
  await button(page, /^睡覺/).click()
  if (day === 1) {
    await expect(dialog).toContainText('買進 $1,000.00')
    await dialog.getByLabel('睡前理由').fill('保留春季學費，只用一小部分現金。')
  }
  if (day === 3) await button(page, '我決定主動觀望').click()
  await button(page, '確認並睡覺').click()
  if (day === 36) return
  if (day === 1) await expect(dialog).toContainText(/買入.*股.*1,000/)
  if (day === 2) await expect(dialog).toContainText(/賣出.*股.*實現損益/)
  await button(page, '開始今天').click()
}

test('六章戰役保留學生的成交、存檔、獨立任務與回放', async ({ page }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await start(page, '歷史戰役')
  await button(page, '閱讀快訊').click()
  await page.getByRole('dialog').getByRole('button', { name: '查閱來源' }).click()
  await button(page, '回到桌面').click()
  await expect(button(page, '再看來源')).toBeVisible()

  await button(page, '市場').click()
  await page.locator('.stocklist').getByRole('button', { name: /蘋果/ }).click()
  await page.getByLabel('買進金額').fill('10001')
  await expect(button(page, '加入委託')).toBeDisabled()
  await page.getByLabel('買進金額').fill('1500')
  await button(page, '加入委託').click()
  await page.getByLabel('買進金額').fill('1000')
  await button(page, '更新委託').click()
  await expect(button(page, '已存入委託')).toBeDisabled()

  await button(page, '銀行').click()
  await button(page, '預演未來收支').click()
  await button(page, '計算跌幅影響').click()
  await expect(page.getByText('預估市場損失')).toBeVisible()
  await button(page, '存入定存').click()
  await expect(button(page, '解約')).toBeVisible()
  await sleep(page, 1)

  await button(page, '存檔與選單').click()
  await button(page, '儲存並回主畫面').click()
  await page.reload()
  await button(page, /^繼續遊戲/).click()
  await button(page, /歷史戰役.*大學生.*第 2 日/).click()
  await expect(page.locator('.chap')).toContainText('02 / 36')
  await button(page, '銀行').click()
  await expect(button(page, '解約')).toBeVisible()
  await button(page, '市場').click()
  await page.locator('.stocklist').getByRole('button', { name: /蘋果/ }).click()
  await button(page, '賣出').click()
  await button(page, '全部').click()
  await button(page, '加入委託').click()
  await sleep(page, 2)

  for (let day = 3; day <= 36; day++) {
    await expect(page.locator('.chap')).toContainText(String(day).padStart(2, '0') + ' / 36')
    await sleep(page, day)
  }

  await expect(page.getByText(/獨立任務.*海風食品/)).toBeVisible()
  await button(page, /保留全部現金/).click()
  await expect(button(page, '下一題')).toBeDisabled()
  await page.getByRole('textbox').fill('先留三千元繳費，兩則報導來自同一張截圖。')
  await button(page, '下一題').click()
  await expect(page.getByText(/你昨天選擇/)).toContainText('保留全部現金')
  await button(page, /投入 \$500/).click()
  await page.getByRole('textbox').fill('續約降低不確定性，採購量仍縮減，先投入少量。')
  await button(page, '確認提交').click()
  const reflection = '查閱來源讓我重新思考投入的金額。'
  await page.getByRole('textbox').fill(reflection)
  await button(page, '完成航程').click()
  await expect(page.getByRole('heading', { name: '收盤之後' })).toBeVisible()
  await expect(page.getByText(reflection)).toBeVisible()
  await expect(page.getByText(/累計到期支出/)).toContainText('$6,500.00')
  await expect(page.getByText(/準時付清/)).toContainText('4 / 4')
  const replay = page.getByLabel('回顧日期')
  await expect(replay.locator('option')).toHaveCount(36)
  await replay.selectOption('0')
  await expect(page.getByText(/保留春季學費/)).toBeVisible()
  await button(page, '揭曉之後的變化').click()
  await expect(page.getByText(/單筆損益為/)).toBeVisible()
  await replay.selectOption('2')
  await expect(page.getByText(/主動觀望/)).toBeVisible()
  await expect(button(page, '揭曉之後的變化')).toBeVisible()
  expect(errors).toEqual([])
})

test('自由日曆可切換速度，快轉跨週末，遇到歷史公告會暫停', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await start(page, '自由遊玩')
  await expect(page.locator('.dateblock')).toContainText('2019.10.01')
  await button(page, '1 分鐘').click()
  await expect(page.getByText(/本日剩.*秒/)).toBeVisible()
  await button(page, '時間設定與快轉').click()
  const date = page.getByLabel('睡到指定日期')
  await date.fill('2019-10-01')
  await expect(button(page, '開始快轉')).toBeDisabled()
  await date.fill('2019-10-05')
  await button(page, '開始快轉').click()
  await expect(page.getByRole('dialog')).toContainText('2019-10-07')
  await button(page, '開始今天').click()
  await expect(page.locator('.dateblock')).toContainText('2019.10.07')
  await button(page, '時間設定與快轉').click()
  await date.fill('2020-03-31')
  await button(page, '開始快轉').click()
  await expect(page.getByRole('dialog')).toContainText('新的市場事件已到達')
  await button(page, '開始今天').click()
  await expect(page.locator('.dateblock')).not.toContainText('2020.03.31')
  expect(errors).toEqual([])
})

test('自由模式從自選日期開始，快轉遇到到期支出會中途暫停並扣款', async ({ page }) => {
  await page.goto('./')
  await button(page, /^自由遊玩/).click()
  await button(page, /家庭支柱/).click()
  await page.getByLabel(/開始日期/).fill('2020-03-11')
  await button(page, '開始自由遊玩').click()
  await button(page, '坐到書桌前').click()
  await button(page, '時間設定與快轉').click()
  await page.getByLabel('睡到指定日期').fill('2020-03-20')
  await button(page, '開始快轉').click()
  const receipt = page.getByRole('dialog')
  await expect(receipt).toContainText('生活支出已到期')
  await expect(receipt).toContainText('家人照護 已付 $3,400.00')
  await button(page, '開始今天').click()
  await expect(page.locator('.dateblock')).toContainText('2020.03.12')
  await expect(page.locator('.hud-money')).toContainText('$20,600')
})
