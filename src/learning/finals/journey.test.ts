import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { staticLineList } from '../lines'
import { finaleSeen, isStoryId, pageCapMs, pageLine, pageReadMs } from '../story'
import {
  currentStop, doneLine, enterId, enterPages, FINALE, FINALE_ID, finalePages, INTRO, INTRO_ID, introPages, introSkipped, newlyDone, nextStop, pagesBeforeRound, STOPS, stopOf, stopsDone,
} from './journey'
import type { Lesson } from './question'
import { curriculum, emptyProgress, goal, lessons, settle, type FinalsProgress, type Round } from './round'

const unit = (id: string): Lesson => lessons.find(u => u.id === id)!
const first = (u: Lesson, n: number) => u.questions.slice(0, n).map(q => q.id)
/** 指定的課各答對過 n 題 */
const solved = (ids: string[], n = goal): FinalsProgress => ({ ...emptyProgress(), solved: ids.flatMap(id => first(unit(id), n)) })
const every = lessons.map(u => u.id)
const allPages = [...INTRO, ...lessons.flatMap(enterPages), ...FINALE]
const art = (file: string) => join(__dirname, '../../../public/art', file)

describe('野餐旅程的站', () => {
  it('每一課都有一站，順序和課一樣，地點不重複', () => {
    expect(STOPS.map(s => s.id)).toEqual(lessons.map(u => u.id))
    expect(STOPS).toHaveLength(11)
    expect(new Set(STOPS.map(s => s.place)).size).toBe(11)
    expect(lessons.map(u => stopOf(u).place)).toEqual(['果園', '點心屋', '花果山', '生活小鎮', '自然森林', '音樂會', '小菜園', '水簾洞', '鐘樓', '果汁攤', '超市'])
  })

  it('食物和題庫一致：道具圖與台詞說的是同一種', () => {
    const said: Record<string, string> = {
      zh7: '蘋果', zh8: '餅乾', zh9: '香蕉', zh10: '牛奶', zh11: '葡萄', zh12: '蛋糕',
      math6: '紅蘿蔔', math7: '桃子', math8: '飯糰', math9: '西瓜', math10: '蛋糕',
    }
    const foods: Record<string, string> = {
      蘋果: 'apple', 餅乾: 'cookie', 香蕉: 'banana', 牛奶: 'milk', 葡萄: 'grape', 蛋糕: 'cake', 紅蘿蔔: 'carrot', 桃子: 'peach', 飯糰: 'riceball', 西瓜: 'watermelon',
    }
    for (const u of lessons) {
      expect(u.food).toBe(foods[said[u.id]])
      expect(enterPages(u).map(p => p.prop)).toEqual([`food-${u.food}`])
      expect(doneLine(u).text).toContain(said[u.id])
    }
  })

  it('每一頁和每一句收尾都有固定台詞；小星一律亮著、不飛走', () => {
    const lines = new Map(staticLineList().map(l => [l.key, l.text]))
    const used = [...allPages.map(pageLine), ...lessons.map(doneLine)]
    for (const l of used) {
      expect(l.text).not.toBe('')
      expect(lines.get(l.key)).toBe(l.text)
      expect(pageReadMs(l.text)).toBeLessThan(pageCapMs(l.text))
    }
    // 2 頁開頭 + 11 站 × 2 句 + 2 頁大結局；沒有多出來沒用到的
    expect([...lines.keys()].filter(k => k.startsWith('finals.')).sort()).toEqual(used.map(l => l.key).sort())
    expect(used).toHaveLength(26)
    for (const p of allPages) {
      expect(p.look).toBe('lit')
      expect(p.move).toBeUndefined()
    }
  })

  it('場景圖和道具圖都有檔案', () => {
    for (const p of allPages) {
      expect(existsSync(art(`${p.art}.jpg`)), p.art).toBe(true)
      if (p.prop) expect(existsSync(art(`${p.prop}.png`)), p.prop).toBe(true)
    }
  })

  it('故事 id 不會和書架上的混在一起（窗外的星星只看原本的終章）', () => {
    const ids = [...new Set(allPages.map(p => p.story))]
    expect(ids).toHaveLength(13)
    for (const id of ids) expect(isStoryId(id)).toBe(false)
    expect(finaleSeen(ids)).toBe(false)
  })
})

describe('寵物走到哪一站', () => {
  it('完全沒玩：站在每一科的第一站', () => {
    const p = emptyProgress()
    expect(stopsDone(p)).toBe(0)
    expect(currentStop('zh', p)?.id).toBe('zh7')
    expect(currentStop('math', p)?.id).toBe('math6')
  })

  it('差一題還不算完成；答對五題才往下走，兩科互不影響', () => {
    expect(currentStop('zh', solved(['zh7'], goal - 1))?.id).toBe('zh7')
    const p = solved(['zh7'])
    expect(currentStop('zh', p)?.id).toBe('zh8')
    expect(currentStop('math', p)?.id).toBe('math6')
  })

  it('舊存檔跳著完成：站在第一個還沒完成的站', () => {
    const p = solved(['zh7', 'zh9', 'zh12', 'math7'])
    expect(stopsDone(p)).toBe(4)
    expect(currentStop('zh', p)?.id).toBe('zh8')
    expect(currentStop('math', p)?.id).toBe('math6')
    // 補完中間那站，直接跳過已經完成的
    expect(currentStop('zh', solved(['zh7', 'zh8', 'zh9', 'zh12', 'math7']))?.id).toBe('zh10')
  })

  it('下一站是再下一個還沒完成的站；沒有了就是野餐會', () => {
    expect(nextStop('zh', emptyProgress())?.id).toBe('zh8')
    expect(nextStop('zh', solved(['zh8']))?.id).toBe('zh9')
    expect(nextStop('zh', solved(['zh7', 'zh8', 'zh9', 'zh10', 'zh11']))).toBeNull()
    expect(nextStop('zh', solved(every))).toBeNull()
  })

  it('一科全部完成就站在野餐會', () => {
    const p = solved(curriculum.zh.map(u => u.id))
    expect(currentStop('zh', p)).toBeNull()
    expect(currentStop('math', p)?.id).toBe('math6')
    expect(currentStop('math', solved(every))).toBeNull()
  })

  it('綜合練習一次拿到好幾份：新完成的站和實際給的食物一致', () => {
    // 每課都差一題，綜合練習每課考一題，作答順序和路的順序相反
    let p = solved(curriculum.zh.map(u => u.id), goal - 1)
    const before = p
    const ids = curriculum.zh.map(u => u.questions[goal - 1].id).reverse()
    const foods: string[] = []
    let round: Round = { subject: 'zh', mode: 'mix', ids, answers: [] }
    for (const id of ids) {
      const q = curriculum.zh.flatMap(u => u.questions).find(x => x.id === id)!
      round = { ...round, answers: [...round.answers, q.answer] }
      const r = settle(p, round, '2026-12-23')
      p = r.progress
      foods.push(...r.rewards)
    }
    const done = newlyDone(before, p)
    expect(done.map(u => u.id)).toEqual(curriculum.zh.map(u => u.id))
    expect(done.map(u => u.food).sort()).toEqual(foods.sort())
    expect(currentStop('zh', p)).toBeNull()
    expect(newlyDone(p, p)).toEqual([])
  })
})

describe('要不要演', () => {
  it('開頭：沒看過才演；練到一半的舊存檔也演', () => {
    const p = emptyProgress()
    expect(introPages([], p)).toBe(INTRO)
    expect(introPages(['prologue', 'finale'], p)).toBe(INTRO)
    expect(introPages([], solved(every.slice(1)))).toBe(INTRO)
    expect(introPages([INTRO_ID], p)).toEqual([])
    expect(introSkipped([], solved(every.slice(1)))).toBe(false)
  })

  it('11 站都完成的舊存檔：跳過開頭並記成看過，直接演大結局', () => {
    const p = solved(every)
    expect(introPages([], p)).toEqual([])
    expect(introSkipped([], p)).toBe(true)
    expect(finalePages([], p)).toBe(FINALE)
    expect(introSkipped([INTRO_ID], p)).toBe(false)
  })

  it('進站：課程模式、沒看過、還沒拿到食物才演', () => {
    const u = unit('zh7')
    const p = emptyProgress()
    expect(pagesBeforeRound('lesson', u, [], p)).toEqual(enterPages(u))
    expect(pagesBeforeRound('lesson', u, [enterId(u)], p)).toEqual([])
    expect(pagesBeforeRound('lesson', unit('zh8'), [enterId(u)], p)).toHaveLength(1)
    for (const mode of ['mix', 'review', 'exam'] as const) expect(pagesBeforeRound(mode, u, [], p)).toEqual([])
    expect(pagesBeforeRound('lesson', undefined, [], p)).toEqual([])
    // 舊存檔：練到一半的照演，已經拿到食物的不補演
    expect(pagesBeforeRound('lesson', u, [], solved(['zh7'], goal - 1))).toHaveLength(1)
    expect(pagesBeforeRound('lesson', u, [], solved(['zh7']))).toEqual([])
  })

  it('大結局：11 站都完成、沒看過才演；差一站不演', () => {
    expect(finalePages([], emptyProgress())).toEqual([])
    expect(finalePages([], solved(every.slice(1)))).toEqual([])
    expect(finalePages([], solved(every))).toBe(FINALE)
    expect(finalePages(['finale'], solved(every))).toBe(FINALE)
    expect(finalePages([FINALE_ID], solved(every))).toEqual([])
  })
})
