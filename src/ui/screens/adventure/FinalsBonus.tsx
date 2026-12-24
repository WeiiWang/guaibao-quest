import { useRef, useState, type PointerEvent } from 'react'
import { shuffled } from '../../../learning/rng'
import { playSfx } from '../../../learning/sfx'
import { chinese } from '../../../learning/finals/chinese'
import { practiceWords, writingStart, type PracticeWord } from '../../../learning/finals/writing'
import type { FinalsProgress } from '../../../learning/finals/round'
import { saveWriting } from '../../../db/finals'
import { useToast } from '../../hooks'
import { Art } from '../../components/Art'
import { useLearningSettings } from '../../learningHooks'
import { Companion } from './Companion'
import { Phrase } from './FinalsText'

// 手寫只供對照，避免把辨識錯誤算入分數。
function WritingGrid({ word, busy, mark }: { word: PracticeWord; busy: boolean; mark: (correct: boolean) => void }) {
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
    <h2><Phrase text={clue} fill={{ sound, text: reveal ? char : undefined, right: reveal }} /></h2>
    <span className="fq-hint">{reveal ? '看看筆畫和位置，和你寫的一樣嗎？' : clue.includes('□□') ? '兩格填相同的字，寫一次就好。' : '看注音，用手指在格子裡寫國字。'}</span>
    {reveal && char === '臺' && <b>課本寫「臺」。</b>}
    {reveal && char === '牠' && <b>動物用「牠」。</b>}
    <div className={`fq-writing ${reveal ? '' : 'is-blank'}`}>
      <canvas width="500" height="500" ref={canvas} aria-label="手寫格"
        onPointerDown={e => draw(e, true)} onPointerMove={e => draw(e, false)}
        onLostPointerCapture={e => { if (pointer.current === e.pointerId) pointer.current = null }} />
      <div>{reveal ? char : '？'}</div>
    </div>
    <div className="adv-actions">
      {!reveal ? <>
        <button className="adv-btn" onClick={() => canvas.current?.getContext('2d')?.clearRect(0, 0, 500, 500)}>重寫</button>
        <button className="adv-btn primary" onClick={() => setReveal(true)}>對答案</button>
      </> : <>
        <button className="adv-btn" disabled={busy} onClick={() => mark(false)}>還要練</button>
        <button className="adv-btn primary" disabled={busy} onClick={() => mark(true)}>我寫對了</button>
      </>}
    </div>
  </>
}

export function Writing({ progress }: { progress: FinalsProgress }) {
  const [word, setWord] = useState(() => writingStart(progress))
  const [retry, setRetry] = useState(false)
  const [turn, setTurn] = useState(0)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const status = progress.writing ?? {}
  const retries = practiceWords.filter(w => status[w.char] === 'retry')
  const complete = practiceWords.every(w => status[w.char] === 'correct')

  async function mark(correct: boolean) {
    if (busy) return
    setBusy(true)
    try {
      const saved = await saveWriting(word.char, correct, retry)
      const again = retry && practiceWords.some(w => saved.writing?.[w.char] === 'retry')
      if (retry && !again) toast('還要練的字都寫對了！', 'info')
      setRetry(again)
      setWord(writingStart(saved, again))
      setTurn(t => t + 1)
    } catch {
      toast('沒有存好，請再按一次。', 'warn')
    } finally {
      setBusy(false)
    }
  }

  return <section className="fq-paper fq-practice">
    <nav className="fq-word-nav" aria-label="選擇練字課次">
      {chinese.map(u => {
        const row = practiceWords.filter(w => w.unit === u)
        const count = row.filter(w => status[w.char] === 'correct').length
        return <button key={u.id} className={`adv-btn ${word.unit === u ? 'primary' : ''}`}
          aria-label={`第 ${u.number} 課`} aria-pressed={word.unit === u}
          disabled={busy || (retry && !row.some(w => status[w.char] === 'retry'))}
          onClick={() => setWord(writingStart(progress, retry, u.number))}>
          第 {u.number} 課<small>寫對 {count}／{row.length}</small>
        </button>
      })}
    </nav>
    <div className="fq-bar">
      <b>{complete ? '全部寫對了！可以再練一次' : word.unit.title} · {word.review ? '複習字' : '習寫字'}</b>
      <button className={`adv-btn fq-filter ${retry || retries.length ? '' : 'is-empty'}`} disabled={busy || (!retry && !retries.length)} aria-pressed={retry}
        onClick={() => { setWord(writingStart(progress, !retry)); setRetry(!retry); setTurn(t => t + 1) }}>
        {retry ? '回到全部練字' : `只練「還要練」的字（${retries.length}）`}
      </button>
    </div>
    <WritingGrid key={word.char + turn} word={word} busy={busy} mark={mark} />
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
  const [picked, setPicked] = useState<{ side: 'left' | 'right'; value: number } | null>(null)
  const [hint, setHint] = useState('')
  const [won, setWon] = useState<number[]>([])
  const complete = won.length === board.answers.length
  function match(side: 'left' | 'right', n: number) {
    if (!picked || picked.side === side) {
      setPicked(picked?.value === n ? null : { side, value: n })
      setHint('')
      return
    }
    if (picked.value === n) {
      setWon([...won, n])
      setPicked(null)
      setHint('')
      playSfx(won.length === 4 ? 'reward' : 'correct', soundOn)
    } else {
      const expression = side === 'left' ? n : picked.value
      const [a,b] = board.questions.find(([x]) => x === expression)![1].split(' × ').map(Number)
      setHint(`差一點！想想 ${a} × ${b - 1} ＝ ${a * (b - 1)}，再加 ${a}。`)
      playSfx('wrong', soundOn)
    }
  }
  return <section className="fq-paper fq-match">
    <h2>幫果園採蘋果 {won.length} / 5</h2>
    {complete ? <>
      <Companion pose="cheer" />
      <b>五顆都採到了！</b>
      <button className="adv-btn primary" onClick={() => { setBoard(makePairs()); setWon([]) }}>再玩一次</button>
    </> : <>
      <span className="fq-hint" aria-live="polite">{hint || (!picked ? '把算式和答案配成一對。先點哪邊都可以。' : picked.side === 'left' ? '再選右邊的答案。' : '再選左邊的算式。')}</span>
      <div className="fq-pairs">
        <div>{board.questions.map(([n, text]) =>
          <button key={n} className="adv-btn" aria-pressed={picked?.side === 'left' && picked.value === n} disabled={won.includes(n)} onClick={() => match('left', n)}>
            {text}{won.includes(n) && ' ＝ ' + n}
          </button>)}</div>
        <div>{board.answers.map(n => <button key={n} className="adv-btn" aria-pressed={picked?.side === 'right' && picked.value === n} onClick={() => match('right', n)} disabled={won.includes(n)}>
          {won.includes(n) ? <Art name="food-apple" size={46} alt="採到蘋果" /> : n}
        </button>)}</div>
      </div>
    </>}
  </section>
}
