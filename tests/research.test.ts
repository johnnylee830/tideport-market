import { expect, it, describe, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Activity, StudyRecord, Code, EventRow } from '../src/contracts'
import { Patterns } from '../src/research/Patterns'
import { StudyMetrics } from '../src/research/StudyMetrics'
import { learning, learningGroups, learningSummary } from '../src/research/learning'
import type { AddressInfo } from 'node:net'
import { createCollector } from '../src/research/server.mjs'
import { lagOne, sequences, sourceRates, sds, type Observation } from '../src/research/lsa'
import {
  csv,
  collectionCounts,
  currentActivityData,
  exportRows,
  selected,
  issues,
  transitions,
} from '../src/research/report'
import {
  VERSION,
  type Config,
  type Data,
  login,
  join,
  saveStudy,
  validStudyProgress,
} from '../src/research/client'

const testActivity: Activity = {
  group: 'A',
  roleId: 'student',
  participant: 'unit-01',
  code: 'test',
  version: VERSION,
}
function testRecord(activity: Activity = testActivity): StudyRecord {
  const date = '2020-01-02',
    at = '2026-01-01T10:00:00Z'
  return {
    activity,
    id: activity.participant,
    started: at,
    updated: at,
    completed: false,
    events: (['N', 'S'] as Code[]).map((code, index) => ({
      code,
      index,
      at,
      date,
      action: 'test',
      phase: 'play',
      day: 0,
      chapter: 0,
      detail: '',
    })),
    decisions: [
      {
        day: 0,
        date,
        action: 'wait',
        cash: 100,
        assets: 100,
        confidence: 2,
        reason: '',
        positions: {} as StudyRecord['decisions'][number]['positions'],
      },
    ],
    pre: [],
    post: [],
    transfer: [],
    reflection: '',
  }
}
function lessonRecord(
  activity: Activity = { ...testActivity, design: 'school' },
  required = false,
): StudyRecord {
  const record = testRecord(activity)
  const topic = { id: 'risk', title: 'risk' }
  const prefix = required ? 'forced:' : ''
  const events: [EventRow['code'], string, object][] = [
    ['N', '讀消息', { channel: 'news' }],
    ['F', '預告', { channel: 'calendar' }],
    ['S', '來源', { channel: 'source' }],
    ['P', '擬單', { value: 10 }],
    ['V', '改單', { value: 12 }],
    ['L', prefix + '開啟小學堂', { ...topic, required }],
    ['I', '操作教材', { ...topic, value: 3 }],
    ['Q', prefix + '回答理解檢核', { ...topic, required, answer: 0, correct: true }],
    ['K', prefix + '完成課程', { ...topic, required }],
    ['system', 'lesson-time', { ...topic, seconds: 4, required }],
    ['V', '改單', { value: 14 }],
    ['T', '交易', {}],
    ['L', '開啟小學堂', { ...topic, required: false }],
    ['system', 'lesson-time', { ...topic, seconds: 8, required: false }],
  ]
  const answer = { id: 'one', question: 'one', answer: 'a', reason: '', confidence: 2 }
  return {
    ...record,
    events: events.map(([code, action, detail], index) => ({
      ...record.events[0],
      code,
      action,
      detail: JSON.stringify(detail),
      index,
    })),
    pre: [{ ...answer, score: 0 }],
    post: [{ ...answer, score: 1 }],
  }
}
function completedPilot(activity: Activity): StudyRecord {
  const record = testRecord(activity)
  const answer = { id: 'a', question: 'test', answer: 'test', reason: 'test', confidence: 3 }
  return {
    ...record,
    completed: true,
    updated: '2026-01-01T10:08:01Z',
    pre: [answer],
    post: [answer],
    transfer: [answer, { ...answer, id: 'b' }],
    decisions: Array.from({ length: 10 }, (_, day) => ({
      ...record.decisions[0],
      day,
      date: new Date(Date.UTC(2020, 0, 2 + day)).toISOString().slice(0, 10),
    })),
  }
}

describe('研究歷程', () => {
  it('中斷切段、事件去重、合併可切換，略過被動事件', () => {
    const rows: Observation[] = ['N', 'N', 'system', 'S', 'M', 'system', 'P', 'V', 'T', 'W'].map(
      (code, i) => ({
        id: String(i),
        sequence: i,
        participant: 'p',
        session: 's',
        day: i < 8 ? '1' : '2',
        phase: 'play',
        code,
        boundary: i === 5,
      }),
    )
    const units = sequences([
      ...rows,
      rows[1],
      { ...rows[9], participant: 'q' },
      { ...rows[0], sequence: 14, id: '14', day: '2' },
    ])
    expect(units.map((s) => s.codes.join(''))).toEqual(['NNSM', 'PV', 'TW', 'N', 'W'])
    expect(sourceRates(units).map((r) => r.rate)).toEqual([0.5, null])
    expect(sequences(rows, true)[0].codes.join('')).toBe('NSM')
    expect(sds(units)).toContain('N N S M;')
  })
  it('Lag +1 依列計算機率、調整後殘差、校正 p 和不可估計格', () => {
    const units = [
      ...Array.from({ length: 4 }, () => ['N', 'S']),
      ...Array.from({ length: 4 }, () => ['S', 'N']),
    ]
    const { total, cells } = lagOne(units)
    expect(total).toBe(8)
    expect(cells[0][1]).toMatchObject({ count: 4, probability: 1, expected: 2 })
    expect(cells[0][1].z).toBeCloseTo(Math.sqrt(8), 6)
    expect(cells[0][1].adjustedP).toBeCloseTo(0.0187, 4)
    expect(cells[2][2].z).toBeNull()
    expect(cells[2][2].probability).toBeNull()
    expect(lagOne([]).cells[0][0].expected).toBeNull()
  })
  it('重現教材的 740 次轉換彙總與九條正向路徑，不攜帶教材個案序列', () => {
    // Equivalent synthetic pairs from aggregate counts. No raw respondent records.
    const rows = [
      [46, 2, 1, 0, 1, 1, 6],
      [1, 54, 9, 9, 4, 1, 42, 1],
      [1, 10, 7, 0, 1, 0, 13],
      [1, 9, 3, 10, 7, 2, 23, 1],
      [0, 2, 0, 24, 23, 0, 2],
      [0, 1, 1, 0, 0, 0, 4],
      [8, 42, 11, 16, 15, 2, 317, 2],
      [0, 0, 0, 0, 0, 0, 4],
    ]
    const codes = Array.from('CBFDEJAGIH')
    const pairs = rows.flatMap((row, i) =>
      row.flatMap((v, j) => Array.from({ length: v }, () => [codes[i], codes[j]])),
    )
    const { cells, total } = lagOne(pairs, codes)
    expect(total).toBe(740)
    expect(cells.flat().filter((c) => (c.z ?? 0) > 1.96)).toHaveLength(9)
    expect(cells[6][6].z).toBeCloseTo(13.05, 2)
    expect(cells[6][0].z).toBeCloseTo(-6.61, 2)
  })
  it('CSV 保留負數和多行，保護文字公式，排除非操作事件', () => {
    expect(csv([[' =2+2', -100, 'a"b\nc']])).toBe('\uFEFF"\' =2+2","-100","a""b\nc"\r\n')
    const sample: Data = { records: [testRecord()], reviews: [], waiting: [] }
    expect(exportRows(sample).participants).toContain('unit-01')
    expect(selected(sample.records, 'A', '0', false)).toHaveLength(1)
  })
  it('新活動從零開始，排除舊局及跨活動內容，沒有轉換時不產生圖、比率或下載', () => {
    const config: Config = { ...testActivity, created: '2026-01-01', closed: false, name: 'test' }
    const earlier = testRecord({ ...testActivity, version: 'tideport-v1', participant: 'old' })
    const other = testRecord({ ...testActivity, code: 'elsewhere', participant: 'elsewhere' })
    const fresh = currentActivityData(config, { records: [earlier, other], waiting: [], reviews: [] })
    expect(collectionCounts(fresh)).toEqual({ people: 0, actions: 0, pairs: 0 })
    const html = (records: StudyRecord[]) =>
      renderToStaticMarkup(createElement(Patterns, { records, code: 'test', studyDays: 36 }))
    const incomplete = testRecord()
    incomplete.events.pop()
    for (const records of [[], [earlier], [incomplete]]) {
      const output = html(records)
      expect(output).toContain('尚無可分析的行為轉換')
      expect(output).not.toMatch(/tp-r-(network|matrix|compare)|下載 SVG|GSEQ SDS|%/)
    }
    expect(collectionCounts({ ...fresh, records: [incomplete] })).toEqual({
      people: 1,
      actions: 1,
      pairs: 0,
    })
    expect(collectionCounts({ ...fresh, records: [testRecord()] })).toEqual({
      people: 1,
      actions: 2,
      pairs: 1,
    })
    expect(html([testRecord()])).toContain('tp-r-network')
  })
  it('短版依活動隔離，完成須有 0–9 日各一次。舊版未註記天數仍歸為 36 日', () => {
    const short = { ...testActivity, studyDays: 10 as const }
    const config: Config = { ...short, created: '2026-01-01', closed: false, name: 'pilot' }
    const pilot = completedPilot(short)
    const partial = testRecord({ ...short, participant: 'partial' })
    const full = testRecord({ ...testActivity, participant: 'full' })
    const malformed = [
      { ...pilot, decisions: pilot.decisions.slice(1) },
      { ...pilot, decisions: [...pilot.decisions, pilot.decisions[0]] },
      { ...pilot, decisions: pilot.decisions.map((d) => ({ ...d, day: 0 })) },
      { ...pilot, events: pilot.events.map((e) => ({ ...e, day: 10 })) },
    ]
    expect(issues(pilot)).toBe('已完成')
    expect(issues(partial)).toBe('未完成')
    for (const invalid of malformed) expect(issues(invalid)).toContain('決策日')
    expect(selected(malformed, 'all', 'all', false)).toEqual([])
    const data: Data = {
      records: [pilot, partial, full, ...malformed],
      waiting: [],
      reviews: [{ id: pilot.id, rater: '1', scores: [1, 2, 2, 1], note: 'x', at: pilot.updated }],
    }
    const current = currentActivityData(config, data)
    expect(current.records).toEqual([pilot, partial])
    expect(currentActivityData({ ...config, studyDays: undefined }, data).records).toEqual([full])
    expect(currentActivityData({ ...config, studyDays: 36 }, data).records).toEqual([full])
    for (const table of Object.values(exportRows(current))) {
      const [labels, first] = table.split('\r\n')
      expect(labels).toContain('"studyDays"')
      if (first) expect(first.split(',')[labels.split(',').indexOf('"studyDays"')]).toBe('"10"')
    }
    expect(exportRows(current).participants).toContain('"481"')
    expect(exportRows({ records: [full], reviews: [], waiting: [] }).participants).toContain('"36"')
    expect(transitions(lagOne([['N', 'S']]).cells, 10).split('\r\n')[1]).toMatch(/"10"$/)
  })
  it('小學堂依次數、主題與組別保留實際開啟、完成、計時、答題及前後改單', () => {
    const r = lessonRecord()
    const row = learning(r)
    const summary = learningSummary([row])
    expect(summary).toMatchObject({
      users: 1,
      visits: 2,
      optional: 2,
      required: 0,
      completed: 1,
      completionRate: 0.5,
      interactions: 1,
      attempts: 1,
      correct: 1,
      accuracy: 1,
      timed: 2,
      seconds: 12,
      before: 1,
      after: 1,
      other: 0,
      pre: 0,
      post: 1,
      paired: 1,
      change: 1,
    })
    expect(summary.topics).toEqual([
      expect.objectContaining({ id: 'risk', visits: 2, completed: 1, seconds: 12, attempts: 1 }),
    ])
    expect(summary.sources.map((s) => [s.channel, s.count, s.share])).toEqual(
      ['news', 'calendar', 'source'].map((c) => [c, 1, 1 / 3]),
    )
    expect(row.orders[2]).toMatchObject({
      stage: 'after',
      topic: 'risk',
      previous: '改單 · {"value":12}',
    })
    const interrupted = learning({ ...r, events: r.events.slice(0, 7), post: [] })
    expect(learningSummary([interrupted])).toMatchObject({
      visits: 1,
      completed: 0,
      accuracy: null,
      seconds: null,
      paired: 0,
      change: null,
    })
    const b = testRecord({ ...r.activity, participant: 'b', group: 'B' })
    expect(learningGroups([row, learning(b)])[1]).toMatchObject({
      group: 'B',
      access: false,
      completionRate: null,
      accuracy: null,
    })
    const data = { records: [r, b], waiting: [], reviews: [] }
    const files = exportRows(data)
    for (const table of [
      files.participants,
      files.lessons,
      files.visits,
      files.revisions,
      files.sources,
      files.groups,
    ]) {
      expect(table).toContain('"school","可選學堂"')
    }
    expect(files.groups).toContain('"school","無學堂"')
    expect(files.revisions).toContain('"after","risk","V","改單')
    const html = renderToStaticMarkup(createElement(StudyMetrics, { data, design: 'school' }))
    expect(html).toContain('完成 1 / 2')
    expect(html).toContain('這一組沒有小學堂')
    const empty = renderToStaticMarkup(
      createElement(StudyMetrics, { data: { ...data, records: [] }, design: 'school' }),
    )
    expect(empty).toContain('等待學習紀錄')
    expect(empty).not.toMatch(/%|<table/)
  })
  it('共同操作切斷教材兩端，不將必修當成自選，也不跨活動與設計彙整', () => {
    const r = lessonRecord()
    const req = lessonRecord({ ...testActivity, design: 'required' }, true)
    const asStrings = (record: StudyRecord, common: boolean) =>
      selected([record], 'all', 'all', false, common).map((s) => s.codes.join(''))
    expect(asStrings(r, false)).toEqual(['NFSPVLIQKVTL'])
    expect(asStrings(req, false)).toEqual(['NFSPV', 'I', 'VTL'])
    for (const record of [r, req]) expect(asStrings(record, true)).toEqual(['NFSPV', 'VT'])
    expect(learningSummary([learning(req)])).toMatchObject({
      required: 1,
      optional: 1,
      completed: 1,
      attempts: 1,
      interactions: 1,
    })
    expect(selected([r, req], 'all', 'all', false)).toEqual([])
    expect(selected([r, lessonRecord({ ...r.activity, code: 'other' })], 'all', 'all', false)).toEqual([])
    const invalid = [
      { ...r, activity: { ...r.activity, group: 'B' as const } },
      { ...r, activity: testActivity },
      { ...req, activity: { ...req.activity, group: 'B' as const } },
      { ...r, events: r.events.map((e) => (e.code === 'Q' ? { ...e, detail: '{}' } : e)) },
    ]
    expect(invalid.map(validStudyProgress)).toEqual([false, false, false, false])
    const archive = { ...r, activity: { ...r.activity, version: 'tideport-v2' } }
    const config: Config = {
      ...r.activity,
      closed: false,
      created: '2026-01-01',
      name: 'pilot',
      group: 'random',
    }
    expect(
      currentActivityData(config, { records: [r, req, archive, ...invalid], waiting: [], reviews: [] })
        .records,
    ).toEqual([r])
  })
  it('舊版主機無法開啟新版活動，兩種長度都在送出加入資料前攔截', async () => {
    const fake = vi.fn(async (url: string) => {
      if (url.endsWith('/login')) return Response.json({ token: 'test' })
      if (url.endsWith('/capabilities'))
        return Response.json({ version: 'tideport-v2', supportedStudyDays: [10, 36] })
      return Response.json({ code: 'ABCDEF1234' })
    })
    vi.stubGlobal('fetch', fake)
    try {
      const url = 'https://test.invalid'
      await expect(login(url, 'test')).rejects.toThrow('本期研究設計')
      for (const code of ['T123456789', 'A123456789'])
        await expect(join(url, code, ['student'])).rejects.toThrow('本期研究設計')
      expect(fake.mock.calls.map(([url]) => url.split('/').at(-1))).toEqual([
        'login',
        'capabilities',
        'capabilities',
      ])
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('本機 10 與 36 日活動分開保存，申請時固定長度並擋下錯誤存檔', async () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      setItem: (k: string, v: string) => values.set(k, v),
      getItem: (k: string) => values.get(k) ?? null,
    })
    try {
      const user = await login('', randomBytes(24).toString('hex'))
      const config: Config = {
        ...testActivity,
        code: 'C123456789',
        created: '2026-01-01',
        closed: false,
        name: 'pilot',
      }
      const full = await user.create(config)
      const short = await user.create({ ...config, studyDays: 10, design: 'required' })
      expect(short).toMatch(/^T[0-9A-F]{9}$/)
      expect((await user.list()).map((a) => a.studyDays).sort()).toEqual([10, 36])
      await user.close(short, true)
      await expect(join('', short, ['student'])).rejects.toThrow('停止加入')
      expect((await join('', full, ['student'])).studyDays).toBe(36)
      await user.close(short, false)
      const activity = await join('', short, ['student'])
      expect(activity.studyDays).toBe(10)
      expect(activity.design).toBe('required')
      expect(await saveStudy(testRecord({ ...activity, design: 'school' }))).toContain('研究設計')
      await expect(user.create({ ...config, version: 'tideport-v2' })).rejects.toThrow('活動版本')
      expect(await saveStudy(testRecord({ ...activity, studyDays: 36 }))).toContain('活動天數')
      expect(await saveStudy({ ...testRecord(activity), completed: true })).toContain('決策日')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

it('實際 HTTP + SQLite 驗證活動分派、憑證隔離、重送、版本、決策保護、評閱及撤回', async () => {
  const password = randomBytes(32).toString('hex')
  const server = createCollector({
    database: ':memory:',
    password,
    origins: ['https://local.example'],
    staticDir: 'public',
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/v1/'
  const post = async (path: string, data: unknown, token = '', origin = 'https://local.example') => {
    const res = await fetch(url + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin, Authorization: 'Bearer ' + token },
      body: JSON.stringify(data),
    })
    return { status: res.status, data: await res.json() }
  }
  try {
    const asset = await fetch(new URL('/anchor.svg', url))
    expect(asset.headers.get('content-type')).toBe('image/svg+xml')
    expect((await asset.text()).length).toBeGreaterThan(8)
    expect((await fetch(new URL('/src/research/server.mjs', url))).status).toBe(404)
    expect((await post('login', { password }, '', 'https://external.example')).status).toBe(403)
    expect((await post('login', { password, version: 'tideport-v2' })).status).toBe(409)
    expect((await post('login', { password: 'something else', version: VERSION })).status).toBe(401)
    const admin = (await post('login', { password, version: VERSION })).data.token
    const op = (op: string, body = {}) => post('research', { ...body, op }, admin)
    const code = (
      await op('create', { activity: { name: '預試', roleId: 'student', group: 'B', version: VERSION } })
    ).data.code
    expect((await post('capabilities', {})).data.supportedStudyDays).toEqual([10, 36])
    expect((await post('capabilities', {})).data.supportedDesigns).toEqual([
      'school',
      'required',
      'guidance',
      'threeArm',
    ])
    const pilotSettings = {
      name: 'pilot',
      roleId: 'worker',
      group: 'A',
      version: VERSION,
      studyDays: 10,
    }
    for (const invalid of [0, 15, 37, '10', null]) {
      expect((await op('create', { activity: { ...pilotSettings, studyDays: invalid } })).status).toBe(400)
    }
    const pilotCode = (await op('create', { activity: pilotSettings, supportedStudyDays: [10, 36] })).data
      .code
    expect(pilotCode).toMatch(/^T[0-9A-F]{9}$/)
    expect((await op('list')).data.activities).toHaveLength(1)
    expect((await op('list', { supportedStudyDays: [10, 36] })).data.activities).toHaveLength(2)
    expect((await op('create', { activity: { ...pilotSettings, design: 'other' } })).status).toBe(400)
    for (const [design, group, required, status] of [
      ['school', 'A', false, 200],
      ['school', 'B', false, 409],
      ['threeArm', 'A', true, 200],
      ['threeArm', 'B', false, 200],
      ['threeArm', 'B', true, 409],
      ['threeArm', 'C', false, 409],
      ['required', 'A', true, 200],
      ['required', 'B', false, 200],
      ['required', 'B', true, 409],
      ['guidance', 'A', false, 409],
    ] as const) {
      const created = (await op('create', { activity: { ...pilotSettings, design, group } })).data
      expect(created.design).toBe(design)
      const user = (
        await post('join', { code: created.code, version: VERSION, supportedStudyDays: [10, 36] })
      ).data
      expect(user.activity).toMatchObject({ design, group, studyDays: 10 })
      const sample = lessonRecord(user.activity, required)
      const mismatch = {
        ...sample,
        activity: { ...sample.activity, design: design === 'school' ? 'required' : 'school' },
      }
      expect((await post('sync', mismatch, user.token)).status).toBe(409)
      expect((await post('sync', sample, user.token)).status).toBe(status)
      const detail = (await op('detail', { code: created.code })).data
      expect(detail.records).toHaveLength(status === 200 ? 1 : 0)
    }
    const joining = { code: pilotCode, version: VERSION }
    expect((await post('join', joining)).status).toBe(409)
    expect((await post('join', { ...joining, supportedStudyDays: [36] })).status).toBe(409)
    expect((await op('detail', { code: pilotCode })).data.waiting).toHaveLength(0)
    const pilotUser = (await post('join', { ...joining, supportedStudyDays: [10, 36] })).data
    expect(pilotUser.activity.studyDays).toBe(10)
    const pilot = completedPilot(pilotUser.activity)
    const syncPilot = (changes: Partial<StudyRecord>) =>
      post('sync', { ...pilot, ...changes }, pilotUser.token)
    expect((await syncPilot({ activity: { ...pilot.activity, studyDays: undefined } })).status).toBe(409)
    expect((await syncPilot({ activity: { ...pilot.activity, studyDays: 36 } })).status).toBe(409)
    expect((await syncPilot({ decisions: pilot.decisions.slice(0, 9) })).status).toBe(409)
    expect((await syncPilot({ decisions: [...pilot.decisions, pilot.decisions[0]] })).status).toBe(409)
    expect((await syncPilot({ decisions: pilot.decisions.map((d) => ({ ...d, day: 0 })) })).status).toBe(
      400,
    )
    expect((await syncPilot({ events: pilot.events.map((e) => ({ ...e, day: 10 })) })).status).toBe(400)
    expect((await op('detail', { code: pilotCode })).data.records).toHaveLength(0)
    expect((await syncPilot({ completed: false, decisions: pilot.decisions.slice(0, 1) })).status).toBe(200)
    expect((await syncPilot({})).data.studyDays).toBe(10)
    expect((await syncPilot({})).status).toBe(200)
    expect((await op('detail', { code: pilotCode })).data.records).toEqual([pilot])
    expect((await post('join', { code, version: 'old' })).status).toBe(409)
    const first = (await post('join', { code, version: VERSION })).data
    const second = (await post('join', { code, version: VERSION })).data
    const id = first.activity.participant
    expect(first.activity.group).toBe('B')
    expect((await post('research', { op: 'detail', code }, first.token)).status).toBe(401)
    const record = testRecord({ ...first.activity, studyDays: undefined })
    expect(
      (await post('sync', { ...record, activity: { ...record.activity, studyDays: 10 } }, first.token))
        .status,
    ).toBe(409)
    expect(
      (
        await post(
          'sync',
          { ...record, activity: { ...record.activity, version: 'tideport-v1' } },
          first.token,
        )
      ).status,
    ).toBe(409)
    expect((await op('detail', { code })).data.records).toHaveLength(0)
    expect((await post('sync', record, second.token)).status).toBe(403)
    expect((await post('sync', record, first.token)).status).toBe(200)
    expect((await post('sync', record, first.token)).status).toBe(200)
    expect((await post('sync', { ...record, decisions: [] }, first.token)).status).toBe(409)
    expect((await post('sync', { ...record, events: record.events.slice(1) }, first.token)).status).toBe(
      409,
    )
    expect((await op('review', { code, id, rater: '1', scores: [1, 2, 1, 2], note: '示範' })).status).toBe(
      200,
    )
    const detail = (await op('detail', { code })).data
    expect(detail.records.length).toBe(1)
    expect(detail.reviews.length).toBe(1)
    expect(detail.waiting).toEqual([second.activity.participant])
    expect(JSON.stringify(detail)).not.toContain(first.token)
    await op('close', { code, closed: true })
    expect((await post('join', { code, version: VERSION })).status).toBe(404)
    await op('withdraw', { code, id })
    expect((await op('detail', { code })).data.reviews).toHaveLength(0)
    expect((await post('sync', record, first.token)).status).toBe(403)
    await op('logout')
    expect((await op('list')).status).toBe(401)
  } finally {
    server.close()
    server.closeAllConnections()
  }
})
