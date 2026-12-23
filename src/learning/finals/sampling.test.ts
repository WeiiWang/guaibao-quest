import { describe, expect, it } from 'vitest'
import { makeRng } from '../rng'
import { curriculum, emptyProgress, lookup, plan } from './round'

const today = '2027-01-02'

describe('期末抽題與誘答', () => {
  it('曾經答對又答錯的題目，單課先抽，綜合與考卷仍能抽到', () => {
    const unit = curriculum.zh[0]
    const ids = unit.questions.slice(0, 5).map(q => q.id)
    const p = { ...emptyProgress(), solved: ids, missed: ids }
    for (let seed = 1; seed <= 100; seed++) {
      expect(new Set(plan('zh', 'lesson', p, today, unit, makeRng(seed)).ids)).toEqual(new Set(ids))
    }
    for (const mode of ['mix', 'exam'] as const) {
      const seen = new Set<string>()
      for (let seed = 1; seed <= 300; seed++) {
        for (const id of plan('zh', mode, p, today, undefined, makeRng(seed)).ids) seen.add(id)
      }
      for (const id of ids) expect(seen.has(id)).toBe(true)
    }
  })

  it('國語新卷平均八題新生字，每課也有其他題型', () => {
    let total = 0
    const p = emptyProgress()
    for (let seed = 1; seed <= 500; seed++) {
      const { ids } = plan('zh', 'exam', p, today, undefined, makeRng(seed))
      const others = new Set<string>()
      for (const id of ids) {
        const { q, lesson } = lookup(id)
        if (q.group?.startsWith('vocabulary-')) total++
        else others.add(lesson.id)
      }
      expect(others.size).toBe(6)
    }
    expect(total / 500).toBeGreaterThan(7.5)
    expect(total / 500).toBeLessThan(8.5)
  })

  it('讀鐘選項合法且無法靠多數或排序穩定猜對', () => {
    const clocks = curriculum.math[2].questions.filter(q => q.clock)
    expect(clocks).toHaveLength(12)
    let majority = 0
    const ranks = [[0, 0, 0], [0, 0, 0]]
    for (const q of clocks) {
      if (q.kind !== 'pick') throw new Error(q.id)
      expect(new Set(q.options).size).toBe(3)
      for (const opt of q.options) expect(opt).toMatch(/^(?:[1-9]|1[0-2]):[0-5][0-9]$/)
      const parts = q.options.map(o => o.split(':').map(Number))
      if (q.clock!.every((n, i) => parts.filter(p => p[i] === n).length >= 2)) majority++
      // 十二時放在最前或最後都檢查。
      for (const [i, mod] of [12, 13].entries()) {
        const minutes = ([h, m]: number[]) => h % mod * 60 + m
        ranks[i][parts.filter(p => minutes(p) < minutes(q.clock!)).length]++
      }
    }
    expect(majority).toBeLessThanOrEqual(4)
    expect(Math.max(...ranks.flat())).toBeLessThanOrEqual(6)
  })
})
