import { shuffled, type Rng } from '../rng'
import { curriculum, lookup, questionGroup, reviewState, solvedCount, type FinalsProgress, type Round } from './round'
import type { Question, Subject } from './question'

import { schedule } from './picnic'

export const groupKey = (q: Question) => lookup(q.id).lesson.id + '/' + questionGroup(q)

// 先穿插不同操作。選擇題多到不能完全錯開時，至少交替不同考法。
function arrange(picked: Question[], rng: Rng, previous?: Question) {
  const pool = shuffled(picked, rng)
  const ids: string[] = []
  while (pool.length) {
    const count = (q: Question) => pool.filter(p => p.kind === q.kind).length
    const cost = (q: Question) => Number(q.kind === previous?.kind) * 100 - count(q) * 2 +
      Number(!!previous && questionGroup(q) === questionGroup(previous))
    pool.sort((a, b) => cost(a) - cost(b))
    previous = pool.shift()!
    ids.push(previous.id)
  }
  return ids
}

function segment(subject: Subject, n: number, p: FinalsProgress, today: string, rng: Rng, previous?: Question): Round {
  const active = new Set(reviewState(subject, p, today).active)
  const solved = new Set(p.solved)
  const units = shuffled(curriculum[subject], rng)
  const ratio = (u: typeof units[number]) => solvedCount(u, p) / u.questions.length
  units.sort((a, b) => ratio(a) - ratio(b))
  const covered = new Set(units.flatMap(u => u.questions.filter(q => solved.has(q.id) || active.has(q.id)).map(groupKey)))
  const rank = (q: Question) => active.has(q.id) ? 0 : solved.has(q.id) ? 3 : covered.has(groupKey(q)) ? 2 : 1
  const queues = units.map(u => shuffled(u.questions, rng))
  const picked: Question[] = []
  const used = new Set<string>()
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10)
  const excluded = new Set(p.picnics?.[yesterday]?.flatMap(r => r.ids.map(id => lookup(id)?.q.passageId)))
  let readings = 0
  const take = (level: number, limit: number, repeat = false) => {
    let changed = true
    while (changed && picked.length < limit) {
      changed = false
      for (const qs of queues) {
        const candidates = qs.filter(q => rank(q) === level && (repeat || !used.has(groupKey(q))) &&
          (!q.passageId || (readings < n / 5 && !excluded.has(q.passageId))))
        const freq = (q: Question) => picked.filter(x => x.kind === q.kind).length
        const q = candidates.sort((a, b) => freq(a) - freq(b))[0]
        if (!q) continue
        picked.push(q)
        used.add(groupKey(q))
        if (q.passageId) {
          readings++
          excluded.add(q.passageId)
        }
        qs.splice(qs.indexOf(q), 1)
        changed = true
        if (picked.length === limit) return
      }
    }
  }
  take(0, n * 0.4)
  for (const repeat of [false, true]) for (const level of [1, 2, 3]) take(level, n, repeat)
  // 若整科幾乎全在錯題中，剩下的格子也得有題目可做。
  take(0, n)
  take(0, n, true)
  return { subject, mode: 'mix', ids: arrange(picked, rng, previous), answers: [] }
}

export function picnicPlan(p: FinalsProgress, today: string, rng: Rng = Math.random): Round[] {
  const { zh, math } = schedule(today)
  const parts: Round[] = []
  if (zh) parts.push(segment('zh', zh, p, today, rng))
  if (math) parts.push(segment('math', math, p, today, rng, zh ? lookup(parts[0].ids.at(-1)!).q : undefined))
  return parts
}
