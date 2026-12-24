import type { FOOD_IDS } from '../../domain/constants'

export type Subject = 'zh' | 'math'
export type Food = (typeof FOOD_IDS)[number]

export type CupSpec = {
  label: string
  /** 0..1 水位比例 */
  fill: number
  size?: number
  shape?: 'normal' | 'wide' | 'tall' | 'pitcher'
  tone?: 'red' | 'blue' | 'mint' | 'amber'
  scoops?: number
}

export type CupDiagram = {
  caption: string
  pour?: boolean
  cups: CupSpec[]
}

export type Task = {
  /** 「□」是空格，畫面上會換成填空格子（見 FinalsText 的 Blank） */
  prompt: string
  answer: string
  why: string
  /** 空格裡那個字的注音，直接寫在格子裡 */
  sound?: string
  /** 改錯字題的正確寫法。answer 是孩子要找出的錯字。 */
  correction?: string
  group?: string
  passageId?: string
  evidence?: string
  whyWrong?: Partial<Record<string, string>>
  clock?: [hour: number, minute: number]
  cups?: CupDiagram
} & (
  | { kind: 'pick'; options: string[] }
  | { kind: 'order'; parts: string[] }
  | { kind: 'number' }
  | { kind: 'setClock' }
  | { kind: 'scale'; left: string; right: string; tilt: -1 | 0 | 1 }
)

export type Question = Task & { id: string }
export interface Lesson {
  id: string
  subject: Subject
  number: number
  title: string
  food: Food
  questions: Question[]
}

// 進度和錯題都用題號，既有關卡加題時只往後加，換題則另給新編號。
export function lesson(subject: Subject, number: number, title: string, food: Food, tasks: Task[]): Lesson {
  const id = subject + number
  return { id, subject, number, title, food, questions: tasks.map((t, i) => ({ ...t, id: id + '-' + (i + 1) })) }
}

export function pick(prompt: string, answer: string, b: string, c: string, why: string): Task {
  return { kind: 'pick', prompt, answer, options: [answer, b, c], why }
}

export function order(prompt: string, parts: string[], why: string): Task {
  return { kind: 'order', prompt, parts, answer: parts.join(''), why }
}

export function numeric(prompt: string, answer: number, why: string): Task {
  return { kind: 'number', prompt, answer: String(answer), why }
}
