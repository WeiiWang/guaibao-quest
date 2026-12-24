import { expect, it } from 'vitest'
import { emptyProgress, frequentMistakes, lookup, plan, settle, type Round } from './round'

const today = '2026-12-30'
const next = '2026-12-31'
const id = 'zh8-read01-2'

it('舊錯題從零開始計。同一天兩回合分開算，重送不重計，訂正後保留到隔天複驗過關', () => {
  let p = { ...emptyProgress(), missed: [id] }
  const first = plan('zh', 'review', p, today)
  first.answers = ['錯']
  p = settle(p, first, today).progress
  const prev = p
  p = settle(p, structuredClone(first), today).progress
  expect(frequentMistakes(p)).toEqual([])
  const second = plan('zh', 'review', p, today)
  second.answers = ['錯']
  p = settle(p, second, today).progress
  p = settle(p, first, next).progress
  expect(prev.mistakes?.[id].count).toBe(1)
  expect(frequentMistakes(p)).toMatchObject([{ count: 2, last: today, q: { id } }])
  const correct = { ...plan('zh', 'review', p, today), answers: [lookup(id).q.answer] }
  p = settle(p, correct, today).progress
  expect(p.missed).toEqual([])
  expect(frequentMistakes(p)).toHaveLength(1)
  p = settle(p, { ...plan('zh', 'review', p, next), answers: correct.answers }, next).progress
  expect(frequentMistakes(p)).toEqual([])
  expect(settle(p, first, next).progress).toEqual(p)
})

it.each([true, false])('交卷才計入，保留個別日期，重送整卷不重計。舊卷 %s', old => {
  const p = emptyProgress()
  const paper = plan('zh', 'exam', p, today)
  if (old) delete paper.runId
  const draft = settle(p, { ...paper, answers: ['錯'] }, today).progress
  expect(draft.mistakes).toBeUndefined()
  const submitted = { ...plan('zh', 'exam', draft, next), answers: paper.ids.map(() => '錯') }
  const result = settle(draft, submitted, next).progress
  expect(result.mistakes?.[paper.ids[0]]).toMatchObject({ count: 1, last: today })
  expect(result.mistakes?.[paper.ids[1]]).toMatchObject({ count: 1, last: next })
  expect(settle(result, structuredClone(submitted), next).progress).toEqual(result)
})

it('只顯示最近五題，日期優先，同日依答錯順序', () => {
  let p = emptyProgress()
  for (let i = 6; i >= 1; i--) for (let j = 0; j < 2; j++) {
    const r: Round = { runId: String(j), mode: 'lesson', subject: 'zh', ids: ['zh7-' + i], answers: ['錯'] }
    p = settle(p, r, i === 6 ? next : today).progress
  }
  expect(frequentMistakes(p).map(m => m.q.id)).toEqual(['zh7-6', 'zh7-1', 'zh7-2', 'zh7-3', 'zh7-4'])
})
