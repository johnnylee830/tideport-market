import { expect, it, describe } from 'vitest'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { createCollector } from '../src/research/server.mjs'
import { lagOne, sequences, sourceRates, sds, type Observation } from '../src/research/lsa'
import { csv, demonstration, exportRows, selected } from '../src/research/report'
import { VERSION } from '../src/research/client'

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
  it('CSV 保留負數和多行，保護文字公式，排除非操作事件', async () => {
    expect(csv([[' =2+2', -100, 'a"b\nc']])).toBe('\uFEFF"\' =2+2","-100","a""b\nc"\r\n')
    const sample = await demonstration('student').detail('DEMO')
    expect(exportRows(sample).participants).toContain('DEMO-01')
    expect(selected(sample.records, 'A', '0', false)).toHaveLength(36)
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
    expect((await post('login', { password: 'something else' })).status).toBe(401)
    const admin = (await post('login', { password })).data.token
    const op = (op: string, body = {}) => post('research', { ...body, op }, admin)
    const code = (
      await op('create', { activity: { name: '預試', roleId: 'student', group: 'B', version: VERSION } })
    ).data.code
    expect((await post('join', { code, version: 'old' })).status).toBe(409)
    const first = (await post('join', { code, version: VERSION })).data
    const second = (await post('join', { code, version: VERSION })).data
    const id = first.activity.participant
    expect(first.activity.group).toBe('B')
    expect((await post('research', { op: 'detail', code }, first.token)).status).toBe(401)
    const sample = (await demonstration('student').detail('DEMO')).records[0]
    const record = { ...sample, id, activity: first.activity }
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
