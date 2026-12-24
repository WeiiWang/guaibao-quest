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
  /** 新回合才產生。重送同一題、續考時沿用。 */
  runId?: string
  subject: Subject
  mode: Mode
  ids: string[]
  answers: string[]
  /** 考卷中每個答案的本地作答日，舊草稿可省略。 */
  answeredOn?: string[]
}
export interface FinalsProgress {
  picnics?: Record<string, Round[]>
  lights?: string[]
  hasAnswered?: boolean
  mistakes?: Record<string, { count: number; last: string; attempts: string[] }>
  solved: string[]
  missed: string[]
  /** 錯題第一次改對的本地日期，日期過後才可複驗。 */
  correctedOn?: Record<string, string>
  writing?: Record<string, 'correct' | 'retry'>
  writingNext?: string
  best: Partial<Record<Subject, number>>
  last?: Partial<Record<Subject, number>>
  drafts: Partial<Record<Subject, Round>>
}
export const emptyProgress = (): FinalsProgress => ({ solved: [], missed: [], best: {}, drafts: {} })
export const solvedCount = (lesson: Lesson, p: FinalsProgress) =>
  lesson.questions.filter(q => p.solved.includes(q.id)).length
export const earned = (lesson: Lesson, p: FinalsProgress) => Math.min(goal, solvedCount(lesson, p))
// 到期的複驗題和待訂正題合併。尚未到期的只計入等待數。
export function reviewState(subject: Subject, p: FinalsProgress, today: string) {
  const active = new Set(p.missed.filter(id => byId.get(id)?.lesson.subject === subject))
  const waiting: string[] = []
  for (const [id, date] of Object.entries(p.correctedOn ?? {})) {
    if (byId.get(id)?.lesson.subject !== subject || active.has(id)) continue
    if (date < today) active.add(id)
    else waiting.push(id)
  }
  return { active: [...active], waiting }
}

export function score(round: Round) {
  return round.answers.filter((a, i) => lookup(round.ids[i]).q.answer === a).length
}

export const questionGroup = (q: Question) =>
  q.group ?? (q.clock ? 'clock' : /[ㄅ-ㄩ]/.test(q.answer) ? 'sound' : q.kind)

function groupQueues(questions: Question[], rng: Rng, unit?: Lesson, paired = false) {
  const groups = new Map<string, Question[]>()
  for (const q of questions) {
    const category = questionGroup(q)
    const list = groups.get(category) ?? []
    list.push(q)
    groups.set(category, list)
  }
  const queues = shuffled([...groups.values()], rng).map(qs => shuffled(qs, rng))
  // 同等優先時，國語每五組保留選字、讀音，時間每四組保留讀鐘、撥鐘。
  // 其餘組仍參與錯題和未答對題的優先排序。錯題再戰不預留題型。
  if (unit?.subject !== 'zh' && unit?.id !== 'math8') return queues
  const chinese = unit.subject === 'zh'
  const reserved = ([q]: Question[]) => chinese ? q.group?.startsWith('vocabulary-') : q.clock || q.kind === 'setClock'
  const others = queues.filter(qs => !reserved(qs))
  // 閱讀題組已用兩格，剩下兩格從兩組生字與一組其他題型輪抽。
  const slots = paired ? 1 : chinese ? 3 : 2
  return [...shuffled([...queues.filter(reserved), ...others.slice(0, slots)], rng), ...others.slice(slots)]
}

// 每一份試卷涵蓋每一課。課內按題型輪流抽，避免只考同一組乘法或只考讀鐘。
function draw(queues: Question[][], n: number, priority: (q: Question) => number): string[] {
  for (const queue of queues) queue.sort((a, b) => priority(a) - priority(b))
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

// 9bdf42a 的草稿沒有逐題日期。只在續考時轉換已填的舊正解，讓計分、訂正與錯題共用同一份答案。
const legacyAnswers = new Map([
  ['zh7-12', '騙子說要做新衣。國王穿上看不見的新衣。小孩說出真話。'],
  ['math6-13', '46－17＋8'],
  ['math6-15', '39＋11＋15'],
  ['math6-16', '57－18－12'],
])

function resumeExam(saved: Round): Round {
  if (saved.answeredOn !== undefined) return saved
  const answers = saved.answers.map((answer, i) => {
    const id = saved.ids[i]
    return legacyAnswers.get(id) === answer ? lookup(id).q.answer : answer
  })
  return { ...saved, answers }
}

// 同篇的解說可能提示另一題。練習一次只問其中一題，錯題再戰也適用。
export function separateReadings(ids: string[]) {
  const used = new Set<string>()
  return ids.filter(id => {
    const key = lookup(id).q.passageId
    if (!key) return true
    if (used.has(key)) return false
    used.add(key)
    return true
  })
}

export function plan(subject: Subject, mode: Mode, p: FinalsProgress, today: string, unit?: Lesson, rng: Rng = Math.random): Round {
  const saved = p.drafts[subject]
  if (mode === 'exam' && saved && saved.answers.length < examSize && saved.ids.length === examSize &&
      saved.ids.every(id => byId.get(id)?.lesson.subject === subject)) return resumeExam(saved)
  // 和抽題的亂數分開，非 HTTPS 的區網也可用。
  const runId = crypto.getRandomValues(new Uint32Array(3)).join('-')
  const active = new Set(reviewState(subject, p, today).active)
  // 單課優先補錯題，綜合與考卷將它們和沒答對過的題目放在同一層。
  const priority = (q: Question) => {
    if (active.has(q.id)) return mode === 'lesson' ? 0 : 1
    return p.solved.includes(q.id) ? 2 : 1
  }
  let allowReading = mode !== 'exam'
  const fromUnit = (u: Lesson, n: number, paired = false) => {
    const questions = u.questions.filter(q => allowReading || !q.passageId)
    const queues = groupQueues(questions, rng, u, paired)
    // 單課和綜合整回合最多一篇，保留閱讀組中最需要練習的一題。
    for (const qs of queues) {
      if (qs[0].passageId) qs.sort((a, b) => priority(a) - priority(b)).splice(1)
    }
    const picked = draw(queues, n, priority)
    if (picked.some(id => lookup(id).q.passageId)) allowReading = false
    return picked
  }
  let ids: string[]
  if (mode === 'review') {
    const missed = separateReadings(shuffled([...active], rng)).map(id => lookup(id).q)
    ids = draw(groupQueues(missed, rng), Math.min(goal, missed.length), priority)
  } else if (mode === 'lesson' && unit) ids = fromUnit(unit, goal)
  else {
    const pool = shuffled(curriculum[subject], rng)
    if (mode === 'exam' && subject === 'zh') {
      // 兩個四題課次中選一篇，整組洗牌，存檔仍是逐題題號。
      const pairs = pool.slice(0, 2).flatMap(u => {
        const reading = u.questions.filter(q => q.passageId)
        return [...new Set(reading.map(q => q.passageId))].map(key => {
          const pair = reading.filter(q => q.passageId === key)
          return { u, pair, rank: pair.reduce((sum, q) => sum + priority(q), 0) }
        })
      })
      const { u: paired, pair } = shuffled(pairs, rng).sort((a, b) => a.rank - b.rank)[0]
      const singles = pool.flatMap((u, i) => fromUnit(u, u === paired ? 2 : i < 2 ? 4 : 3, u === paired))
      const blocks = [...singles.map(id => [id]), pair.map(q => q.id)]
      return { runId, subject, mode, ids: shuffled(blocks, rng).flat(), answers: [] }
    }
    const size = mode === 'exam' ? examSize : pool.length
    ids = pool.flatMap((u, i) => fromUnit(u, Math.floor(size / pool.length) + Number(i < size % pool.length)))
  }
  return { runId, subject, mode, ids: shuffled(ids, rng), answers: [] }
}

export function frequentMistakes(p: FinalsProgress) {
  const pending = new Set([...p.missed, ...Object.keys(p.correctedOn ?? {})])
  return Object.entries(p.mistakes ?? {})
    .filter(([id, m]) => m.count >= 2 && pending.has(id) && byId.has(id))
    .reverse().sort(([, a], [, b]) => b.last.localeCompare(a.last))
    .slice(0, 5).map(([id, m]) => ({ ...lookup(id), count: m.count, last: m.last }))
}

export function settle(p: FinalsProgress, round: Round, today: string): { progress: FinalsProgress; rewards: Food[] } {
  const { mode, subject, ids, answers } = round
  const progress = { ...p, drafts: { ...p.drafts } }
  const rewards: Food[] = []
  let start = answers.length - 1
  const dates: string[] = []
  if (mode === 'exam') {
    const saved = p.drafts[subject]
    const samePaper = saved?.ids.every((id, i) => id === ids[i])
    for (let i = 0; i < answers.length; i++) {
      // 舊版無日期的草稿不能當成隔天重新作答。
      const prior = samePaper && saved && i < saved.answers.length
        ? saved.answeredOn?.[i] ?? p.correctedOn?.[ids[i]] : undefined
      dates.push(round.answeredOn?.[i] ?? prior ?? today)
    }
    // 交卷前只存草稿，不透露對錯，也不改變錯題或發獎勵。
    if (answers.length < examSize) {
      progress.drafts[subject] = { ...round, answeredOn: dates }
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
  const corrected = { ...p.correctedOn }
  // 舊考卷沒有回合識別碼，續考時以原來的題序辨認同一份。
  const runId = round.runId ?? mode + ':' + ids.join(',')
  for (let i = start; i < answers.length; i++) {
    const id = ids[i]
    if (lookup(id).q.answer === answers[i]) {
      solved.add(id)
      const day = dates[i] ?? today
      if (missed.delete(id)) corrected[id] = day
      else if (corrected[id] && corrected[id] < day) delete corrected[id]
    } else {
      const key = runId + '/' + i
      const old = progress.mistakes?.[id]
      if (old?.attempts.includes(key)) continue
      const day = dates[i] ?? today
      if (progress.mistakes === p.mistakes) progress.mistakes = { ...p.mistakes }
      const records = progress.mistakes!
      // 同日的紀錄依最後一次作答順序顯示，不存孩子選的答案。
      delete records[id]
      records[id] = {
        count: (old?.count ?? 0) + 1,
        last: old && old.last > day ? old.last : day,
        attempts: [...(old?.attempts ?? []), key],
      }
      delete corrected[id]
      missed.delete(id)
      missed.add(id)
    }
  }
  progress.correctedOn = corrected
  progress.solved = [...solved]
  progress.missed = [...missed]
  for (const u of curriculum[subject]) {
    if (earned(u, p) < goal && earned(u, progress) === goal) rewards.push(u.food)
  }
  return { progress, rewards }
}
