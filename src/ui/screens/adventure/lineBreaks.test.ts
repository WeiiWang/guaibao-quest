import { describe, expect, it } from 'vitest'
import { lessons } from '../../../learning/finals/round'
import { askFrom, clauses, sentences, words } from './lineBreaks'

const texts = lessons.flatMap(u => u.questions.flatMap(q => [q.prompt, q.why, q.answer, ...(q.kind === 'pick' ? q.options : q.kind === 'order' ? q.parts : [])]))

describe('期末題目分行', () => {
  it('整個題庫接回來和原文一字不差', () => {
    for (const t of texts) {
      expect(sentences(t).join('')).toBe(t)
      expect(sentences(t).flatMap(clauses).flatMap(words).join('')).toBe(t)
      expect(words(t).join('')).toBe(t)
    }
  })

  it('每一行都不會用標點開頭，詞組不超過手機的一行', () => {
    for (const t of texts) {
      // 標點選擇題的選項本身就只有一個標點
      if (t.length > 1) for (const s of sentences(t).flatMap(clauses)) expect(s).not.toMatch(/^[，。？！、；：」』）]/)
      for (const w of words(t)) expect(w.length).toBeLessThanOrEqual(12)
    }
  })

  it('條件一句一行，最後的問句另外強調', () => {
    const lines = sentences('讀一本 95 頁的書。昨天讀 28 頁，今天接著讀 32 頁。還剩幾頁？')
    expect(lines).toEqual(['讀一本 95 頁的書。', '昨天讀 28 頁，今天接著讀 32 頁。', '還剩幾頁？'])
    expect(askFrom(lines)).toBe(2)
    expect(askFrom(sentences('「象」和「像」怎麼用？天上的雲好□一頭大象。'))).toBe(-1)
    expect(askFrom(sentences('看時鐘，現在是幾時幾分？'))).toBe(-1)
    // 問句後面還有作答指示，一起強調
    expect(askFrom(sentences('帶了 95 元。兩樣都買，錢夠不夠？選出說得對的一句。'))).toBe(1)
  })

  it('引號裡的句號不拆，引文後面另外發問才分行', () => {
    expect(sentences('從「大個子和小個子說要做新衣。」開始，照故事的先後排一排。')).toHaveLength(1)
    expect(sentences('「為了不遲到，我早早出門。」早出門的目的是什麼？')).toEqual(['「為了不遲到，我早早出門。」', '早出門的目的是什麼？'])
    expect(sentences('讀一讀「弟弟把小手藏進口袋，縮起脖子。」他可能覺得怎樣？')).toHaveLength(2)
  })

  it('填空的句子自己一行，問句另外強調', () => {
    for (const t of texts.filter(t => /□.*」/.test(t) && !t.includes('空格'))) {
      const lines = sentences(t)
      expect(lines, t).toHaveLength(2)
      expect(lines[0].endsWith('」')).toBe(true)
      expect(askFrom(lines)).toBe(1)
    }
    // 填空格子比一個字寬，長句子要能換行，手機才放得下
    expect(words('「屋頂下有一根木□子」').length).toBeGreaterThan(1)
    expect(words('「把手□出去」')).toEqual(['「把手□出去」'])
  })

  it('改錯字題的句子和問句分開', () => {
    const lines = sentences('「過馬路時，我和媽媽千手走。」這句話有一個錯字，是哪一個字？')
    expect(lines).toEqual(['「過馬路時，我和媽媽千手走。」', '這句話有一個錯字，是哪一個字？'])
    expect(askFrom(lines)).toBe(1)
  })

  it('整個題庫的算式都不會從中間斷開', () => {
    expect(words('48＋7＝55，55－9＝46')).toEqual(['48＋7＝55，', '55－9＝46'])
    for (const t of texts) {
      const cuts = new Set<number>()
      words(t).reduce((at, w) => { cuts.add(at); return at + w.length }, 0)
      for (const m of t.matchAll(/\d+(?: ?[＋－×＝] ?\d+)+/g)) {
        if (m[0].length > 12) continue
        for (let i = m.index + 1; i < m.index + m[0].length; i++) expect(cuts.has(i), `${t} 斷在 ${m[0]}`).toBe(false)
      }
    }
  })

  it('算式、數字和單位、填空格、注音不拆開', () => {
    const w = words('寒假放了 3 星期記成 7 × 3 ＝ 21')
    expect(w.some(x => x.includes('3 星期'))).toBe(true)
    expect(w).toContain('7 × 3 ＝ 21')
    expect(words('先算 39＋15＝54')).toContain('39＋15＝54')
    expect(words('爸爸□我去動物園').some(x => /.□|□./.test(x))).toBe(true)
  })
})
