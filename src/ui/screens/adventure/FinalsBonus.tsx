import { useRef, useState, type PointerEvent } from 'react'
import { shuffled } from '../../../learning/rng'
import { playSfx } from '../../../learning/sfx'
import { chinese } from '../../../learning/finals/chinese'
import { writingWords, type WritingWord } from '../../../learning/finals/vocabulary'
import { Art } from '../../components/Art'
import { useLearningSettings } from '../../learningHooks'
import { Companion } from './Companion'

// 手寫只供對照，避免把辨識錯誤算入分數。
const words = chinese.map(unit => writingWords(unit.number))

function WritingGrid({ word, next }: { word: WritingWord; next: () => void }) {
  const { clue, char, sound } = word
  const canvas = useRef<HTMLCanvasElement>(null)
  const pointer = useRef<number | null>(null)
  const [reveal, setReveal] = useState(false)
  function draw(e: PointerEvent<HTMLCanvasElement>, begin: boolean) {
    const el = e.currentTarget
    const ctx = el.getContext('2d')
    if (!ctx) return
    const rect = el.getBoundingClientRect()
    const x = (e.clientX - rect.left) * el.width / rect.width
    const y = (e.clientY - rect.top) * el.height / rect.height
    if (begin) {
      if (pointer.current != null) return
      pointer.current = e.pointerId
      el.setPointerCapture(e.pointerId)
      ctx.beginPath()
      ctx.strokeStyle = '#294968'
      ctx.lineWidth = 11
      ctx.lineCap = ctx.lineJoin = 'round'
      ctx.moveTo(x, y)
    }
    if (pointer.current !== e.pointerId) return
    ctx.lineTo(x, y)
    ctx.stroke()
  }
  return <>
    <h2>{clue}（{sound}）</h2>
    <span>{reveal ? '看看筆畫和位置，和你寫的一樣嗎？' : clue.includes('□□') ? '兩格填相同的字，寫一次就好。' : '看注音，用手指在格子裡寫國字。'}</span>
    {reveal && char === '臺' && <b>課本寫「臺」。</b>}
    <div className="fq-writing">
      <canvas width="500" height="500" ref={canvas} aria-label="手寫格"
        onPointerDown={e => draw(e, true)} onPointerMove={e => draw(e, false)}
        onLostPointerCapture={e => { if (pointer.current === e.pointerId) pointer.current = null }} />
      <div>{reveal ? char : '？'}</div>
    </div>
    <div className="adv-actions">
      <button className="adv-btn" onClick={() => canvas.current?.getContext('2d')?.clearRect(0, 0, 500, 500)}>重寫</button>
      {!reveal ? <button className="adv-btn primary" onClick={() => setReveal(true)}>對答案</button> :
        <button className="adv-btn primary" onClick={next}>下一字</button>}
    </div>
  </>
}

export function Writing() {
  const [unit, setUnit] = useState(0)
  const [index, setIndex] = useState(0)
  const row = words[unit]
  return <section className="fq-paper">
    <nav className="fq-word-nav" aria-label="選擇練字課次">
      {chinese.map((u, i) => <button key={u.id} className={`adv-btn ${unit === i ? 'primary' : ''}`} onClick={() => { setUnit(i); setIndex(0) }}>第 {u.number} 課</button>)}
    </nav>
    <b>{chinese[unit].title} · {index + 1} / {row.length}</b>
    <WritingGrid key={unit + row[index].char} word={row[index]} next={() => {
      if (index + 1 === row.length) setUnit((unit + 1) % words.length)
      setIndex((index + 1) % row.length)
    }} />
  </section>
}

function makePairs() {
  const pairs = new Map<number, string>()
  for (const a of shuffled([2, 5, 4, 8, 3, 6, 9, 7], Math.random)) {
    const b = shuffled([2, 3, 4, 5, 6, 7, 8, 9], Math.random).find(n => !pairs.has(a * n))!
    pairs.set(a * b, `${a} × ${b}`)
    if (pairs.size === 5) break
  }
  return { questions: [...pairs.entries()], answers: shuffled([...pairs.keys()], Math.random) }
}

export function MatchGame() {
  const { soundOn } = useLearningSettings()
  const [board, setBoard] = useState(makePairs)
  const [picked, setPicked] = useState(0)
  const [hint, setHint] = useState('')
  const [won, setWon] = useState<number[]>([])
  const complete = won.length === board.answers.length
  function match(n: number) {
    if (picked === n) {
      setWon([...won, n])
      setPicked(0)
      setHint('')
      playSfx(won.length === 4 ? 'reward' : 'correct', soundOn)
    } else {
      const [a,b] = board.questions.find(([x]) => x === picked)![1].split(' × ').map(Number)
      setHint(`差一點！想想 ${a} × ${b - 1} ＝ ${a * (b - 1)}，再加 ${a}。`)
      playSfx('wrong', soundOn)
    }
  }
  return <section className="fq-paper">
    <h2>幫果園採蘋果 {won.length} / 5</h2>
    {complete ? <>
      <Companion pose="cheer" />
      <b>五顆都採到了！</b>
      <button className="adv-btn primary" onClick={() => { setBoard(makePairs()); setWon([]) }}>再玩一次</button>
    </> : <>
      <span aria-live="polite">{hint || (picked ? '再選右邊的答案。' : '先選左邊的算式，再找右邊的答案。')}</span>
      <div className="fq-pairs">
        <div>{board.questions.map(([n, text]) =>
          <button key={n} className={`adv-btn ${n === picked ? 'primary' : ''}`} aria-pressed={picked === n} disabled={won.includes(n)} onClick={() => { setPicked(n); setHint('') }}>
            {text}{won.includes(n) && ' ＝ ' + n}
          </button>)}</div>
        <div>{board.answers.map(n => <button key={n} className="adv-btn" onClick={() => match(n)} disabled={!picked || won.includes(n)}>
          {won.includes(n) ? <Art name="food-apple" size={46} alt="採到蘋果" /> : n}
        </button>)}</div>
      </div>
    </>}
  </section>
}
