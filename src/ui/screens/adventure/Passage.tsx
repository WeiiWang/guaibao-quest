import type { ReactNode } from 'react'
import type { Question } from '../../../learning/finals/question'
import { evidenceRanges, stories } from '../../../learning/finals/reading'
import { words } from './lineBreaks'
import './passage.css'

// 依這批短文的用法標音。例如「背包」和「背不動」都讀一聲。
const sounds: Record<string, string> = {
  乖: 'ㄍㄨㄞ', 寶: 'ㄅㄠˇ', 領: 'ㄌㄧㄥˇ', 補: 'ㄅㄨˇ', 縫: 'ㄈㄥˊ', 破: 'ㄆㄛˋ',
  久: 'ㄐㄧㄡˇ', 些: 'ㄒㄧㄝ', 睛: 'ㄐㄧㄥ', 背: 'ㄅㄟ', 飲: 'ㄧㄣˇ', 那: 'ㄋㄚˋ', 留: 'ㄌㄧㄡˊ',
  刷: 'ㄕㄨㄚ', 牙: 'ㄧㄚˊ', 澆: 'ㄐㄧㄠ', 院: 'ㄩㄢˋ', 需: 'ㄒㄩ', 山: 'ㄕㄢ', 坡: 'ㄆㄛ',
  累: 'ㄌㄟˋ', 滾: 'ㄍㄨㄣˇ', 猴: 'ㄏㄡˊ', 摸: 'ㄇㄛ', 已: 'ㄧˇ', 鴨: 'ㄧㄚ', 謝: 'ㄒㄧㄝˋ',
  另: 'ㄌㄧㄥˋ', 老: 'ㄌㄠˇ', 師: 'ㄕ', 窗: 'ㄔㄨㄤ', 敲: 'ㄑㄧㄠ', 戶: 'ㄏㄨˋ', 唱: 'ㄔㄤˋ',
  端: 'ㄉㄨㄢ', 殼: 'ㄎㄜˊ', 灘: 'ㄊㄢ', 撿: 'ㄐㄧㄢˇ', 縮: 'ㄙㄨㄛ', 餓: 'ㄜˋ', 種: 'ㄓㄨㄥˋ',
  霧: 'ㄨˋ', 係: 'ㄒㄧˋ', 毯: 'ㄊㄢˇ', 越: 'ㄩㄝˋ', 躺: 'ㄊㄤˇ',
}

export function soundAt(text: string, i: number) {
  if (text[i] === '謝' && text[i - 1] === '謝') return '˙ㄒㄧㄝ'
  return sounds[text[i]]
}

// 聲調獨立畫線，避免不同字型的聲調字寬、留白和粗細影響辨識。
const tonePaths: Record<string, string> = {
  'ˊ': 'M2 8L10 2',
  'ˇ': 'M1.5 2L6 8L10.5 2',
  'ˋ': 'M2 2L10 8',
}

function Zhuyin({ sound }: { sound: string }) {
  const tone = sound.match(/[ˋˊˇ˙]/)?.[0] ?? ''
  return <i aria-hidden data-sound={sound} data-letters={sound.replace(tone, '')} data-tone={tone}>
    {tonePaths[tone] && <svg viewBox="0 0 12 10" focusable="false">
      <path d={tonePaths[tone]} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>}
  </i>
}

// 保持原文可讀、可報讀，旁注不混進選項和儲存的答案。
export function ReadAlong({ text, evidence }: { text: string; evidence?: string }) {
  const ranges = evidence ? evidenceRanges(text, evidence) : []
  let offset = 0
  return <>{words(text).map(word => {
    const start = offset
    offset += word.length
    // 先斷詞，再標亮。引文到逗號前結束時，逗號仍跟著前一個字。
    const pieces: ReactNode[] = []
    for (let i = start; i < offset;) {
      const part = ranges.find(r => r.to > i)
      const lit = part && part.from <= i
      const end = part ? Math.min(offset, lit ? part.to : part.from) : offset
      const chars = [...text.slice(i, end)].map((char, j) => {
        const sound = soundAt(text, i + j)
        if (!sound) return char
        return <span className="fr-char" key={i+j}>{char}<Zhuyin sound={sound} /></span>
      })
      pieces.push(lit ? <mark key={i}>{chars}</mark> : chars)
      i = end
    }
    return <span key={start} className="fr-word">{pieces}</span>
  })}</>
}

function jump(el: HTMLElement | null) {
  if (!el) return
  el.focus({ preventScroll: true })
  el.scrollIntoView({ block: 'start' })
}

export function BackToPassage() {
  return <button className="adv-btn fr-link" onClick={e =>
    jump(e.currentTarget.closest('.fq-quiz')?.querySelector('.fr-page') ?? null)}>再看短文</button>
}

export function Passage({ q, reveal, children, jumpToQuestion }: {
  q: Question; reveal: boolean; children?: ReactNode; jumpToQuestion?: boolean
}) {
  if (!q.passageId) return null
  const { title, passage } = stories[q.passageId]
  return <section className="fr-page" tabIndex={-1} aria-label={title}>
    <div className="fr-heading">
      <svg viewBox="0 0 32 28" aria-hidden width="28" height="26">
        <path fill="#ffde82" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" d="M2 4Q9 1 16 6Q23 1 30 4V24Q23 21 16 26Q9 21 2 24Z M16 6V26"/>
        <path stroke="currentColor" strokeLinecap="round" strokeWidth="2" d="M6 9l5 1m-5 4 5 1m10-5 5-1m-5 6 5-1"/>
      </svg>
      <h3><ReadAlong text={title} /></h3>
      {jumpToQuestion && <button className="adv-btn fr-link" onClick={e => {
        const quiz = e.currentTarget.closest('.fq-quiz')!
        jump(quiz.querySelector('.fq-ask'))
        quiz.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
      }}>{reveal ? '看解法' : '看題目'}</button>}
    </div>
    <p><ReadAlong text={passage} evidence={reveal ? q.evidence : undefined} /></p>
    {children}
  </section>
}

export function explanationText(q: Question, answer?: string) {
  return (answer && q.whyWrong && Object.hasOwn(q.whyWrong, answer) ? q.whyWrong[answer] ?? '' : '') + q.why
}
