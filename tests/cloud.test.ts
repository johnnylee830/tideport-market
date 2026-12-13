import { describe, it, expect } from 'vitest'
import { newGame, append, move, roles } from '../src/game'
import { createMarket } from '../src/market'
import type { GeneralMode, StudyRecord } from '../src/contracts'
import { validStudyProgress, VERSION, type Config } from '../src/research/client'
import { currentActivityData, exportRows, selected, issues } from '../src/research/report'
const config: Config = {
  code: 'GENERAL',
  name: '通用組',
  design: 'school',
  group: 'random',
  roleId: 'any',
  version: VERSION,
  closed: false,
  created: '',
  studyDays: 10,
}
function player(mode: GeneralMode, role = 0) {
  const studyDays = mode === 'free' ? undefined : mode === '10' ? 10 : 36
  const kind = mode === 'free' ? 'free' : 'story'
  const tape = createMarket(kind, 0, undefined, studyDays)
  const i = mode === 'free' ? 720 : 0
  let g = newGame(
    kind,
    role,
    tape,
    0,
    {
      version: VERSION,
      code: config.code,
      participant: 'session' + mode + role,
      roleId: roles[role].id,
      group: role ? 'B' : 'A',
      design: 'school',
      general: mode,
      studyDays,
    },
    i,
  )
  g.phase = 'play'
  g = append(g, tape[i], 'N', '閱讀快訊')
  g = append(g, tape[i], 'S', '查閱來源')
  return move(g, tape, i + 1, 'wait').record
}
describe('通用組與正式活動的資料界線', () => {
  it('不同角色同一模式可共同分析，每局單獨計算，不與研究代碼混合', () => {
    const a = player('10'),
      b = player('10', 1)
    const study: StudyRecord = { ...a, activity: { ...a.activity, general: undefined, code: 'T123456789' } }
    const all = { records: [a, b, study], reviews: [], waiting: [] }
    const open = currentActivityData(config, all)
    expect(open.records).toEqual([a, b])
    expect(selected(open.records, 'all', 'all', false)).toHaveLength(2)
    expect(selected(open.records, 'B', 'all', false)).toHaveLength(1)
    expect(
      currentActivityData({ ...config, code: study.activity.code, roleId: roles[0].id }, all).records,
    ).toEqual([study])
    expect(validStudyProgress({ ...a, activity: { ...a.activity, code: study.activity.code } })).toBe(false)
    expect(validStudyProgress({ ...study, activity: { ...study.activity, code: config.code } })).toBe(false)
  })
  it('自由遊玩任選起點無須前後測，不與完整版混算或誤標成 36 日', () => {
    const free = player('free'),
      story = player('36')
    expect(validStudyProgress(free)).toBe(true)
    expect(validStudyProgress(story)).toBe(true)
    expect(issues({ ...free, completed: true })).toBe('已完成')
    expect(selected([free, story], 'all', 'all', false)).toEqual([])
    expect(exportRows({ records: [free], waiting: [], reviews: [] }).events).toContain('"free"')
    expect(validStudyProgress({ ...story, activity: { ...story.activity, general: '10' } })).toBe(false)
  })
})
