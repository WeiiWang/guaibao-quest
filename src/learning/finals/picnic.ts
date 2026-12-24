// 首頁只需要日期和進度，選題時才載入題庫。
import type { Round } from './round'
import type { Subject } from './question'

export const exams = { zh: '2027-01-12', math: '2027-01-13' }
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000
export function examLabel(subject: Subject) {
  const d = new Date(exams[subject])
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}（${'日一二三四五六'[d.getUTCDay()]}）`
}

export function schedule(today: string) {
  const left = days(today, exams.zh)
  if (left > 1) return { zh: 5, math: 5, note: `離國語考試還有 ${left} 天。` }
  if (left === 1) return { zh: 10, math: 0, note: '明天考國語。' }
  if (today < exams.math) return { zh: 0, math: 10, note: '今天考國語，加油！明天考數學。' }
  return { zh: 0, math: 0, note: today === exams.math ? '數學考試加油！' : '考完了，你好棒！' }
}

export const answered = (rounds: Round[]) => rounds.reduce((n, r) => n + r.answers.length, 0)
export const currentPart = (rounds: Round[]) => rounds.findIndex(r => r.answers.length < r.ids.length)
