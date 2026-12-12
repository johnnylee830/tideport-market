// Date strings are exchange-local session labels. UTC arithmetic deliberately
// avoids both the browser timezone and US daylight-saving transitions.
const closures = new Set(
  [
    '2019 1128 1225',
    '2020 0101 0120 0217 0410 0525 0703 0907 1126 1225',
    '2021 0101 0118 0215 0402 0531 0705 0906 1125 1224',
    '2022 0117 0221 0415 0530 0620 0704 0905 1124 1226',
    '2023 0102 0116 0220 0407 0529 0619 0704 0904 1123 1225',
    '2024 0101 0115 0219 0329 0527 0619 0704 0902 1128 1225',
    '2025 0101 0109 0120 0217 0418 0526 0619 0704 0901 1127 1225',
    '2026 0101 0119 0216 0403 0525 0619 0703 0907 1126 1225',
  ].flatMap((line) => {
    const [year, ...days] = line.split(' ')
    return days.map((d) => year + '-' + d.slice(0, 2) + '-' + d.slice(2))
  }),
)

const sessions: string[] = []
for (let t = Date.UTC(2019, 9, 1); t <= Date.UTC(2026, 11, 11); t += 86400000) {
  const d = new Date(t),
    iso = d.toISOString().slice(0, 10)
  if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !closures.has(iso)) sessions.push(iso)
}
export const tradingDates: readonly string[] = Object.freeze(sessions)

// The Presidents' Day reading is an extension of the preceding close. It is
// never a new quote, a second order, or an additional earning period.
export const decisionLabel = (date: string) => (date === '2020-02-14' ? '2020-02-17' : date)
