import passages from './passages.json'
import type { Lesson, Question } from './question'

type Story = { title: string; passage: string }
export const stories: Record<string, Story> = passages

export function addReading(unit: Lesson): Lesson {
  const extra: Question[] = []
  for (const [passageId, story] of Object.entries(passages)) {
    if (story.lesson !== unit.number) continue
    story.questions.forEach(({ prompt, options, answer, evidence, explanation, whyWrong }, i) => {
      extra.push({
        id: passageId + '-' + (i + 1), kind: 'pick', group: 'reading', passageId,
        prompt, options, answer, evidence, why: explanation, whyWrong,
      })
    })
  }
  return { ...unit, questions: [...unit.questions, ...extra] }
}

// 省略號分開兩段引文，中間的原文仍顯示，但不標亮。
export function evidenceRanges(text: string, evidence: string) {
  let start = 0
  return evidence.split('……').map(quote => {
    const from = text.indexOf(quote, start)
    start = from + quote.length
    return { from, to: start }
  })
}
