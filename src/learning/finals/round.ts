import { shuffled, type Rng } from '../rng'
import { chinese } from './chinese'
import { math } from './math'
import type { Food, Lesson, Question, Subject } from './question'

export const curriculum = { zh: chinese, math }
export const lessons = [...chinese, ...math]
export const goal = 5
export const examSize = 20
const byId = new Map(lessons.flatMap(lesson => lesson.questions.map(q => [q.id, { q, lesson }] as const)))
export const lookup = (id: string) => byId.get(id)!

export type Mode = 'lesson' | 'mix' | 'review' | 'exam'
export interface Round {
  subject: Subject
  mode: Mode
  ids: string[]
  answers: string[]
}
export interface FinalsProgress {
  solved: string[]
  missed: string[]
  best: Partial<Record<Subject, number>>
  last?: Partial<Record<Subject, number>>
  drafts: Partial<Record<Subject, Round>>
}
export const emptyProgress = (): FinalsProgress => ({ solved: [], missed: [], best: {}, drafts: {} })
export const earned = (lesson: Lesson, p: FinalsProgress) =>
  Math.min(goal, lesson.questions.filter(q => p.solved.includes(q.id)).length)
export const mistakes = (subject: Subject, p: FinalsProgress) =>
  p.missed.filter(id => byId.get(id)?.lesson.subject === subject)

export function score(round: Round) {
  return round.answers.filter((a, i) => lookup(round.ids[i]).q.answer === a).length
}

// 每一份試卷涵蓋每一課。課內按題型輪流抽，避免只考同一組乘法或只考讀鐘。
function draw(lesson: Lesson, n: number, p: FinalsProgress, rng: Rng, focus = false): string[] {
  // 單課優先補錯題，綜合與考卷將它們和沒答對過的題目放在同一層。
  const priority = (q: Question) => {
    if (p.missed.includes(q.id)) return focus ? 0 : 1
    return p.solved.includes(q.id) ? 2 : 1
  }
  const groups = new Map<string, Question[]>()
  for (const q of lesson.questions) {
    const category = q.group ?? (q.clock ? 'clock' : /[ㄅ-ㄩ]/.test(q.answer) ? 'sound' : q.kind)
    const list = groups.get(category) ?? []
    list.push(q)
    groups.set(category, list)
  }
  const queues = shuffled([...groups.values()], rng).map(qs =>
    shuffled(qs, rng).sort((a, b) => priority(a) - priority(b)))
  const ids: string[] = []
  // 優先還沒答對的題目，再輪回舊題。
  for (const rank of [0, 1, 2]) {
    while (ids.length < n) {
      const before = ids.length
      for (const queue of queues) {
        if (queue.length && priority(queue[0]) === rank) ids.push(queue.shift()!.id)
        if (ids.length === n) break
      }
      if (ids.length === before) break
    }
  }
  return ids
}

export function plan(subject: Subject, mode: Mode, p: FinalsProgress, unit?: Lesson, rng: Rng = Math.random): Round {
  const saved = p.drafts[subject]
  if (mode === 'exam' && saved && saved.answers.length < examSize && saved.ids.length === examSize &&
      saved.ids.every(id => byId.get(id)?.lesson.subject === subject)) return saved
  let ids: string[]
  if (mode === 'review') ids = mistakes(subject, p).slice(0, goal)
  else if (mode === 'lesson' && unit) ids = draw(unit, goal, p, rng, true)
  else {
    const pool = shuffled(curriculum[subject], rng)
    const size = mode === 'exam' ? examSize : pool.length
    ids = pool.flatMap((u, i) => draw(u, Math.floor(size / pool.length) + Number(i < size % pool.length), p, rng))
  }
  return { subject, mode, ids: shuffled(ids, rng), answers: [] }
}

export function settle(p: FinalsProgress, round: Round): { progress: FinalsProgress; rewards: Food[] } {
  const { mode, subject, ids, answers } = round
  const progress = { ...p, drafts: { ...p.drafts } }
  const rewards: Food[] = []
  let start = answers.length - 1
  if (mode === 'exam') {
    // 交卷前只存草稿，不透露對錯，也不改變錯題或發獎勵。
    if (answers.length < examSize) {
      progress.drafts[subject] = round
      return { progress, rewards }
    }
    delete progress.drafts[subject]
    const points = score(round) * (100 / examSize)
    progress.last = { ...p.last, [subject]: points }
    progress.best = { ...p.best, [subject]: Math.max(p.best[subject] ?? 0, points) }
    start = 0
  }
  const solved = new Set(p.solved)
  const missed = new Set(p.missed)
  for (let i = start; i < answers.length; i++) {
    const id = ids[i]
    if (lookup(id).q.answer === answers[i]) {
      solved.add(id)
      missed.delete(id)
    } else {
      missed.delete(id)
      missed.add(id)
    }
  }
  progress.solved = [...solved]
  progress.missed = [...missed]
  for (const u of curriculum[subject]) {
    if (earned(u, p) < goal && earned(u, progress) === goal) rewards.push(u.food)
  }
  return { progress, rewards }
}
