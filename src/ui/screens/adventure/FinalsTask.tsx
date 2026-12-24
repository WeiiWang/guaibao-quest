import { Fragment, useId, useRef, useState, type PointerEvent } from 'react'
import { shuffled } from '../../../learning/rng'
import { digital } from '../../../learning/finals/math'
import type { CupDiagram, CupSpec, Question } from '../../../learning/finals/question'
import { Art } from '../../components/Art'
import { BackToPassage, ReadAlong } from './Passage'
import { markName, Phrase } from './FinalsText'
import { clockPoint, closestHand, turnHand, type Hand } from './clockHands'
import './finals-diagrams.css'

function Clock({ hour, minute, onTurn }: { hour: number; minute: number; onTurn?: (time: number) => void }) {
  const drag = useRef<{ id: number; hand: Hand; time: number } | null>(null)
  function point(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const scale = 220 / box.width
    return clockPoint((e.clientX - box.left - box.width / 2) * scale, (e.clientY - box.top - box.height / 2) * scale)
  }
  function start(e: PointerEvent<SVGSVGElement>) {
    if (!onTurn || drag.current || e.button !== 0) return
    const { angle, radius } = point(e)
    if (radius < 10 || radius > 109) return
    // 拖出鐘面時，別讓瀏覽器開始反白旁邊的文字。
    e.preventDefault()
    const time = (hour % 12) * 60 + minute
    drag.current = { id: e.pointerId, time, hand: closestHand(time, angle, radius) }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!onTurn || !d || d.id !== e.pointerId) return
    const { angle, radius } = point(e)
    if (radius < 10) return
    d.time = turnHand(d.time, d.hand, angle)
    onTurn(d.time)
  }
  function stop(e: PointerEvent<SVGSVGElement>) {
    if (drag.current?.id === e.pointerId) drag.current = null
  }
  return (
    <svg className="fq-clock" viewBox="-110 -110 220 220" role="img" aria-label="時鐘，短針是藍色，長針是紅色"
      onPointerDown={onTurn && start} onPointerMove={onTurn && move}
      onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
      <circle r="104" fill="#fffef8" stroke="#5aa9ad" strokeWidth="9" />
      {Array.from({ length: 60 }, (_, i) => (
        <path key={i} d={i % 5 ? 'M0 -96v4' : 'M0 -96v9'} transform={`rotate(${i * 6})`} stroke="#604435" strokeWidth={i % 5 ? 1.4 : 3} />
      ))}
      <path d="M0 6V-49" stroke="#25517a" strokeWidth="9" strokeLinecap="round" transform={`rotate(${hour * 30 + minute / 2})`} />
      <path d="M0 8V-87" stroke="#c33f31" strokeWidth="5" strokeLinecap="round" transform={`rotate(${minute * 6})`} />
      {Array.from({ length: 12 }, (_, i) => (
        <text key={i} x={72 * Math.sin(i * Math.PI / 6)} y={-72 * Math.cos(i * Math.PI / 6) + 7} fontWeight="800" fontSize="20" textAnchor="middle" fill="#40322a" stroke="#fffef8" strokeWidth="3" strokeLinejoin="round" paintOrder="stroke">{i || 12}</text>
      ))}
      <circle r="5" fill="#4a3b35" />
    </svg>
  )
}

const cupStroke: Record<NonNullable<CupSpec['tone']>, string> = {
  red: '#d6645a',
  blue: '#4384b8',
  mint: '#3c9a87',
  amber: '#cf8b2c',
}

function CupVessel({ spec, clipId }: { spec: CupSpec; clipId: string }) {
  const shape = spec.shape ?? 'normal'
  const stroke = cupStroke[spec.tone ?? 'blue']
  const fill = Math.max(0, Math.min(1, spec.fill))
  const dims =
    shape === 'wide' ? { path: 'M12 48 Q16 104 34 106 H86 Q104 104 108 48 Z', top: 48, bottom: 106, ticks: [64, 80, 94] } :
    shape === 'tall' ? { path: 'M34 14 L38 106 H82 L86 14 Z', top: 14, bottom: 106, ticks: [38, 60, 82] } :
    shape === 'pitcher' ? { path: 'M24 22 L17 28 L27 36 L30 106 H84 L89 22 Z', top: 22, bottom: 106, ticks: [44, 64, 84] } :
    { path: 'M24 26 L31 106 H89 L96 26 Z', top: 26, bottom: 106, ticks: [46, 66, 86] }
  const waterHeight = fill * (dims.bottom - dims.top - 4)
  const waterY = dims.bottom - waterHeight
  return (
    <svg className="fq-cup-svg" viewBox="0 0 120 116" aria-hidden="true"
      style={{ transformOrigin: 'bottom center', transform: `scale(${spec.size ?? 1})` }}>
      <defs>
        <clipPath id={clipId}>
          <path d={dims.path} />
        </clipPath>
      </defs>
      {shape === 'pitcher' && (
        <path d="M87 38 C108 38 108 84 85 84" fill="none" stroke={stroke} strokeWidth="7" strokeLinecap="round" />
      )}
      <path d={dims.path} fill="#ffffff" fillOpacity="0.88" />
      {fill > 0 && (
        <g clipPath={`url(#${clipId})`}>
          <rect x="6" y={waterY} width="108" height={waterHeight + 8} fill="#7ecdf7" />
          <path d={`M6 ${waterY} Q36 ${waterY - 4} 60 ${waterY} T114 ${waterY}`} fill="none" stroke="#459dd6" strokeWidth="3.2" />
        </g>
      )}
      <path d={dims.path} fill="none" stroke={stroke} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
      {dims.ticks.map(y => (
        <line key={y} x1="48" y1={y} x2="58" y2={y} stroke={stroke} strokeOpacity="0.4" strokeWidth="2.4" strokeLinecap="round" />
      ))}
    </svg>
  )
}

function CupCompare({ diagram }: { diagram: CupDiagram }) {
  const baseId = useId()
  return (
    <div className="fq-cups" role="img" aria-label={`${diagram.caption}：${diagram.cups.map(c => c.label).join('、')}`}>
      <div className="fq-cups-row">
        {diagram.cups.map((spec, i) => (
          <Fragment key={spec.label}>
            {diagram.pour && i === 1 && (
              <span className="fq-cups-pour" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22">
                  <path d="M4 12h14m-5-5 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            )}
            <div className="fq-cup-card">
              <CupVessel spec={spec} clipId={`${baseId}-cup-${i}`} />
              <span className="fq-cup-label">{spec.label}</span>
              {spec.scoops != null && (
                <div className="fq-cup-scoops" aria-hidden="true">
                  {Array.from({ length: spec.scoops }, (_, j) => (
                    <svg key={j} viewBox="0 0 18 20">
                      <path d="M3 4 L5 18 H13 L15 4 Z" fill="#7ecdf7" stroke="#3c83b5" strokeWidth="2" strokeLinejoin="round" />
                    </svg>
                  ))}
                </div>
              )}
            </div>
          </Fragment>
        ))}
      </div>
      <span className="fq-cups-caption">{diagram.caption}</span>
    </div>
  )
}

const scaleArt: Record<string, string> = { 蘋果: 'food-apple', 草莓: 'obj-strawberry', 桃子: 'food-peach', 西瓜: 'food-watermelon', 胡蘿蔔: 'food-carrot' }

export function Diagram({ q }: { q: Question }) {
  if (q.clock) return <Clock hour={q.clock[0]} minute={q.clock[1]} />
  if (q.kind === 'setClock') {
    const [hour, minute] = q.answer.split(':').map(Number)
    return <Clock hour={hour} minute={minute} />
  }
  if (q.cups) return <CupCompare diagram={q.cups} />
  if (q.kind !== 'scale') return null
  return (
    <div className="fq-scale" role="img" aria-label={`左邊是${q.left}，右邊是${q.right}，${['左低右高', '兩邊一樣高', '左高右低'][q.tilt + 1]}`}>
      <svg viewBox="0 0 300 140" aria-hidden>
        <path d="M150 76L121 135H179Z" fill="#458793" />
        <path d="M46 79H254" stroke="#8d5836" strokeWidth="9" strokeLinecap="round" transform={`rotate(${q.tilt * 13} 150 79)`} />
        <circle cx="150" cy="79" r="9" fill="#f8ba36" stroke="#784923" strokeWidth="3"/>
      </svg>
      {[q.left, q.right].map((item, i) => (
        <span key={item} style={{ top: 6 + q.tilt * (i ? 23 : -23) }}><Art name={scaleArt[item]} size={62} /></span>
      ))}
    </div>
  )
}

export const hasDiagram = (q: Question) => !!(q.clock || q.cups || q.kind === 'setClock' || q.kind === 'scale')

/** 選項大約佔幾個國字寬，數字和冒號算半個字。 */
const widthOf = (text: string) => [...text].reduce((n, c) => n + (c < '\u0100' ? .6 : 1), 0)

function optionsFor(q: Question) {
  if (q.kind === 'pick') return shuffled(q.options, Math.random)
  if (q.kind === 'scale') return [q.left, '一樣重', q.right]
  if (q.kind !== 'order') return []
  const parts = shuffled(q.parts, Math.random)
  if (parts.join('') === q.answer) parts.reverse()
  return parts
}

interface Props {
  q: Question
  busy: boolean
  label: string
  submit: (answer: string) => void
  /** 選了或打了什麼，題目裡的空格要跟著填 */
  onDraft?: (answer: string) => void
}

export function FinalsTask({ q, busy, label, submit, onDraft }: Props) {
  const [options] = useState(() => optionsFor(q))
  const [picked, setPicked] = useState('')
  const choose = (text: string) => { setPicked(text); onDraft?.(text) }
  const [sentence, setSentence] = useState<string[]>([])
  // 以 12 小時為一圈，長針跨過 12 時短針也要一起前進或後退。
  const [position, setPosition] = useState<number | null>(null)
  const time = position ?? 0
  const shift = (delta: number) => setPosition(t => ((t ?? 0) + delta + 720) % 720)
  const hour = Math.floor(time / 60) || 12
  const minute = time % 60
  const answer = q.kind === 'setClock' ? digital(hour, minute) : q.kind === 'order' ? sentence.join('') : picked
  const ready = (q.kind !== 'setClock' || position !== null) && answer && (q.kind !== 'order' || sentence.length === options.length)
  const widest = Math.max(0, ...options.map(widthOf))
  return (
    <>
      <div aria-busy={busy} className={`fq-work ${q.clock || q.cups ? 'has-side' : ''}`}>
        {q.kind !== 'setClock' && <Diagram q={q} />}
        {q.kind === 'setClock' ? (
          <div className="fq-adjust">
            <Clock hour={hour} minute={minute} onTurn={busy ? undefined : setPosition} />
            <div>
              <b>短針</b>
              <button disabled={busy} onClick={() => shift(-60)}>退 1 時</button>
              <button disabled={busy} onClick={() => shift(60)}>進 1 時</button>
              <b>長針</b>
              <button disabled={busy} onClick={() => shift(-5)}>退 5 分</button>
              <button disabled={busy} onClick={() => shift(5)}>進 5 分</button>
            </div>
          </div>
        ) : q.kind === 'number' ? (
          <div className="fq-numbers">
            <output aria-label="我的答案">{picked || '？'}</output>
            <div>
              {'1234567890'.split('').map(n => (
                <button key={n} disabled={busy} onClick={() => choose(picked === '0' ? n : (picked + n).slice(0, 2))}>{n}</button>
              ))}
            </div>
            <button disabled={busy || !picked} onClick={() => choose(picked.slice(0, -1))}>擦掉</button>
          </div>
        ) : q.kind === 'order' ? (
          <div className="fq-order" data-long={q.answer.length > 16 || undefined}>
            <output className={sentence.length ? 'fq-order-tray' : undefined}>
              {sentence.length ? sentence.map((part, i) => (
                <button
                  key={part}
                  type="button"
                  className="fq-order-chip"
                  disabled={busy}
                  aria-label={`退回「${part}」`}
                  title="點一下退回這張字卡"
                  onClick={() => setSentence(prev => prev.filter((_, idx) => idx !== i))}
                >
                  <span><Phrase text={part} /></span>
                  <svg className="fq-order-chip-x" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M4.5 4.5 11.5 11.5M11.5 4.5 4.5 11.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  </svg>
                </button>
              )) : '照順序點下面的字卡'}
            </output>
            <div>{options.map(part => <button key={part} data-placed={sentence.includes(part)} disabled={busy || sentence.includes(part)} onClick={() => setSentence([...sentence, part])}><Phrase text={part} /></button>)}</div>
          </div>
        ) : (
          <div className={q.passageId ? 'fq-options fr-choices' + (widest <= 4 ? ' fr-short' : '') : `fq-options ${options.length && options.every(x => /^[^\p{L}\p{N}]$/u.test(x)) ? 'is-short is-marks' : options.some(x => x.length > 7) ? 'is-long' : widest < 3.3 ? 'is-short' : ''}`}>
            {options.map(opt => (
              <button key={opt} disabled={busy} aria-label={q.passageId ? opt : markName(opt)} aria-pressed={picked === opt} onClick={() => choose(opt)}>{q.passageId ? <ReadAlong text={opt} /> : <Phrase text={opt} />}</button>
            ))}
          </div>
        )}
        {q.kind === 'setClock' && <span className="fq-hint">用手指轉動指針，或按按鈕。</span>}
      </div>
      <div className="fq-foot">
        {q.passageId && <BackToPassage />}
        {q.kind === 'order' && <button className="fq-undo" disabled={busy || !sentence.length} onClick={() => setSentence(sentence.slice(0, -1))}>退一張</button>}
        <button className="adv-btn primary fq-send" disabled={!ready || busy} onClick={() => submit(answer)} data-testid="finals-submit">{label}</button>
      </div>
    </>
  )
}
