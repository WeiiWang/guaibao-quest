import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { GuaibaoDB } from '../../db/db'
import { Repo } from '../../db/repo'
import { saveFinals } from '../../db/finals'
import { FOOD_IDS } from '../../domain/constants'
import { Diagram, FinalsTask } from '../../ui/screens/adventure/FinalsTask'
import { makeRng } from '../rng'
import { writingWords } from './vocabulary'
import { curriculum, earned, emptyProgress, lessons, lookup, reviewState, plan, score, settle, type Round } from './round'

const today = '2027-01-02'

describe('二上期末野餐', () => {
  it('涵蓋 11 關，題號唯一，選項、重組、輸入及撥鐘都能作答', () => {
    expect(curriculum.zh.map(l => l.number)).toEqual([7, 8, 9, 10, 11, 12])
    expect(curriculum.math.map(l => l.number)).toEqual([6, 7, 8, 9, 10])
    const ids = new Set<string>()
    for (const lesson of lessons) {
      expect(FOOD_IDS).toContain(lesson.food)
      for (const q of lesson.questions) {
        expect(ids.has(q.id)).toBe(false)
        ids.add(q.id)
        expect(q.why.length).toBeGreaterThan(5)
        if (q.kind === 'pick') {
          expect(new Set(q.options).size).toBe(q.passageId ? 4 : 3)
          expect(q.options).toContain(q.answer)
        } else if (q.kind === 'order') {
          expect(new Set(q.parts).size).toBe(q.parts.length)
          expect(q.parts.join('')).toBe(q.answer)
        } else if (q.kind === 'number') expect(q.answer).toMatch(/^\d{1,2}$/)
        else if (q.kind === 'setClock') expect(q.answer).toMatch(/^(?:[1-9]|1[0-2]):[0-5][05]$/)
        else expect([q.left, q.right, '一樣重']).toContain(q.answer)
        if (q.clock) expect(q.answer.split(':').map(Number)).toEqual(q.clock)
        if (q.cups) {
          expect(q.cups.caption.length).toBeGreaterThan(2)
          expect(q.cups.cups.length).toBeGreaterThanOrEqual(2)
          for (const cup of q.cups.cups) {
            expect(cup.label.length).toBeGreaterThan(0)
            expect(cup.fill).toBeGreaterThanOrEqual(0)
            expect(cup.fill).toBeLessThanOrEqual(1)
            if (cup.scoops != null) expect(cup.scoops).toBeGreaterThan(0)
          }
        }
      }
    }
    expect(ids.size).toBe(399)
  })

  it('逐字考查 51 個習寫字和 7 個認讀字，練字不重複、不混入新增認讀字', () => {
    const scope = [
      ['街滿', '慌'], ['森林旅行午裝許哈', ''], ['操粗腿柱砍搖沖牽少沿紀', '曹秤'],
      ['梨夜臺煙待春貨飯', '灣綻'], ['具者洋伸沙急充', '扁'], ['灰涼鼓絡欣居冒圍咪幸團聚愉鍋妙', '聊'],
    ]
    curriculum.zh.forEach((unit, i) => {
      const [writing, reading] = scope[i]
      const grid = writingWords(unit.number)
      expect(grid).toHaveLength([18, 18, 20, 22, 20, 20][i])
      expect(new Set(grid.map(w => w.char)).size).toBe(grid.length)
      for (const char of writing + reading) {
        const { q } = lookup(`${unit.id}-${char}`)
        expect(q.kind).toBe('pick')
        const w = grid.find(item => item.char === char)
        if (reading.includes(char)) expect(w).toBeUndefined()
        else {
          expect(w?.clue).toContain('□')
          expect(w?.clue).not.toContain(char)
          expect(q.why).toContain(w!.sound)
        }
        if (q.answer === char) {
          expect(q.prompt).toContain(char === '旅' ? '□行' : w!.clue)
          expect(q.sound).toBe(w!.sound)
          expect(q.prompt).not.toContain(char)
        } else {
          expect(q.prompt).toContain(`「${char}」怎麼讀`)
          expect(q.answer).toMatch(/^[ㄅ-ㄩ]+[ˊˇˋ]?$/)
          if (w) expect(q.answer).toBe(w.sound)
        }
      }
    })
    const all = curriculum.zh.flatMap(u => writingWords(u.number))
    expect(new Set(all.map(w => w.char)).size).toBe(118)
    expect(all.some(w => w.char === '熊')).toBe(false)
    expect(all.filter(w => w.review).map(w => w.char).join('')).toBe('陪重新祝信樂遠暖熱愛')
    expect(all.find(w => w.char === '相')).toMatchObject({ sound: 'ㄒㄧㄤ', clue: '「大」和「小」的意思□反' })
    expect(lookup('zh10-梨').q.why).toContain('雪梨')
    for (const [id, sound] of [['zh8-行', 'ㄒㄧㄥˊ'], ['zh9-沖', 'ㄔㄨㄥ'], ['zh9-少', 'ㄕㄠˇ'], ['zh10-待', 'ㄉㄞˋ']]) {
      expect(lookup(id).q.answer).toBe(sound)
    }
  })

  it('空格記號只出現在題目裡，一題一格；有注音的空格，填進去的字就讀那個音', () => {
    for (const { q } of lessons.flatMap(u => u.questions.map(q => ({ q })))) {
      const rest = [q.why, q.answer, ...(q.kind === 'pick' ? q.options : q.kind === 'order' ? q.parts : [])]
      expect(rest.join('')).not.toContain('□')
      expect(q.prompt.split('□').length - 1, q.prompt).toBeLessThanOrEqual(1)
      if (!q.sound) continue
      expect(q.prompt).toContain('□')
      expect(q.prompt).not.toMatch(/[ㄅ-ㄩ]/)
      expect(q.why).toContain(`「${q.answer}」讀${q.sound}`)
    }
  })

  it('乘法答案與連加相同，交換誘答必說明先寫什麼，兩步驟自行計算', () => {
    const evalMul = (expr: string) => {
      const m = expr.match(/^(\d+)\s*×\s*(\d+)$/)
      return m ? Number(m[1]) * Number(m[2]) : null
    }
    for (const [unit, table] of [[1, [2, 5, 4, 8]], [3, [3, 6, 9, 7]]] as const) {
      const qs = curriculum.math[unit].questions
      expect(qs).toHaveLength(60)
      qs.slice(0, 36).forEach((q, i) => {
        const a = table[Math.floor(i / 9)]
        const b = (i % 9) + 1
        if (q.kind === 'pick') expect(q.answer).toBe(`${a} × ${b}`)
        else expect(Number(q.answer)).toBe(Array(b).fill(a).reduce((sum, v) => sum + v))
      })
      for (const q of qs) {
        if (q.kind !== 'pick') continue
        const ansVal = evalMul(q.answer)
        if (ansVal == null) continue
        const equalDistractors = q.options.filter(o => o !== q.answer && evalMul(o) === ansVal)
        if (equalDistractors.length > 0) expect(q.prompt).toMatch(/先寫一.有幾/)
      }
      const contextQs = qs.slice(36, 40)
      expect(contextQs.map(q => q.group)).toEqual(table.map(String))
      for (const q of contextQs.slice(0, 3)) {
        expect(q.prompt).toMatch(/先寫一.有幾/)
        const unitName = q.prompt.match(/一共有幾([^？]+)？/)![1]
        expect(q.why.endsWith(`一共有 ${evalMul(q.answer)} ${unitName}。`)).toBe(true)
      }
      expect(contextQs[3].why).toContain('先寫每')
      qs.slice(40, 52).forEach((q, i) => {
        const [, a, b, product] = q.prompt.match(/^([0-9]+) × ([0-9]+) ＝ ([0-9]+)，/)!
        expect(a).toBe(q.group)
        expect(Number(product)).toBe(Number(a) * Number(b))
        expect(new Set([a, b, product]).size).toBe(3)
        const term = ['被乘數', '乘數', '積'][i % 3]
        const value = [a, b, product][i % 3]
        expect(q.prompt).toContain(q.kind === 'number' ? `，${term}是多少` : `「${value}」`)
        expect(q.answer).toBe(q.kind === 'number' ? value : term)
      })
    }
    expect(curriculum.math[0].questions.slice(0, 16).filter(q => q.kind === 'number').map(q => Number(q.answer))).toEqual([
      26+14+8, 63-17-8, 38-12+9, 25+18-15, 72-26+9, 37+28-19, 90-35-27, 19+8+21, 80-34-29, 32*2+6, 41*2-13, 95-28-32,
    ])
  })

  it('第 6 單元不用併式，分步選項的每一步都算對，只有正解符合情境', () => {
    for (const q of curriculum.math[0].questions) {
      const texts = [q.prompt, q.why, ...(q.kind === 'pick' ? q.options : [])]
      for (const text of texts) {
        expect(text.replaceAll(' ', '')).not.toMatch(/\d+[＋－]\d+[＋－]\d+/)
        for (const [, a, op, b, result] of text.matchAll(/(\d+)([＋－])(\d+)＝(\d+)/g)) {
          expect(op === '＋' ? Number(a) + Number(b) : Number(a) - Number(b)).toBe(Number(result))
        }
      }
    }
    for (const [id, ops, total] of [['math6-13', '－＋', '37'], ['math6-16', '－－', '27']]) {
      const { q } = lookup(id)
      if (q.kind !== 'pick') throw new Error(id)
      for (const option of q.options) {
        expect(option).toMatch(/^\d+[＋－]\d+＝(\d+)，\1[＋－]\d+＝\d+$/)
        expect(option.replace(/[^＋－]/g, '') === ops).toBe(option === q.answer)
        expect(option.endsWith('＝' + total)).toBe(option === q.answer)
      }
    }
  })

  it('天平解說按圖指出高低與輕重，最後說明題目問的那一邊', () => {
    const scales = curriculum.math[4].questions.filter(q => q.kind === 'scale')
    expect(scales).toHaveLength(5)
    for (const q of scales) {
      if (q.tilt === 0) {
        expect(q.answer).toBe('一樣重')
        expect(q.why).toContain('一樣重')
        continue
      }
      const low = q.tilt < 0 ? q.left : q.right
      const high = q.tilt < 0 ? q.right : q.left
      expect(q.why).toContain(`${low}在較低的一邊，比較重`)
      expect(q.why).toContain(`${high}在較高的一邊，比較輕`)
      expect(q.answer).toBe(q.prompt.includes('比較輕') ? high : low)
      expect(q.why.split('。').at(-2)).toContain(q.answer)
    }
  })

  it('讀鐘先分辨短針所在的兩個數字，再讀長針，跨過 12 後接 1', () => {
    const clocks = curriculum.math[2].questions.filter(q => q.clock)
    expect(clocks).toHaveLength(12)
    for (const q of clocks) {
      const [h, m] = q.clock!
      if (m === 0) {
        expect(q.why).toBe('短針正指著 1，長針指著 12，剛好是整點 1 時（1:00）。')
      } else {
        expect(q.why).toBe(`短針過了 ${h}，還沒到 ${h === 12 ? 1 : h + 1}，所以是 ${h} 時。長針從 12 走了 ${m} 小格，是 ${h} 時 ${m} 分。`)
      }
    }
  })

  it('整點鐘解法明確說明整點，容量單元涵蓋圖解與題型分組', () => {
    const exactHour = curriculum.math[2].questions.filter(q => q.clock?.[1] === 0)
    expect(exactHour.length).toBeGreaterThan(0)
    for (const q of exactHour) {
      expect(q.why).toContain('整點')
      expect(q.why).not.toContain('0 小格')
    }
    const unit10 = curriculum.math[4].questions
    expect(unit10.filter(q => q.cups).length).toBeGreaterThanOrEqual(5)
    expect(new Set(unit10.map(q => q.group ?? q.kind))).toEqual(new Set(['scale', 'weight', 'capacity', 'conservation', 'weight-unit']))
    expect(unit10.filter(q => q.group === 'conservation').map(q => q.answer)).toEqual(['一樣重', '3 個', '兩邊一樣高', '捲成一圈'])
  })

  it('Diagram 支援撥鐘目標圖與容量水杯圖，且撥鐘作答時不預洩答案鐘', () => {
    const setClockQ = curriculum.math[2].questions.find(q => q.kind === 'setClock')!
    const [h, m] = setClockQ.answer.split(':').map(Number)
    const reviewHtml = renderToStaticMarkup(createElement(Diagram, { q: setClockQ }))
    expect(reviewHtml).toContain('fq-clock')
    expect(reviewHtml).toContain(`rotate(${h * 30 + m / 2})`)
    expect(reviewHtml).toContain(`rotate(${m * 6})`)

    const taskHtml = renderToStaticMarkup(createElement(FinalsTask, {
      q: setClockQ, busy: false, label: '確定答案', submit: () => {},
    }))
    expect(taskHtml.match(/fq-clock/g)).toHaveLength(1)
    expect(taskHtml).toContain('rotate(360)')

    const cupQ = curriculum.math[4].questions.find(q => q.cups?.cups.some(c => c.scoops))!
    const cupHtml = renderToStaticMarkup(createElement(Diagram, { q: cupQ }))
    expect(cupHtml).toContain('fq-cups')
    expect(cupHtml).toContain('fq-cup-scoops')
    expect(cupHtml).toContain('水壺（6 杯）')
  })

  it.each(['zh', 'math'] as const)('%s 每卷 20 題不重複，混合每關一題，單關每局五題', subject => {
    const p = emptyProgress()
    for (let seed = 1; seed <= 50; seed++) {
      const rng = makeRng(seed)
      const exam = plan(subject, 'exam', p, today, undefined, rng)
      expect(new Set(exam.ids).size).toBe(20)
      const mix = plan(subject, 'mix', p, today, undefined, rng)
      for (const u of curriculum[subject]) {
        expect(mix.ids.filter(id => lookup(id).lesson === u)).toHaveLength(1)
        const ids = exam.ids.filter(id => lookup(id).lesson === u)
        expect(subject === 'zh' ? [3, 4] : [4]).toContain(ids.length)
        if (u.id === 'math7' || u.id === 'math9') expect(new Set(ids.map(id => lookup(id).q.group)).size).toBe(4)
        expect(new Set(plan(subject, 'lesson', p, today, u, rng).ids).size).toBe(5)
      }
    }
  })

  it.each(['zh', 'math'] as const)('%s 每題 5 分，每題都有機會抽進百分挑戰', subject => {
    const p = emptyProgress()
    const seen = new Set<string>()
    for (let seed = 1; seed <= 300; seed++) {
      const exam = plan(subject, 'exam', p, today, undefined, makeRng(seed))
      for (const id of exam.ids) seen.add(id)
      if (seed <= 21) {
        exam.answers = exam.ids.map((id, i) => i < seed - 1 ? lookup(id).q.answer : '錯')
        expect(settle(p, exam, today).progress.last?.[subject]).toBe((seed - 1) * 5)
      }
    }
    expect(seen).toEqual(new Set(curriculum[subject].flatMap(u => u.questions.map(q => q.id))))
  })

  it('考卷可續答，交卷前不計分，分科記錄最高分，錯題答對才移除', () => {
    const p = emptyProgress()
    const round = plan('zh', 'exam', p, today)
    round.answers = ['錯']
    const draft = settle(p, round, today).progress
    expect(draft.solved).toEqual([])
    expect(draft.missed).toEqual([])
    expect(draft.best).toEqual({})
    const next = plan('zh', 'exam', draft, today)
    expect(next).toEqual({ ...round, answeredOn: [today] })
    const done = { ...next, answers: ['錯', ...next.ids.slice(1).map(id => lookup(id).q.answer)] }
    expect(score(done)).toBe(19)
    const result = settle(draft, done, today).progress
    expect(result.drafts).toEqual({})
    expect(result.best).toEqual({ zh: 95 })
    expect(reviewState('math', result, today).active).toEqual([])
    const review = plan('zh', 'review', result, today)
    expect(review.ids).toEqual([round.ids[0]])
    review.answers = [lookup(review.ids[0]).q.answer]
    const fixed = settle(result, review, today).progress
    expect(fixed.missed).toEqual([])
    expect(settle(fixed, { ...done, answers: done.ids.map(() => '錯') }, today).progress.best.zh).toBe(95)
  })

  it('每關累積五道不同正解只送一份食物，即使同時存檔', async () => {
    const d = new GuaibaoDB('test-finals')
    const repo = new Repo(d)
    await repo.onboard({ pin: '1234', childName: '小明', petName: '' })
    const unit = curriculum.zh[0]
    const round: Round = plan('zh', 'lesson', emptyProgress(), today, unit)
    for (const id of round.ids.slice(0, 4)) {
      round.answers.push(lookup(id).q.answer)
      expect((await saveFinals(round, d, today)).rewards).toEqual([])
    }
    round.answers.push(lookup(round.ids[4]).q.answer)
    const results = await Promise.all([saveFinals(round, d, today), saveFinals(round, d, today)])
    expect(results.flatMap(r => r.rewards)).toEqual(['apple'])
    expect((await d.inventory.get('apple'))?.qty).toBe(1)
    expect(earned(unit, (await repo.getSettings())!.finals!)).toBe(5)
    await d.delete()
  })
})
