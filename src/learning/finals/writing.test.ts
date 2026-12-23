import { expect, it } from 'vitest'
import { emptyProgress } from './round'
import { markWriting, practiceWords, writingStart } from './writing'

it('練字接續未寫對的字，可以只練標記過的字，熟悉後仍能再練', () => {
  const p = emptyProgress()
  const first = markWriting(p, '衣', false, false)
  expect(writingStart(first).char).toBe('針')
  expect(writingStart(first, true).char).toBe('衣')
  expect(writingStart(first, false, 8).char).toBe('烏')
  const second = markWriting(first, '烏', false, false)
  expect(writingStart(second, false, 8).char).toBe('渴')
  expect(writingStart(markWriting(second, '衣', true, true), true).char).toBe('烏')
  const all = practiceWords.reduce((p, w) => markWriting(p, w.char, true, false), p)
  expect(Object.keys(all.writing!)).toHaveLength(80)
  expect(writingStart(all).char).toBe('衣')
  expect(writingStart(markWriting(all, '衣', true, false)).char).toBe('針')
  expect(writingStart(markWriting(all, '沉', false, false)).char).toBe('沉')
  expect(all.solved).toEqual([])
  expect(all.best).toEqual({})
})
