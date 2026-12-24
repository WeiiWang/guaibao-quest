import { createElement } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { expect, it } from 'vitest'
import { lessons, lookup } from '../../../learning/finals/round'
import { CorrectAnswer, Reading } from './FinalsText'
import { Diagram } from './FinalsTask'

it('18 題改錯字顯示劃掉的錯字和正字，改正後整句與解說一致', () => {
  const qs = lessons.flatMap(l => l.questions.filter(q => q.group === 'proofread'))
  expect(qs).toHaveLength(18)
  for (const q of qs) {
    expect(q.correction).toMatch(/^\p{Script=Han}$/u)
    const sentence = q.prompt.split('」')[0].slice(1)
    expect(q.why.endsWith(sentence.replace(q.answer, q.correction!))).toBe(true)
    expect(render(createElement(CorrectAnswer, { q }))).toContain(`<s class="fq-mistake">${q.answer}</s> → <b>${q.correction}</b>`)
  }
})

it('選字後仍能確認注音，不提示對錯', () => {
  const { prompt, sound } = lookup('zh11-伸').q
  for (const text of ['伸', '身']) {
    const html = render(createElement(Reading, { text: prompt, fill: { text, sound } }))
    expect(html).toContain('<i>ㄕㄣ</i><b>' + text + '</b>')
    expect(html).not.toContain('is-right')
  }
})

it('讀鐘和解答的數字在指針上層，筆畫有淺色外框', () => {
  const clocks = lessons.flatMap(l => l.questions.filter(q => q.clock || q.kind === 'setClock'))
  expect(clocks).toHaveLength(18)
  for (const q of clocks) {
    const html = render(createElement(Diagram, { q }))
    expect(html.indexOf('<text')).toBeGreaterThan(html.lastIndexOf('<path'))
    expect(html.match(/paint-order="stroke"/g)).toHaveLength(12)
  }
})
