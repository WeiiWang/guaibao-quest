import { chinese } from './chinese'
import { writingWords } from './vocabulary'
import type { FinalsProgress } from './round'

export const practiceWords = chinese.flatMap(unit => writingWords(unit.number).map(w => ({ ...w, unit })))
export type PracticeWord = typeof practiceWords[number]

export function writingStart(p: FinalsProgress, retry = false, unit?: number) {
  const candidates = practiceWords.filter(w => unit == null || w.unit.number === unit)
  const todo = candidates.filter(w => retry ? p.writing?.[w.char] === 'retry' : p.writing?.[w.char] !== 'correct')
  const pool = todo.length ? todo : candidates
  return pool.find(w => w.char === p.writingNext) ?? pool[0]
}

// 從目前這個字往後找，到了最後一課就回到第一課。已全部寫對時仍可依序重練。
export function markWriting(p: FinalsProgress, char: string, correct: boolean, retry: boolean): FinalsProgress {
  const writing = { ...p.writing, [char]: correct ? 'correct' as const : 'retry' as const }
  const start = practiceWords.findIndex(w => w.char === char) + 1
  const order = [...practiceWords.slice(start), ...practiceWords.slice(0, start)]
  const next = (retry && order.find(w => writing[w.char] === 'retry'))
    || order.find(w => writing[w.char] !== 'correct') || order[0]
  return { ...p, writing, writingNext: next.char }
}
