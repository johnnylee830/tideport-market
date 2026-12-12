import { symbols, type Sym, type Quote, type Prices } from '../contracts'
import { tradingDates } from './calendar'

// Fictional scenario guide levels, in teaching dollars per normalized share.
// These are design parameters. They do not contain downloaded market quotes.
type Levels = [string, number, number, number, number, number, number, number]
const regimes: Levels[] = [
  //             AAPL NVDA TSM  KO JPM PFE SPY
  ['2019-10-01', 55, 5, 45, 51, 115, 35, 290],
  ['2019-12-31', 73, 6, 57, 54, 138, 37, 320],
  ['2020-02-14', 82, 7, 59, 60, 140, 36, 336],
  ['2020-02-28', 68, 7, 54, 52, 120, 31, 295],
  ['2020-03-13', 64, 6, 49, 48, 104, 30, 269],
  ['2020-03-23', 56, 5, 42, 38, 80, 27, 224],
  ['2020-06-30', 88, 9, 58, 45, 98, 32, 309],
  ['2020-09-01', 127, 14, 80, 50, 101, 35, 351],
  ['2020-12-31', 132, 13, 109, 54, 125, 36, 372],
  ['2021-03-31', 122, 14, 119, 52, 151, 36, 398],
  ['2021-07-30', 145, 20, 117, 57, 154, 42, 438],
  ['2021-11-30', 163, 31, 119, 54, 157, 52, 455],
  ['2022-01-03', 180, 30, 128, 59, 161, 59, 475],
  ['2022-03-15', 155, 23, 102, 59, 133, 52, 425],
  ['2022-06-17', 130, 16, 85, 60, 114, 47, 365],
  ['2022-08-15', 171, 19, 90, 64, 122, 49, 428],
  ['2022-10-14', 139, 11, 63, 55, 111, 43, 357],
  ['2022-12-30', 130, 15, 74, 63, 135, 51, 382],
  ['2023-05-24', 173, 30, 90, 61, 134, 38, 411],
  ['2023-07-31', 196, 47, 100, 62, 157, 36, 458],
  ['2023-10-27', 167, 41, 84, 55, 136, 30, 410],
  ['2023-12-29', 192, 50, 105, 59, 171, 29, 475],
  ['2024-03-28', 172, 90, 137, 61, 199, 28, 521],
  ['2024-06-28', 210, 124, 173, 63, 202, 28, 544],
  ['2024-12-31', 248, 135, 196, 62, 240, 26, 585],
  ['2025-04-08', 174, 95, 143, 68, 210, 22, 496],
  ['2025-06-30', 205, 158, 225, 70, 290, 24, 615],
  ['2025-12-31', 269, 187, 300, 69, 318, 25, 680],
  ['2026-03-31', 251, 175, 340, 75, 292, 27, 647],
  ['2026-07-31', 270, 212, 392, 74, 321, 27, 725],
  ['2026-10-30', 280, 225, 428, 76, 334, 26, 752],
  ['2026-12-11', 286, 215, 407, 78, 341, 28, 746],
]

// Synthetic gaps are overnight portfolio risks. They affect holders before
// the new orders fill, and are not labels or promises about actual returns.
const gaps: Record<string, Partial<Prices>> = {
  '2020-02-18': { AAPL: -0.034, TSM: -0.016 },
  '2020-03-09': { SPY: -0.068, JPM: -0.036 },
  '2020-03-12': { SPY: -0.063 },
  '2020-03-16': { SPY: -0.086, JPM: -0.022 },
  '2020-03-17': { SPY: 0.043 },
  '2020-03-18': { SPY: -0.042, PFE: 0.036 },
  '2020-03-24': { SPY: 0.054 },
  '2020-11-09': { PFE: 0.081, JPM: 0.048, NVDA: -0.04 },
  '2022-06-16': { SPY: -0.022 },
  '2023-05-25': { NVDA: 0.205, TSM: 0.062 },
  '2025-04-03': { SPY: -0.04, AAPL: -0.035 },
  '2025-04-09': { SPY: 0.019 },
}

// Seed zero is the locked classroom scenario. A different seed changes
// idiosyncratic returns, common shocks and the strength of scenario gaps.
function generator(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}
const exposure: Prices = { AAPL: 1.06, NVDA: 1.29, TSM: 1.1, KO: 0.57, JPM: 1.08, PFE: 0.61, SPY: 1 }
const residual: Prices = { AAPL: 0.012, NVDA: 0.023, TSM: 0.016, KO: 0.008, JPM: 0.012, PFE: 0.013, SPY: 0 }
const money = (n: number) => Math.max(0.01, Math.round(n * 100) / 100)
export function simulate(seed: number): Quote[] {
  const rand = generator(seed)
  const shock = () => rand() + rand() + rand() + rand() + rand() + rand() - 3
  const checkpoints = regimes.map((row) => tradingDates.indexOf(row[0]))
  if (checkpoints.some((i, n) => i < 0 || (n > 0 && i <= checkpoints[n - 1])))
    throw new Error('情境日期錯誤')
  let segment = 0
  const last = {} as Prices
  return tradingDates.map((date, index) => {
    if (index > checkpoints[segment + 1]) segment++
    const start = checkpoints[segment],
      end = checkpoints[segment + 1]
    const stress =
      date > '2020-02-20' && date < '2020-04-15'
        ? 2.2
        : date.startsWith('2022-') || date.startsWith('2025-04')
          ? 1.38
          : 1
    const open = {} as Prices,
      close = {} as Prices
    const gap = gaps[date] ?? {}
    const weight = seed === 0 ? 1 : rand() * 1.85 - 0.65
    const marketOpen = shock() * 0.007 * stress + (gap.SPY ?? 0) * weight
    const marketDay = shock() * 0.01 * stress
    const chipsOpen = shock() * 0.008 * stress,
      chipsDay = shock() * 0.009 * stress
    symbols.forEach((sym: Sym, offset) => {
      const a = Number(regimes[segment][offset + 1]),
        b = Number(regimes[segment + 1][offset + 1])
      const trend = Math.log(b / a) / (end - start)
      const path = a * Math.exp(trend * (index - start))
      const base = last[sym] ?? path
      const chip = sym === 'NVDA' || sym === 'TSM' ? 1 : sym === 'AAPL' ? 0.35 : 0
      const companyGap = sym === 'SPY' ? 0 : (gap[sym] ?? 0) * weight
      const vol = residual[sym] * Math.sqrt(stress)
      const overnight = marketOpen * exposure[sym] + chipsOpen * chip + vol * 0.55 * shock() + companyGap
      const session = marketDay * exposure[sym] + chipsDay * chip + vol * 0.88 * shock()
      const pull = (seed === 0 ? 0.092 : 0.026) * Math.log(path / base)
      open[sym] = money(base * (1 + overnight))
      last[sym] = open[sym] * Math.exp(trend + pull + session)
      close[sym] = money(last[sym])
    })
    return { date, open, close }
  })
}
