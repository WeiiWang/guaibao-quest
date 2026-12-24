import { createElement } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { expect, it } from 'vitest'
import { lessons } from '../../../learning/finals/round'
import passages from '../../../learning/finals/passages.json'
import { Passage, soundAt, explanationText } from './Passage'

const all = lessons.flatMap(unit => unit.questions)
it('舊題沒出現的國字都有旁注，多音字和輕聲照句子讀', () => {
  const old = JSON.stringify(all.filter(q => !q.passageId))
  const chars = [...new Set(JSON.stringify(passages).match(/\p{Script=Han}/gu))].filter(c => !old.includes(c))
  for (const char of chars) expect(soundAt(char, 0), char).toMatch(/^[˙ㄅ-ㄩ][ㄅ-ㄩˊˋˇ]*$/)
  expect(soundAt('背包', 0)).toBe('ㄅㄟ')
  expect(soundAt('背不動', 0)).toBe('ㄅㄟ')
  expect(soundAt('縫好', 0)).toBe('ㄈㄥˊ')
  expect(soundAt('謝謝', 1)).toBe('˙ㄒㄧㄝ')
})

it('閱讀題只有送出後才標亮，兩段引文都標出，也只講選到的錯因', () => {
  for (const q of all.filter(q => q.passageId)) {
    const show = (reveal: boolean) => render(createElement(Passage, { q, reveal }))
    expect(show(false)).not.toContain('<mark>')
    const marked = [...show(true).matchAll(/<mark>(.*?)<\/mark>/g)].map(m => m[1].replace(/<[^>]+>/g, ''))
    expect(marked.join('')).toBe(q.evidence!.replaceAll('……', ''))
    expect(explanationText(q, q.answer)).toBe(q.why)
    for (const [wrong, reason] of Object.entries(q.whyWrong!)) {
      expect(explanationText(q, wrong)).toBe(reason + q.why)
      expect(explanationText({ ...q, whyWrong: undefined }, wrong)).toBe(q.why)
    }
  }
})
