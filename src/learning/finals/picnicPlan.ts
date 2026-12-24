import { shuffled, type Rng } from '../rng'
import { curriculum, lookup, questionGroup, reviewState, solvedCount, type FinalsProgress, type Round } from './round'
import type { Question, Subject } from './question'

import { exams, schedule } from './picnic'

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

const special = (q: Question) => q.kind === 'order' || !!q.passageId

function swap(ids: string[], a: number, b: number) {
  const temp = ids[a]
  ids[a] = ids[b]
  ids[b] = temp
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
  const available = (q: Question) => !q.passageId || (readings < n / 5 && !excluded.has(q.passageId))
  const pick = (q: Question, qs: Question[]) => {
    picked.push(q)
    used.add(groupKey(q))
    if (q.passageId) {
      readings++
      excluded.add(q.passageId)
    }
    qs.splice(qs.indexOf(q), 1)
  }
  const take = (level: number, limit: number, repeat = false) => {
    let changed = true
    while (changed && picked.length < limit) {
      changed = false
      for (const qs of queues) {
        const candidates = qs.filter(q => rank(q) === level && (repeat || !used.has(groupKey(q))) &&
          available(q) && (subject !== 'zh' || level === 0 || repeat || !special(q)))
        const freq = (q: Question) => picked.filter(x => x.kind === q.kind).length
        const q = candidates.sort((a, b) => freq(a) - freq(b))[0]
        if (!q) continue
        pick(q, qs)
        changed = true
        if (picked.length === limit) return
      }
    }
  }
  take(0, n * 0.4)
  // 先排錯題。每五題留一格給排句或閱讀，隔天換一種，考前十題各一。
  if (subject === 'zh') {
    const daysLeft = (Date.parse(exams.zh) - Date.parse(today)) / 86400000
    const kinds = n === 10 ? ['order', 'reading'] : [daysLeft % 2 === 0 ? 'order' : 'reading']
    for (const kind of kinds) {
      const scheduled = picked.some(q => questionGroup(q) === kind)
      const candidates = queues.flat().filter(q => special(q) && available(q) && !used.has(groupKey(q)) && !active.has(q.id))
      // 同一類先顧還沒練過的課。已有錯題要重練時，不額外補答對過的題。
      const cost = (q: Question) => Number(solved.has(q.id)) * 4 + Number(questionGroup(q) !== kind) * 2 + Number(covered.has(groupKey(q)))
      const q = candidates.sort((a, b) => cost(a) - cost(b))[0]
      if (scheduled && (!q || questionGroup(q) !== kind || covered.has(groupKey(q)))) continue
      if (q && (!solved.has(q.id) || picked.filter(special).length < n / 5)) pick(q, queues.find(qs => qs.includes(q))!)
    }
    // 優先補還沒選到的課，避免預留的一題擠走其他課。
    const represented = new Set(picked.map(q => lookup(q.id).lesson.id))
    const seen = ([q]: Question[]) => Number(represented.has(lookup(q.id).lesson.id))
    queues.sort((a, b) => seen(a) - seen(b))
  }
  for (const repeat of [false, true]) for (const level of [1, 2, 3]) take(level, n, repeat)
  // 若整科幾乎全在錯題中，剩下的格子也得有題目可做。
  take(0, n)
  take(0, n, true)
  const ids = arrange(picked, rng, previous)
  // 單一排句原本總落在第二題，輪替起點讓孩子不會天天在同一格遇到它。
  if (subject === 'zh') ids.push(...ids.splice(0, Date.parse(today) / 86400000 % n))
  if (subject === 'zh' && n === 10) {
    const indexes = ids.flatMap((id, i) => special(lookup(id).q) ? [i] : [])
    if (indexes.length >= 2 && indexes.at(-1)! < 5) swap(ids, indexes.at(-1)!, 7)
    if (indexes.length >= 2 && indexes[0] >= 5) swap(ids, indexes[0], 2)
  }
  return { runId: 'picnic-' + today, subject, mode: 'mix', ids, answers: [] }
}

export function picnicPlan(p: FinalsProgress, today: string, rng: Rng = Math.random): Round[] {
  const { zh, math } = schedule(today)
  const parts: Round[] = []
  if (zh) parts.push(segment('zh', zh, p, today, rng))
  if (math) parts.push(segment('math', math, p, today, rng, zh ? lookup(parts[0].ids.at(-1)!).q : undefined))
  return parts
}
