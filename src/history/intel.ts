import { symbols, type Day, type LessonId, type Sym } from '../contracts'
import { stocks } from '../market'
import { references } from './editorial'

export type Channel = 'news' | 'calendar' | 'phone'
export type IntelItem = {
  id: string
  channel: Channel
  tag: '企業公告' | '行情整理' | '教學推估' | '虛構傳聞' | '官方預告' | '媒體預告' | '風險提醒'
  title: string
  body: string
  lesson: LessonId
  source: string
  published: string
  evidence: string
  url?: string
  due?: string
}

// Only the trading calendar, the headline and past observations are available here.
type Tonight = Pick<Day, 'date' | 'nextDate' | 'history' | 'news'>
type Cite = [published: string, source: string, url: string]
const render = (text: string, study: boolean) =>
  text.replace(/\{([A-Z]+)\}/g, (_, key: Sym) => (study ? stocks[key].alias : stocks[key].name))
function cite([published, source, url]: Cite, study: boolean) {
  return { published, source: render(source, study), ...(study ? {} : { url }) }
}

type Plan = {
  due: string
  ref: Cite
  title: string
  body: string
  lesson: LessonId
  media?: boolean
}
// Schedules are separate documents from the results. A plan is never backfilled
// from the publication date of the eventual decision or earnings release.
const meetings: [string, number, string][] = [
  ['2018-05-25', 2019, '1030 1211'],
  ['2019-05-17', 2020, '0129 0318 0429 0610 0729 0916 1105 1216'],
  ['2020-07-02', 2021, '0127 0317 0428 0616 0728 0922 1103 1215'],
  ['2021-06-04', 2022, '0126 0316 0504 0615 0727 0921 1102 1214'],
  ['2022-06-24', 2023, '0201 0322 0503 0614 0726 0920 1101 1213'],
  ['2023-06-23', 2024, '0131 0320 0501 0612 0731 0918 1107 1218'],
  ['2024-08-09', 2025, '0129 0319 0507 0618 0730 0917 1029 1210'],
  ['2024-08-09', 2026, '0128 0318 0429 0617 0729 0916 1028 1209'],
]
const bank = 'https://www.jpmorganchase.com/ir/news/'
const coke = 'https://investors.coca-colacompany.com/news-events/press-releases/detail/'
const chip =
  'https://nvidianews.nvidia.com/news/nvidia-sets-conference-call-for-first-quarter-financial-results-'
const bankDates: [string, string, string[]][] = [
  ['2018-05-31', '2018/earnings-schedule-053118', ['2019-10-15', '2020-01-14']],
  ['2019-05-29', '2019/earnings-schedule-052919', ['2020-04-14', '2020-07-14', '2020-10-13', '2021-01-15']],
  ['2020-05-12', '2020/earnings-schedule-051220', ['2021-04-14', '2021-07-13', '2021-10-13', '2022-01-14']],
  [
    '2021-05-05',
    '2021/jpmorgan-chase-announces-conference-calls-to-review-first-quarter-second-quarter-third-quarter-and-fourth-quarter-2022-earnings',
    ['2022-04-13', '2022-07-14', '2022-10-14', '2023-01-13'],
  ],
  [
    '2022-05-05',
    '2022/jpmorgan-chase-announces-conference-calls-to-review-first-quarter-second-quarter-third-quarter-and-fourth-quarter-2023-earnings',
    ['2023-04-14', '2023-07-14', '2023-10-13', '2024-01-12'],
  ],
  [
    '2023-05-03',
    '2023/jpmorgan-chase-announces-conference-calls-to-review-first-quarter-second-quarter-third-quarter-and-fourth-quarter-2024-earnings',
    ['2024-04-12', '2024-07-12', '2024-10-11', '2025-01-15'],
  ],
  [
    '2024-05-09',
    '2024/jpmc-announces-conference-calls-to-review-first-quarter-second-quarter-third-quarter-and-fourth-quarter-2025-earnings',
    ['2025-04-11', '2025-07-15', '2025-10-14', '2026-01-13'],
  ],
  [
    '2025-05-21',
    '2025/jpmc-announces-conference-calls-to-review-first-quarter-second-quarter-third-quarter-and-fourth-quarter-2026-earnings',
    ['2026-04-14', '2026-07-14', '2026-10-13'],
  ],
]
const plans: Plan[] = [
  ...meetings.flatMap(([published, year, days]) =>
    days.split(' ').map((stamp): Plan => ({
      due: year + '-' + stamp.slice(0, 2) + '-' + stamp.slice(2),
      ref: [
        published,
        '聯準會暫定會期',
        'https://www.federalreserve.gov/newsevents/pressreleases/monetary' +
          published.replaceAll('-', '') +
          'a.htm',
      ],
      title: '聯準會利率會議預定結束',
      body: '這天是排定的會議最後一天。觀察利率目標區間是否改變，也留意聲明如何描述物價與就業。決策方向和幅度仍待公布。',
      lesson: 'rates',
    })),
  ),
  ...bankDates.flatMap(([published, path, dates]) =>
    dates.map((due): Plan => ({
      due,
      ref: [published, '{JPM} 財報行程', bank + path],
      title: '{JPM} 預定公布季報',
      body: '公司排定美東早上八點半說明業績。留意利息收入、付給存戶的成本和信用損失。即使放款增加，獲利也可能走向另一邊。',
      lesson: 'profit',
    })),
  ),
  {
    ref: [
      '2020-01-14',
      '{KO} 財報行程',
      coke +
        '979/the-coca-cola-company-announces-timing-of-fourth-quarter-and-full-year-2019-earnings-release',
    ],
    due: '2020-01-30',
    title: '{KO} 預定公布全年財報',
    body: '公司排定開盤前發布第四季及全年業績。留意新聞引述的是哪個期間，單季的變化能否代表全年？',
    lesson: 'report',
  },
  {
    ref: [
      '2020-01-14',
      '{KO} 投資人活動預告',
      coke +
        '979/the-coca-cola-company-announces-timing-of-fourth-quarter-and-full-year-2019-earnings-release',
    ],
    due: '2020-02-21',
    title: '{KO} 預計出席消費產業會議',
    body: '公司排定由執行長與財務長向分析師簡報。通路需求和成本值得追蹤，是否會調整展望仍未知。',
    lesson: 'sector',
  },
  {
    ref: references.split,
    due: '2020-08-31',
    title: '{AAPL} 預定一拆四',
    body: '一股改成四股，單靠拆股不會增加持有比例。遊戲已統一報價基準，帳戶不會再次增加三股。下一次開盤仍可能有市場波動。',
    lesson: 'split',
  },
  {
    ref: references.gpu,
    due: '2021-07-20',
    title: '{NVDA} 一拆四計畫',
    body: '五月提案將這天列為新單位交易日。原案以股東通過相關修訂為條件，這份預告只引用提案。遊戲股份已按一致單位記帳。',
    lesson: 'split',
  },
  {
    ref: [
      '2021-06-23',
      '{KO} 財報行程',
      coke + '1029/the-coca-cola-company-announces-timing-of-second-quarter-2021-earnings-release',
    ],
    due: '2021-07-21',
    title: '{KO} 預定公布第二季財報',
    body: '公司預計開盤前公布業績。餐廳和零售通路恢復速度可能不同，觀察銷量與淨營收各自的變化。',
    lesson: 'growth',
  },
  ...['2022-04-12', '2022-07-13'].map((due, i): Plan => ({
    ref: i ? references.mayCpi : references.febCpi,
    due,
    title: '美國預定公布消費者物價指數',
    body: '勞工統計局在上份物價報告列出下一次發布日。留意這次與上個月、一年前相比的差距，公布前數字仍未知。',
    lesson: 'inflation',
  })),
  ...['2023-05-24', '2024-05-22'].map((due, i): Plan => ({
    ref: i
      ? ['2024-05-01', '{NVDA} 法說會預告', chip + '6901833']
      : ['2023-05-03', '{NVDA} 法說會預告', chip + '6891941'],
    due,
    title: '{NVDA} 預定召開財報說明會',
    body: '公司預計美東下午五點說明截至四月的季度業績。留意各部門收入，以及管理層如何描述未來需求。',
    lesson: 'report',
  })),
  {
    ref: references.gpu24,
    due: '2024-06-10',
    title: '{NVDA} 預定一拆十',
    body: '五月公告預定這天使用新的每股單位。一股拆成十股的同時，每股代表的公司比例也相應縮小。遊戲已換算，無須再乘十。',
    lesson: 'split',
  },
  {
    ref: ['2025-04-13', '中央社會前報導', 'https://www.cna.com.tw/news/afe/202504130129.aspx'],
    due: '2025-04-17',
    title: '{TSM} 預計舉行法說會',
    media: true,
    body: '媒體報導法說會採線上形式，關稅與海外布局受到關注。哪些成本會改變、影響多大，仍待公司說明。',
    lesson: 'report',
  },
]
plans.sort((a, b) => a.due.localeCompare(b.due))

function upcoming(day: Tonight) {
  const window = plans.filter(
    (p) =>
      p.ref[0] <= day.date &&
      p.due > day.date &&
      p.due <= day.nextDate &&
      // The March meeting was brought forward on March 15. No hint of that move before it happened.
      !(p.due === '2020-03-18' && day.date >= '2020-03-15'),
  )
  // For long jumps keep the earliest event plus any appointment at the destination.
  const arrival = window.at(-1)
  return window.length > 2 && arrival?.due === day.nextDate ? [window[0], arrival] : window.slice(0, 2)
}

// A desk question, a conditional scenario and an invented post are distinct
// from the cited headlines. These entries do not depend on future market data.
type Brief = [lesson: LessonId, watch: string, scenario: string, rumor: string]
const briefs: Record<string, Brief> = {
  '2019-12-11': [
    'rates',
    '利率不變，存款條件也會不變嗎？',
    '如果銀行想多吸收存款，就可能在政策不變時調整新存款條件。先分清已簽下的約定和櫃檯牌價。',
    '碼頭群說，今晚辦定存的人都能拿到政策利率上限。我沒看到申請條款。',
  ],
  '2019-12-12': [
    'credibility',
    '銀行借款需求會跟著家庭消費走嗎？',
    '家庭支出若增加，商家也許擴店借錢，也可能拿手上的現金進貨。借款規模要再看銀行資料。',
    '兩家電台都說最近企業不借錢了。仔細聽，後面那段錄音連咳嗽聲都一樣。',
  ],
  '2019-12-13': [
    'diversify',
    '追蹤消費電子供應鏈的共同需求',
    '假如手機銷量轉弱，零件需求也可能受影響。晶片和代工廠還有其他客戶，影響不一定一樣大。',
    '朋友傳一張零件清單給我，說名單上的公司今年都會拿到同樣多的訂單。',
  ],
  '2020-01-28': [
    'report',
    '下一季的手機訂單能維持旺季水準嗎？',
    '若節後促銷減少，銷售季節性可能讓季度營收回落。比較去年同期與管理層展望，會看到不同的基準。',
    '有店員說今年天天都能像聖誕節那樣忙。我只看到一張排隊照片。',
  ],
  '2020-01-29': [
    'rates',
    '留意貸款利率重新訂價的時間',
    '若銀行改變授信標準，即使政策利率持平，不同借款人收到的報價也可能有差距。',
    '好多人在傳貸款利率整年都鎖住了。截圖下面寫著「專案限額」。',
  ],
  '2020-01-30': [
    'growth',
    '飲料收入成長來自銷量還是售價？',
    '一瓶飲料漲價後，即使少賣一些，營收仍有機會上升。包裝、產品組合和匯率也會影響比較。',
    '港口超商剛把飲料架加寬，群組猜所有門市都要擴張。',
  ],
  '2020-02-17': [
    'risk',
    '復市後的價格可能跳空',
    '供應放慢與門市需求轉弱可能同時發生。假如投資人同時調整委託，開盤價和休市前收盤價可能差得很遠。',
    '朋友說明天開盤絕對不會跌，因為停市期間股價沒動。',
  ],
  '2020-02-18': [
    'rumor',
    '手機廠警訊能推算代工訂單嗎？',
    '如果客戶調整拉貨，晶圓廠能否找到替代訂單仍是未知數。留意代工廠自己公布的接單範圍。',
    '聽說晶圓廠門口貨車少了兩台，就有人斷言整季產能都會閒置。',
  ],
  '2020-02-19': [
    'verify',
    '查核轉貼財測的發布日期',
    '若舊預測仍在流傳，先找有沒有更新或撤回的公告，再決定哪些數字還能當比較基準。',
    '社團把一月的預測加上今天日期重貼。有人說這表示公司又恢復原本的預估了。',
  ],
  '2020-03-16': [
    'rates',
    '緊急降息後，信用條件會跟上嗎？',
    '如果企業收入減少，銀行即使資金成本較低，也可能加強審核。政策改變和借款核准之間還有一段距離。',
    '小店群說明天開始人人都能借到零利率貸款，卻沒人拿得出正式方案。',
  ],
  '2020-03-17': [
    'credibility',
    '合作意向還有哪些條件待確認？',
    '即使簽下合作意向，開發費用、合約分工和主管機關的審查都可能改變最終收入。',
    '群裡有人自行填了上市月份，說日期就寫在合作新聞裡。',
  ],
  '2020-03-18': [
    'verify',
    '合作方是否另有獨立公告？',
    '若三個轉貼都附上相同的意向書，能確認的仍只有原文內容。額外銷售估算需要另外的依據。',
    '朋友又收到第四張銷售預測圖。這次連原本標示「假設」的角落都裁掉了。',
  ],
  '2020-08-28': [
    'split',
    '新舊每股報價的單位是否一致？',
    '若持股單位變成四倍，每股對應的公司比例就縮小至四分之一。下一次真實買賣還會受到市場供需影響。',
    '社團把拆股當成四倍配息。我翻遍貼文也沒找到現金發放日期。',
  ],
  '2020-08-31': [
    'split',
    '比較拆股前後的持有比例',
    '假設總股數和持股數都乘四，兩者相除得到的比例不變。若看到圖表大幅跳動，先確認有沒有重複換算。',
    '網友說券商漏發股票，原因竟是他把已調整的庫存又乘了四。',
  ],
  '2020-09-01': [
    'report',
    '追蹤新季度的實際銷售',
    '若更多人談論公司的股票，產品銷量是否同步增加還要等營運數字。股票成交量與手機出貨量的單位不同。',
    '群組把股票交易熱度圖改成手機預購排行，左邊的單位被遮住了。',
  ],
  '2021-07-20': [
    'split',
    '晶片股換單位後，如何比較每股獲利？',
    '若流通股數隨拆股增加，每股盈餘也要換算到相同基準。先找報表採用的股數，再比較成長率。',
    '同學傳來手算的每股盈餘，分母用拆股前的股數，股價卻抓今天的。',
  ],
  '2021-07-21': [
    'growth',
    '飲料通路的復甦能否延續？',
    '如果去年同期受限於餐廳停業，今年的年增率可能顯得特別高。還可以找更早的正常季度交叉比較。',
    '航站外飲料攤排到路口了，社團說全球銷量都會照這速度成長。',
  ],
  '2021-07-22': [
    'profit',
    '營收回升後，成本會怎麼走？',
    '假如通路重新營業的同時運輸費用上升，營收和利潤可能以不同速度改變。毛利與營業費用都值得看。',
    '有張圖把飲料淨營收的年增率直接貼到獲利欄，底下沒附成本。',
  ],
  '2022-03-15': [
    'inflation',
    '家庭支出和物價指數差多少？',
    '若房租固定、通勤很少，個人支出漲幅可能與全國平均不同。把自己的固定支出和會浮動的項目分開列。',
    '宿舍群在傳每一樣商品都要照物價指數同步漲價。',
  ],
  '2022-03-16': [
    'rates',
    '升息後，新舊借款條件如何變化？',
    '如果放款與存款重新訂價的時間不同，銀行利差可能先擴大也可能先縮小。觀察合約到期日。',
    '有人把銀行利率表全部加上同一個數字，連去年的定存合約也一起改了。',
  ],
  '2022-03-17': [
    'deposit',
    '定存到期前臨時用錢怎麼辦？',
    '若帳單早於定存到期日，提前解約可能影響利息。看清楚解約時能領多少，再比對付款日期。',
    '朋友說只要曾經辦過定存，隨時都能領滿整年的利息。',
  ],
  '2022-06-14': [
    'inflation',
    '售價調高後，銷量會跟著變嗎？',
    '原料和運費上漲時，企業若提高售價，顧客可能改買別種商品。價格、出貨量和成本要一起看。',
    '碼頭商店昨天換價牌，有人說只要漲價就能保住每一筆利潤。',
  ],
  '2022-06-15': [
    'rates',
    '新利率可能改變債券的提前售價',
    '假如新債能提供更高利息，舊債提前賣出的價格可能承受壓力。到期領回和中途出售要分開算。',
    '有人把升息三碼寫成多收三成利息，大家都在問計算式在哪裡。',
  ],
  '2022-06-16': [
    'risk',
    '債券到期日和付款日能否對上？',
    '若需要提早賣出，能拿到的款項會受到當時折現率與剩餘期間影響。帳面到期金額不一定能立刻動用。',
    '有人把年底才收到的債券本金算成本月可以自由提領的現金。',
  ],
  '2023-05-24': [
    'report',
    '晶片財測要靠哪些出貨條件實現？',
    '假設客戶延期驗收，訂單可能仍在，但認列收入的時間會往後移。比較本季收入與下季展望時要先分期。',
    '群組把下季預測直接寫進本季收入，說訂單都已經開完發票。',
  ],
  '2023-05-25': [
    'sector',
    '設計公司展望如何傳到代工廠？',
    '若一張訂單還包含記憶體、封裝與軟體，晶圓廠能分到多少生意，取決於工作分工和報價。',
    '有張產業圖把客戶每一美元收入都記進晶圓廠的訂單。',
  ],
  '2023-05-26': [
    'growth',
    '成長率使用哪一季當基期？',
    '若上一季是低點，季增率可能亮眼，與一年前比較卻仍有差距。找出三季各自的營收再算一次。',
    '朋友說季增一定代表年增，我看他傳來的圖只有最近兩季。',
  ],
  '2024-06-07': [
    'split',
    '換單位時留意持股總值',
    '若報價調整至原先的十分之一，股數也同時換算，持有比例維持原狀。市場之後如何重新評價則未定。',
    '有人把一拆十傳成打九折，還說每張股票都能領九張折價券。',
  ],
  '2024-06-10': [
    'growth',
    '從月營收能看出哪些客戶需求？',
    '假設單一客戶拉貨提前，本月營收可能上升，下月認列的時間也會跟著變。月報未逐一列出客戶。',
    '手機有人轉貼一張晶圓廠月報，自己在旁邊補了幾個客戶名字。',
  ],
  '2024-06-11': [
    'diversify',
    '多筆持股是否暴露在同一種需求？',
    '若大型買家調整運算預算，晶片設計、代工和含科技股的基金都可能受影響。多檔資產也可能同向變動。',
    '有人聽說基金裡的科技股和自己手上的科技股，永遠不會一起跌。',
  ],
  '2025-04-15': [
    'profit',
    '銀行承擔的信用成本如何變化？',
    '如果借款人延後還款，銀行可能先提高損失準備。先看淨利是否已經包含相關費用，避免重算。',
    '社團試算表把已經反映在淨利的信用成本又扣了一遍。',
  ],
  '2025-04-16': [
    'report',
    '手續費和市場交易收入哪一項較穩定？',
    '假如市場波動帶來更多交易，企業也可能暫緩籌資。不同業務收入有時朝相反方向變化。',
    '朋友看到交易部門忙翻了，就說投資銀行手續費一定也會翻倍。',
  ],
  '2025-04-17': [
    'fx',
    '跨幣別財報採用哪個換算基準？',
    '若銷售額以美元計算、部分費用以新台幣支付，不同匯率可能改變換算後的獲利。要先核對幣別與期間。',
    '論壇傳來兩筆收入數字，相差好幾十倍。我看兩張截圖連幣別都不同。',
  ],
  '2026-12-08': [
    'report',
    '資料中心客戶若推遲採購會怎樣？',
    '當收入集中在少數用途，一批客戶調整採購時程，就可能改變單季表現。公司展望保留上下區間。',
    '同學說公司財測上限就是已經收到的款項，卻找不到現金流量表。',
  ],
  '2026-12-09': [
    'rates',
    '政策利率調整後，哪些約定會到期？',
    '若原本的借款利率固定，續借時才可能遇到不同條件。先核對合約日期，再估算下一次現金需求。',
    '碼頭小店傳來一份新利率通知，群裡說所有舊貸款今晚都得重簽。',
  ],
  '2026-12-10': [
    'growth',
    '結算前留意最後一筆委託和可用現金',
    '今晚確認的委託按當日畫面價成交。隔夜市場變動仍會影響淨資產，未結清的空單將在期末自動回補。',
    '船班群說最後一晚才買的股票，明天結算時市值一定不變。',
  ],
}

const ongoing: Record<Sym, Brief> = {
  AAPL: [
    'sector',
    '門市人潮能代表整體需求嗎？',
    '即使單一門市很忙，線上訂單與其他地區銷售可能有不同變化。分開追蹤各通路的出貨與退貨。',
    '朋友拍到一間店門口排隊，就說所有機種都銷售一空。',
  ],
  NVDA: [
    'report',
    '晶片出貨時點會影響季報嗎？',
    '若客戶改變交貨時間，就算總訂單不變，營收也可能在不同季度入帳。觀察公司如何說明出貨進度。',
    '碼頭的人說昨天晶片貨箱堆到天花板，卻沒人知道貨是要送去哪。',
  ],
  TSM: [
    'fx',
    '留意代工營收的幣別',
    '如果美元匯率改變，即使接單數量相同，換成新台幣的金額也可能不同。比較兩份數字時先看幣別。',
    '有人聽到廠區要輪班，就猜所有生產線都滿載了。',
  ],
  KO: [
    'growth',
    '飲料價格和銷售量能否一起上升？',
    '即使單瓶變貴，消費者也可能改買其他容量。留意公司以哪個單位統計銷量。',
    '飲料店換了小一號的紙杯，群裡說下季毛利一定會增加。',
  ],
  JPM: [
    'loan',
    '貸款增加，壞帳風險怎麼變？',
    '假如借款人的收入減少，銀行可能要預留更多資金承擔信用損失。放款成長並不能單獨回答獲利多少。',
    '碼頭商店說聽到分行要放寬貸款條件，卻沒看到新公告。',
  ],
  PFE: [
    'risk',
    '藥品研究距離收入還有多遠？',
    '若研發計畫進入新階段，後續仍可能有審查或生產費用。觀察公告到底談到哪個階段。',
    '群組有人把實驗室照片當成新產品發貨證明，照片連拍攝日期都沒有。',
  ],
  SPY: [
    'etf',
    '基金和手上的個股有多少重疊？',
    '如果基金有持有你已買進的公司，兩筆資產可能同時受到消息影響。看成分與比重才能知道曝險。',
    '有人說把三檔個股和一檔基金放在一起，就能平均分成四種互不相干的風險。',
  ],
}
const brief = (day: Tonight) => briefs[day.date] ?? ongoing[day.news.focus]
export function lessonForDay(day: Tonight): LessonId {
  if (briefs[day.date]) return briefs[day.date][0]
  const text = day.news.title + day.news.source
  if (/分割|拆股|一拆/.test(text)) return 'split'
  if (/利率|升息|降息|聯準會|購債/.test(text)) return 'rates'
  if (/物價/.test(text)) return 'inflation'
  if (/淨利|獲利/.test(text)) return 'profit'
  if (/季報|財報|營收/.test(text)) return 'report'
  return brief(day)[0]
}

const drinks19: Cite = [
  '2019-07-23',
  '{KO} 第二季財報',
  'https://investors.coca-colacompany.com/filings-reports/all-sec-filings/content/0000021344-19-000031/a2019q2earningsreleaseex-9.htm',
]
// Source notes are archival. The publication date is shown on each clipping.
const library: [Cite, LessonId, string, string, string][] = [
  [
    drinks19,
    'profit',
    '{KO} 兩行不同的成長率',
    '2019 年第二季淨營收年增 6%，營業利益年增 8%。',
    '營業利益還要扣除相關成本與費用。報表另有排除部分因素的比較數字，計算基準不同。',
  ],
  [
    ['2019-10-17', '{TSM} 第三季財報', 'https://pr.tsmc.com/chinese/news/2012'],
    'profit',
    '{TSM} 每百元收入留下多少？',
    '2019 年第三季毛利率 47.6%，營業利益率 36.8%，稅後純益率為 34.5%。',
    '同一份收入在扣除不同成本、費用和稅負後，留下的金額會不一樣。每個比率都以當季營收為基礎。',
  ],
  [
    [
      '2019-10-30',
      '{AAPL} 第四季財報',
      'https://www.apple.com/newsroom/2019/10/apple-reports-fourth-quarter-results/',
    ],
    'report',
    '{AAPL} 的第四季在九月結束',
    '截至 2019 年 9 月 28 日的會計年度第四季，營收約 640 億美元，較去年同期多 2%。',
    '企業的會計年度可以提早結束。跨公司比較第四季數字，先確認兩份報告所涵蓋的月份。',
  ],
  [
    references.phone,
    'report',
    '{AAPL} 的旺季與淡季',
    '截至 2019 年 12 月的季度營收約 918 億美元，年增 9%。',
    '這是已結算的旺季。當時對下一季提出的預測可能更新，不能直接用這份舊報告估計今天的收入。',
  ],
  [
    references.drinks,
    'growth',
    '{KO} 的年底銷售',
    '2019 年第四季淨營收比去年同期多 16%，全年增幅是 9%。',
    '季度和全年包含不同月份。兩個比率不能相加，也不能直接換成出貨量。',
  ],
  [
    references.alert,
    'sector',
    '{AAPL} 同時提到供需兩端',
    '公司表示部分工廠復工慢，部分門市營業時間也縮短，預期無法達到原先季度營收指引。',
    '公司沒有逐一列出每家供應商的訂單變動。對下游需求的描述也有地區範圍。',
  ],
  [
    references.letter,
    'credibility',
    '{PFE} 公告的合作進度',
    '雙方在 2020 年三月簽署共同推進疫苗開發的意向書。',
    '這份公告沒有提供已實現產品銷售收入。若要更新進度，還得查找之後發表的新文件。',
  ],
  [
    references.split,
    'report',
    '{AAPL} 季報裡的銷售數字',
    '截至 2020 年 6 月 27 日的季度，營收約 597 億美元，較一年前增加 11%。',
    '季報衡量已經過去的營運期間。同份公告裡的股份分割安排不會倒過來改變當季營收。',
  ],
  [
    references.interim,
    'verify',
    '{PFE} 發布期中分析',
    '兩家合作企業公布第三期研究的期中分析進展。',
    '留意這份文件的時間點。它能支持當時的研究進度，後續審查與供貨仍要分別查核。',
  ],
  [
    references.gpu,
    'split',
    '{NVDA} 分割提案有前提',
    '五月原案提到一股拆四股，並列出相關股東決議條件。',
    '這份資料記錄董事會公布的原始方案。支撐持有價值的營運成果要查財報。',
  ],
  [
    references.recovery,
    'growth',
    '{KO} 銷量和營收的差距',
    '2021 年第二季全球標準箱銷量年增 18%，淨營收增加 42%。',
    '標準箱統計和貨幣金額不同。售價、銷售組合與匯率都可能參與其中，不能把差額全算成漲價。',
  ],
  [
    [
      '2022-05-25',
      '{NVDA} 第一季財報',
      'https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-first-quarter-fiscal-2023',
    ],
    'growth',
    '{NVDA} 的兩種成長比較',
    '截至 2022 年 5 月 1 日的季度，營收 82.9 億美元，年增 46%、季增 8%。',
    '公司的會計年度已經進入 2023 年度第一季。比較兩份季報前，可先對照截止日期。',
  ],
  [
    references.gpu23,
    'report',
    '{NVDA} 財報裡的兩個方向',
    '當季營收約 71.9 億美元，比前一季多 19%，比一年前少 13%。',
    '以不同期間作比較會得到不同方向。報表另列的下一季展望屬於當時預估。',
  ],
  [
    references.gpu24,
    'sector',
    '{NVDA} 的營收集中在哪裡？',
    '截至 2024 年四月底的季度，資料中心營收約 226 億美元，總營收約 260 億美元。',
    '這裡的部門比重約 87%。這個比率無法告訴你單一客戶下季會採購多少。',
  ],
  [
    references.wafer24,
    'growth',
    '{TSM} 單月營收的兩個基準',
    '2024 年五月新台幣合併營收較四月少 2.7%，比去年同期多 30.1%。',
    '月增和年增採用不同的分母。客戶訂單、交貨節奏仍要從其他資訊交叉判斷。',
  ],
  [
    references.bank,
    'profit',
    '{JPM} 提列的信用成本',
    '2025 年第一季淨利約 146 億美元，同一季信用成本約 33 億美元。',
    '兩個金額來自同一份報告。信用成本已反映於淨利，另扣一次會低估當季成果。',
  ],
  [
    references.wafer25,
    'fx',
    '{TSM} 美元營收與匯率',
    '2025 年第一季營收折合約 255.3 億美元，以美元計算年增 35.3%。',
    '公司也公布新台幣報表，兩種幣別的成長率可能不同。比較前先確認報表幣別。',
  ],
  [
    references.winter26,
    'profit',
    '{TSM} 營收和稅後淨利',
    '2025 年第四季以新台幣計的合併營收季增 5.7%，稅後淨利季增 11.8%。',
    '出售產品的收入還需經過成本、費用、稅負等項目才得到淨利。兩個成長率都和前一季比較。',
  ],
  [
    references.summer26,
    'sector',
    '{TSM} 的製程組合',
    '2026 年第二季三奈米製程占晶圓銷售金額 30%，五奈米占 33%。',
    '這裡以銷售金額計算比重。不同產品單價不同，無法直接推回每一種製程的出貨片數。',
  ],
  [
    references.gpu26,
    'report',
    '{NVDA} 資料中心的比重',
    '截至 2026 年十月的季度，資料中心營收約 1,076 億美元，總營收約 1,158 億美元。',
    '用這兩欄估算，該部門約占 93%。下一季度的收入分布仍要另查。',
  ],
]

function clipping(day: Tonight, study: boolean): IntelItem {
  const released = library.filter(([ref]) => ref[0] <= day.date)
  // Rotate the latest clippings, avoiding a duplicate of tonight's main document when possible.
  const other = released.filter(([ref]) => !day.news.source.endsWith(ref[0]))
  const choices = (other.length ? other : released).slice(-3)
  const index = Math.floor(Date.parse(day.date) / 86400000) % choices.length
  const [ref, lesson, title, body, evidence] = choices[index]
  return {
    id: 'filing-' + ref[0],
    channel: 'news',
    tag: '企業公告',
    ...cite(ref, study),
    lesson,
    title: render(title, study),
    body,
    evidence,
  }
}

function closeReport(day: Tonight, study: boolean): IntelItem {
  const last = day.history.at(-1)!
  const start = day.history.at(-2)
  const moves = symbols
    .filter((s) => s !== 'SPY')
    .map((sym) => ({
      sym,
      change: (last.close[sym] / (start?.close[sym] ?? last.open[sym]) - 1) * 100,
    }))
    .sort((a, b) => b.change - a.change)
  const best = moves[0],
    worst = moves.at(-1)!
  const label = (s: Sym) => (study ? stocks[s].alias : stocks[s].name)
  const pct = (v: number) => (v > 0 ? '+' : '') + v.toFixed(2) + '%'
  const span = start ? start.date + ' 收盤至 ' + last.date + ' 收盤' : last.date + ' 開盤至收盤'
  const n = moves.filter((row) => row.change > 0).length
  return {
    id: 'breadth-' + last.date,
    channel: 'news',
    tag: '行情整理',
    lesson: 'diversify',
    title: '六檔個股中有 ' + n + ' 檔上漲',
    body:
      span +
      '，漲跌幅最高是' +
      label(best.sym) +
      '（' +
      pct(best.change) +
      '），最低是' +
      label(worst.sym) +
      '（' +
      pct(worst.change) +
      '）。',
    source: '潮港行情室 · 遊戲報價',
    published: last.date,
    evidence:
      '計算每檔期末價相對起始價的百分比變化，另列的大盤基金不計入六檔。報價預設採教學模擬，匯入時採自備資料。這張表無從判定消息與漲跌的因果關係。',
  }
}

export function forewarning(day: Tonight, study: boolean): string {
  const plan = upcoming(day)[0]
  if (day.date === '2020-02-17') return '2020-02-18　復市後的價格可能跳空'
  return plan ? plan.due + '　' + render(plan.title, study) : brief(day)[1]
}

function agenda(day: Tonight, study: boolean): IntelItem[] {
  const events = upcoming(day).map((p): IntelItem => ({
    id: 'agenda-' + p.due,
    channel: 'calendar',
    tag: p.media ? '媒體預告' : '官方預告',
    due: p.due,
    ...cite(p.ref, study),
    title: render(p.title, study),
    body: p.body,
    lesson: p.lesson,
    evidence: p.media
      ? '這是會前報導，日期仍可能更動。報導提到的關注議題沒有預先證實公司的立場。'
      : '來源在今天或之前已發布，列出當時的預定安排。日期仍可能調整，公告不保證結果或後續價格。',
  }))
  if (events.length === 2 || (events.length === 1 && !briefs[day.date])) return events
  const [lesson, watch, scenario] = brief(day)
  const reopening = day.date === '2020-02-17'
  const due = reopening ? '2020-02-18' : day.nextDate
  const reminder: IntelItem = {
    id: 'watch-' + day.date,
    channel: 'calendar',
    tag: '風險提醒',
    due,
    lesson,
    title: watch,
    body: (reopening ? '復市後留意價格變動。' : '留到 ' + due + ' 再檢查。') + scenario,
    source: '潮港編輯室 · 追蹤清單',
    published: day.date,
    evidence: reopening
      ? '2 月 17 日休市。遊戲以 2 月 14 日收盤報價模擬當日成交。若復市後報價出現落差，持有部位的價值就會改變。'
      : '這是遊戲的下次檢查日，並未指定任何公司在這天發布消息。行事曆只收錄部分已公告行程。',
  }
  return reopening ? [reminder, ...events] : [...events, reminder]
}

export function intelligence(day: Tonight, study: boolean): IntelItem[] {
  const [, watch, , rumor] = brief(day)
  const end = day.history.at(-1)!
  const focus = day.news.focus
  const who = study ? stocks[focus].alias : stocks[focus].name
  const n = Math.min(day.history.length, 5)
  const recent = day.history.slice(-n)
  const base = end.close[focus]
  // An explicitly hypothetical stress test with a fixed shock, never a price forecast.
  const shock = [3, 5, 8, 10][Math.floor(Date.parse(day.date) / 86400000) % 4]
  const amount = 1000
  const low = Math.min(...recent.map((row) => row.close[focus]))
  const high = Math.max(...recent.map((row) => row.close[focus]))
  return [
    clipping(day, study),
    closeReport(day, study),
    {
      id: 'chat-' + day.date,
      channel: 'phone',
      tag: '虛構傳聞',
      title: '碼頭群組轉傳 · ' + rumor.slice(0, 14) + '…',
      body: '「' + rumor + '」',
      source: '潮港群聊 · 虛構訊息',
      published: day.date,
      lesson: 'rumor',
      evidence: '這段對話沒有可查核的原始文件，只供練習辨識傳聞。帶著這個問題找證據看看。' + watch,
    },
    {
      id: 'stress-' + day.date,
      channel: 'phone',
      tag: '教學推估',
      title: who + '如果波動 ' + shock + '%？',
      body:
        '假設持有價值 ' +
        amount.toLocaleString('en-US') +
        ' 美元的' +
        who +
        '，若下跌 ' +
        shock +
        '%，市值會減少 ' +
        (amount * shock) / 100 +
        ' 美元。同樣幅度上漲則增加相同金額。若剛好碰上付款日，這筆金額會影響哪些安排？',
      source: '手機試算提醒 · 假設情境',
      published: day.date,
      lesson: 'risk',
      evidence:
        '用假設部位乘以指定幅度，未計交易費用。這個幅度只用來試算。遊戲最近 ' +
        n +
        ' 筆收盤價介於 ' +
        low.toFixed(2) +
        ' 至 ' +
        high.toFixed(2) +
        ' 美元，當前收盤價為 ' +
        base.toFixed(2) +
        ' 美元，沒有推算後續價格。',
    },
    ...agenda(day, study),
  ]
}
