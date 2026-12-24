import { MoreBelow } from './MoreBelow'
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../../db/db'
import { repo } from '../../../db/repo'
import { now } from '../../../domain/clock'
import { currentPart, examLabel, exams } from '../../../learning/finals/picnic'
import { Lamp, PicnicCard } from './Picnic'
import { openPicnic, saveFinals } from '../../../db/finals'
import { localDateStr } from '../../../domain/date'
import { SHOP_ITEMS } from '../../../domain/constants'
import { curriculum, emptyProgress, examSize, goal, lessons, lookup, reviewState, plan, separateReadings, score, type FinalsProgress, type Mode, type Round } from '../../../learning/finals/round'
import type { Food, Lesson, Question, Subject } from '../../../learning/finals/question'
import { doneLine, FINALE, finalePages, INTRO_ID, introPages, introSkipped, newlyDone, pagesBeforeRound, stopsDone } from '../../../learning/finals/journey'
import { cancelSpeech, say, sayText } from '../../../learning/speech'
import { playSfx } from '../../../learning/sfx'
import { Art } from '../../components/Art'
import { ScreenHeader } from '../../components/Header'
import { Loading } from '../../components/Loading'
import { useLearningSettings } from '../../learningHooks'
import { useNow, useToast } from '../../hooks'
import { storyOn } from '../../feelFlags'
import type { PlayPages } from '../story/useStoryDirector'
import { useSpeciesName } from '../../species'
import { Companion } from './Companion'
import { Diagram, FinalsTask, hasDiagram } from './FinalsTask'
import { answerText, AnswerValue, markName, Phrase, Reading, CorrectAnswer } from './FinalsText'
import { stories } from '../../../learning/finals/reading'
import { BackToPassage, Passage, ReadAlong, explanationText } from './Passage'
import { MatchGame, Writing } from './FinalsBonus'
import { FoodFly, type Flight } from './FinalsFly'
import { FinalsTrail } from './FinalsTrail'
import './finals.css'
import './finals-question.css'

const subjects = { zh: '國語', math: '數學' }
const unitName = (u: Lesson) => `第 ${u.number} ${u.subject === 'zh' ? '課' : '單元'}`
const foodName = (id: Food) => SHOP_ITEMS.find(f => f.id === id)!.name
const modes = { lesson: '野餐任務', mix: '綜合練習', review: '錯題再戰', exam: '挑戰 100 分' }
type Start = (mode: Mode, unit?: Lesson) => void

const repeatMs = 500

// 換畫面後，同一個位置可能已經是別的按鈕（包括回到首頁後）。
// 只攔下原位置的連點，不阻擋打兩個相同數字、按鍵盤或存檔失敗時重試。
function guardRepeat(e: ReactMouseEvent) {
  if (!e.detail || !(e.target instanceof Element)) return
  const button = e.target.closest(
    'button.fq-send, .pd-recap button.adv-btn, .fq-summary button.adv-btn, .pd-today button, button.fq-stop:not(.fq-end)',
  )
  if (!button || button.matches('[aria-disabled=true], :disabled')) return
  const { clientX, clientY } = e
  let timer = window.setTimeout(clear, repeatMs)
  function clear() {
    window.clearTimeout(timer)
    window.removeEventListener('pointerdown', block, true)
    window.removeEventListener('click', block, true)
  }
  const block = (event: MouseEvent) => {
    if (button.isConnected || (event.type === 'click' && !event.detail)) return
    if (Math.hypot(event.clientX - clientX, event.clientY - clientY) > 24) return clear()
    // 解說按鈕自己重算等待時間，讓畫面和真正能按的時間一致。
    if (event.target instanceof Element && event.target.closest('.fq-send[aria-disabled=true]')) return clear()
    window.clearTimeout(timer)
    timer = window.setTimeout(clear, repeatMs)
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  window.addEventListener('pointerdown', block, true)
  window.addEventListener('click', block, true)
}

function FeedbackNext({ label, onNext }: { label: string; onNext: () => void }) {
  const [ready, setReady] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const restart = () => setAttempt(n => n + 1)
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), repeatMs)
    return () => window.clearTimeout(timer)
  }, [attempt])
  return <button className="adv-btn primary fq-send" data-testid="finals-next" aria-disabled={!ready}
    onPointerDown={ready ? undefined : restart}
    onClick={e => {
      if (ready) return onNext()
      e.stopPropagation()
      restart()
    }}>{label}</button>
}

function Listen({ text, label }: { text: string; label: string }) {
  const toast = useToast()
  const { voiceOn } = useLearningSettings()
  if (!voiceOn) return null
  return <button className="adv-btn" onClick={() => {
    const spoken = text.replaceAll('□', '空格').replaceAll('×', '乘以').replaceAll('＋', '加')
      .replaceAll('－', '減').replaceAll('＝', '等於').replace(/(\d+):(\d+)/g, '$1 時 $2 分')
    if (!sayText(spoken)) toast('這台裝置暫時不能唸題。', 'info')
  }}>{label}</button>
}

function Menu({ subject, choose, start, progress, bonus, review, walkFrom, onArrive, onFinale }: {
  review: ReturnType<typeof reviewState>
  bonus: () => void
  subject: Subject; choose: (s: Subject) => void; start: Start; progress: FinalsProgress
  walkFrom: string | null; onArrive: () => void; onFinale: () => void
}) {
  const name = useSpeciesName()
  const { active: missed, waiting } = review
  const draft = progress.drafts[subject]
  const best = progress.best[subject]
  return <>
    <nav className="fq-subjects" aria-label="考試科目">
      {(['zh', 'math'] as const).map(s =>
        <button key={s} aria-pressed={subject === s} onClick={() => choose(s)} data-testid={`finals-${s}`}>
          <Art name={s === 'zh' ? 'ui-bed-book' : 'ui-town-blocks'} size="3em" />
          <span>{subjects[s]}<small>{examLabel(s)} {s === 'zh' ? '第 7–12 課' : '第 6–10 單元'}</small></span>
        </button>)}
    </nav>
    <div className="fq-missions">
      <button className="adv-btn" onClick={bonus} data-testid="finals-bonus">
        <Art name={subject === 'zh' ? 'ui-coloring' : 'ui-game-catch'} size="2.4em" />
        <span>{subject === 'zh' ? '手寫練字' : '乘法配對'}</span>
      </button>
      <button className="adv-btn" onClick={() => start('mix')} data-testid="finals-mix">綜合練習<small>每關 1 題</small></button>
      <button className="adv-btn" onClick={() => start('review')} disabled={!missed.length} data-testid="finals-review">
        錯題再戰<small><span>{missed.length ? `還有 ${missed.length} 題` : waiting.length ? '今天練完了' : '沒有錯題'}</span>{waiting.length > 0 && <> <span>明天再考 {waiting.length} 題</span></>}</small>
      </button>
      <button className="adv-btn" onClick={() => start('exam')} data-testid="finals-exam">
        <Art name="ui-crown" size="2.4em" />
        <span>{draft ? '繼續挑戰' : '挑戰 100 分'}<small>{draft ? `已完成 ${draft.answers.length} / ${examSize} 題` : best != null ? `上次 ${progress.last?.[subject] ?? best} 分 · 最高 ${best} 分` : '20 題 · 交卷後看解答'}</small></span>
      </button>
    </div>
    <FinalsTrail key={subject} subject={subject} progress={progress} missed={missed} walkFrom={walkFrom} onArrive={onArrive}
      onStop={u => start('lesson', u)} onFinale={onFinale} />
    <p className="fq-tip"><strong>和{name}去野餐！</strong>每關答對 5 道不同的題目，就能拿到食物。</p>
  </>
}

function Explanation({ q, answer }: { q: Question; answer?: string }) {
  return <p className="fq-why">{q.passageId
    ? <ReadAlong text={explanationText(q, answer)} />
    : <Reading text={q.why} />}</p>
}

function Corrections({ round }: { round: Round }) {
  return <>{round.ids.map((id, i) => {
    const { q, lesson } = lookup(id)
    if (q.answer === round.answers[i]) return null
    return <article key={i + id} className={hasDiagram(q) ? 'has-side' : ''}>
      <small>{unitName(lesson)} · {lesson.title}</small>
      <Passage q={q} reveal />
      <b className="fq-again"><Reading text={q.prompt} ask fill={{ sound: q.sound }} /></b><Diagram q={q} />
      <div className="fq-explain">
        <span className="fq-yours">你的答案 <AnswerValue text={round.answers[i]} /></span>
        <CorrectAnswer q={q} />
        <Explanation q={q} answer={round.answers[i]} />
        <Listen text={explanationText(q, round.answers[i])} label="唸解法" />
      </div>
    </article>
        })}</>
}

function PicnicBreak({ parts, next, home, leave, count }: {
  parts: Round[]; next: () => void; home: () => void; leave: () => void; count: number
}) {
  if (currentPart(parts) !== -1) return <section className="fq-paper pd-recap" data-testid="picnic-break">
    <Companion pose="cheer" size={110} />
    <h2>國語做完了！</h2>
    <b>休息一下，再來玩數學。</b>
    <button className="adv-btn primary" onClick={next}>接著做數學 5 題</button>
  </section>
  const correct = parts.reduce((sum, r) => sum + score(r), 0)
  return <section className="fq-paper fq-summary pd-recap" data-testid="picnic-done">
    <Lamp />
    <h2>小燈亮了！共 {count} 個</h2>
    <b>今天答對 {correct} 題。<br />{correct === 10 ? '全部答對了！' : '你把 10 題都做完了，好棒！'}</b>
    <div className="adv-actions">
      <button className="adv-btn primary" onClick={home}>回家</button>
      <button className="adv-btn" onClick={leave}>再練別的</button>
    </div>
    {correct < 10 && <div className="fq-corrections">
      <h3>一起看解法</h3>
      {parts.map(r => <Corrections key={r.subject} round={r} />)}
    </div>}
  </section>
}

function Summary({ round, rewards, start, leave, remaining, waiting, voiceOn }: { voiceOn: boolean; remaining: number; waiting: number; round: Round; rewards: Food[]; start: Start; leave: () => void }) {
  const n = score(round)
  const exam = round.mode === 'exam'
  const perfect = n === round.ids.length
  const weak = curriculum[round.subject].map(unit => ({
    unit,
    count: round.ids.filter((id, i) => lookup(id).lesson === unit && lookup(id).q.answer !== round.answers[i]).length,
  })).filter(w => w.count > 0).sort((a, b) => b.count - a.count)
  const more = round.mode === 'review' && remaining > 0
  // 這一回合走完一站：唸收尾句，回選關時走到下一站
  const won = round.mode === 'lesson' && rewards.length > 0 ? lookup(round.ids[0]).lesson : null
  const closing = won && doneLine(won)
  const closingKey = closing?.key
  const closingText = closing?.text
  useEffect(() => {
    if (closingKey && closingText) say(closingKey, closingText, { enabled: voiceOn })
  }, [closingKey, closingText, voiceOn])
  return (
    <section className="fq-paper fq-summary" data-testid="finals-result">
      {perfect && <div className="adv-confetti" aria-hidden>
        {Array.from({ length: 20 }, (_, i) => <i key={i} style={{ left: (i * 5) + '%', animationDelay: i * 0.07 + 's' }} />)}
      </div>}
      <Companion pose={perfect ? 'cheer' : 'happy'} size={104} />
      <h2>{exam ? `${n * 5} 分` : `答對 ${n} / ${round.ids.length} 題`}</h2>
      <b>{perfect ? exam ? '全部答對，拿到滿分皇冠！' : more ? '這一回全對！繼續把錯題練完吧。' : '全對！再去下一關吧！' : '把答錯的題目再玩一次吧！'}</b>
      {waiting > 0 && <span>有 {waiting} 題今天已改對，明天再答對一次就過關！</span>}
      {exam && perfect && <Art name="ui-crown" size={80} />}
      {won && closing && <div className="fq-closing" data-testid="finals-closing"><Art name={'food-' + won.food} alt="" size={104} /><p>{closing.text}</p></div>}
      {!!rewards.length && <div className="fq-prizes">{rewards.map((f, i) =>
        <span key={i}><Art name={'food-' + f} size={46} />{foodName(f)}已放進背包</span>)}</div>}
      <div className="adv-actions">
        {won && <button className="adv-btn primary" onClick={leave} data-testid="finals-onward">前往下一站</button>}
        {remaining > 0 && (!perfect || more) && <button className={`adv-btn ${won ? '' : 'primary'}`} onClick={() => start('review')}>{more ? `繼續練錯題（還有 ${remaining} 題）` : '重練錯題'}</button>}
        <button className="adv-btn" onClick={() => start(round.mode === 'review' ? 'mix' : round.mode, lookup(round.ids[0]).lesson)}>
          {round.mode === 'review' ? '綜合練習' : exam ? '再挑戰一次' : '再玩一回'}
        </button>
        {!won && <button className="adv-btn" onClick={leave}>回去選關</button>}
      </div>
      {!perfect && <div className="fq-corrections">
        {exam && <><h3>選一關加強練習</h3>
          <div className="adv-actions">{weak.map(({ unit, count }) => <button className="adv-btn" key={unit.id} onClick={() => start('lesson', unit)}>
            {unit.title} · 錯 {count} 題
          </button>)}</div></>}
        <h3>一起看解法</h3>
        <Corrections round={round} />
      </div>}
    </section>
  )
}

export function FinalsScreen({ onBack, onHome, play, homeEntry }: { homeEntry?: 'start' | 'menu'; onHome: () => void; onBack: () => void; play: PlayPages }) {
  const today = localDateStr(useNow())
  const saved = useLiveQuery(async () => {
    const settings = await db.settings.get('main')
    return { progress: settings?.finals ?? emptyProgress(), seen: settings?.storySeen ?? [] }
  }, [])
  const [subject, setSubject] = useState<Subject>(() => today === exams.zh ? 'math' : 'zh')
  const [bonus, setBonus] = useState(false)
  const [picnic, setPicnic] = useState<{ day: string; parts: Round[] } | null>(null)
  const [round, setRound] = useState<Round | null>(null)
  const [feedback, setFeedback] = useState(false)
  const [rewards, setRewards] = useState<Food[]>([])
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const { soundOn, voiceOn } = useLearningSettings()
  const toast = useToast()
  const basket = useRef<HTMLElement>(null)
  /** 這一題選到一半的答案，先填進題目的空格 */
  const [draft, setDraft] = useState<{ id: string; index: number; text: string } | null>(null)
  const [flight, setFlight] = useState<Flight | null>(null)
  /** 剛完成的站：回到選關時，寵物從這裡走到下一站 */
  const [walkFrom, setWalkFrom] = useState<string | null>(null)
  // 自動演的故事，這次進來最多各演一次（記錄存不進去也不會一直重播）
  const played = useRef(new Set<string>())
  const index = (round?.answers.length ?? 0) - Number(feedback)
  const finished = round && index === round.ids.length
  const exam = round?.mode === 'exam'
  const readingHeading = useRef<HTMLHeadingElement>(null)
  const questionId = round?.ids[index]
  const verdictId = useId()
  const answerId = useId()
  useLayoutEffect(() => {
    const heading = readingHeading.current
    if (!heading) return
    const card = heading.closest('.fq-reading')!
    const screen = card.closest('.screen')!
    // 相對頁首量到卡片底部，不受捲動和進場動畫影響。字型換行也會觸發重算。
    const measure = () => {
      const bottom = card.getBoundingClientRect().bottom - screen.getBoundingClientRect().top
      card.toggleAttribute('data-fits', bottom <= window.innerHeight)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(card)
    observer.observe(screen.querySelector('.screen-header')!)
    window.addEventListener('resize', measure)
    measure()
    if (feedback) {
      const stacked = card.querySelector('.fr-page')!.getBoundingClientRect().bottom <= heading.getBoundingClientRect().top
      heading.focus({ preventScroll: true })
      if (stacked && !card.hasAttribute('data-fits')) heading.scrollIntoView({ block: 'start' })
      else window.scrollTo(0, 0)
    }
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      card.removeAttribute('data-fits')
    }
  }, [feedback, questionId])
  useEffect(() => {
    if (!feedback || !readingHeading.current) window.scrollTo(0, 0)
    return cancelSpeech
  }, [index, feedback, round?.mode, bonus])
  const [opening, setOpening] = useState(homeEntry === 'start')
  useEffect(() => {
    if (!opening) return
    const day = localDateStr(now())
    let active = true
    openPicnic(day).then(parts => {
      if (active) enterPicnic(day, parts)
    }).catch(() => {
      if (active) toast('沒有存好，請再按一次。', 'warn')
    }).finally(() => {
      if (active) setOpening(false)
    })
    return () => { active = false }
  }, [opening, toast])
  // 在選關畫面才演開頭和大結局；寵物走到野餐會之後才接大結局
  const idle = !opening && !round && !bonus && !walkFrom
  useEffect(() => {
    if (!saved || !idle || !storyOn()) return
    const { seen, progress } = saved
    if (introSkipped(seen, progress)) void repo.markStoriesSeen([INTRO_ID])
    const intro = introPages(seen, progress)
    const pages = intro.length ? intro : finalePages(seen, progress)
    if (!pages.length || played.current.has(pages[0].story)) return
    played.current.add(pages[0].story)
    play(pages)
  }, [saved, idle, play])
  if (!saved || opening) return <Loading />
  const { progress, seen } = saved
  const review = reviewState(subject, progress, today)
  const start: Start = (mode, unit) => {
    const pages = storyOn() ? pagesBeforeRound(mode, unit, seen, progress) : []
    if (pages.length) play(pages, () => begin(mode, unit))
    else begin(mode, unit)
  }
  const choose = (s: Subject) => {
    setSubject(s)
    setWalkFrom(null)
  }
  const begin: Start = (mode, unit) => {
    const next = plan(subject, mode, progress, today, unit)
    if (!next.ids.length) return
    if (mode === 'review' && round) {
      const wrong = round.ids.filter((id, i) => review.active.includes(id) && lookup(id).q.answer !== round.answers[i])
      next.ids = separateReadings([...new Set([...wrong, ...next.ids])]).slice(0, goal)
    }
    // 還在選關就直接進下一站：不用再走一次。從成果畫面接著練，等回到選關再走
    if (!round) setWalkFrom(null)
    setRound(next)
    setDraft(null)
    setRewards([])
    setFeedback(false)
    setFlight(null)
    playSfx('tap', soundOn)
  }
  function enterPicnic(day: string, parts: Round[]) {
    if (!parts.length) return
    const r = parts[currentPart(parts)] ?? parts[parts.length - 1]
    setPicnic({ day, parts })
    setRound(r)
    setSubject(r.subject)
    setFeedback(false)
    setFlight(null)
    setDraft(null)
    setWalkFrom(null)
  }
  async function depart() {
    if (saving.current) return
    saving.current = true
    setBusy(true)
    const day = localDateStr(now())
    try {
      enterPicnic(day, await openPicnic(day))
    } catch {
      toast('沒有存好，請再按一次。', 'warn')
    } finally {
      saving.current = false
      setBusy(false)
    }
  }
  function leave() {
    if (saving.current) return
    setBonus(false)
    setPicnic(null)
    setRound(null)
    setFeedback(false)
    setFlight(null)
  }
  async function submit(answer: string) {
    if (!round || saving.current || feedback) return
    saving.current = true
    setBusy(true)
    const next = { ...round, answers: [...round.answers, answer] }
    try {
      const result = await saveFinals(next, undefined, localDateStr(now()), picnic?.day)
      if (picnic) {
        const parts = result.progress.picnics?.[picnic.day]
        if (!parts) {
          setPicnic(null)
          setRound(null)
          return
        }
        if (result.conflict) {
          enterPicnic(picnic.day, parts)
          toast('這題已經做過了，接著玩吧！', 'info')
          return
        }
        setPicnic({ ...picnic, parts })
      }
      setRewards(old => [...old, ...result.rewards])
      setRound(exam ? result.progress.drafts[subject] ?? next : next)
      setFeedback(!exam)
      if (exam) {
        // 作答中不能透露對錯：考卷沒有飛食物，每一題的聲音都一樣
        playSfx(next.answers.length === examSize ? 'reward' : 'tap', soundOn)
        const done = newlyDone(progress, result.progress)
        if (done.length) setWalkFrom(done[done.length - 1].id)
      } else {
        const { q, lesson } = lookup(round.ids[index])
        const won = result.rewards.length > 0
        setFlight(answer === q.answer ? { id: next.answers.length, food: lesson.food, won: won ? foodName(lesson.food) : undefined } : null)
        if (won && !picnic) setWalkFrom(lesson.id)
        playSfx(won ? 'reward' : answer === q.answer ? 'correct' : 'wrong', soundOn)
      }
    } catch {
      toast('沒有存好，請再按一次。', 'warn')
    } finally {
      saving.current = false
      setBusy(false)
    }
  }
  const step = round && !finished ? lookup(round.ids[index]) : null
  const readingResult = feedback && !!step?.q.passageId
  const response = round?.answers[index]
  const last = round && index === round.ids.length - 1
  const total = stopsDone(progress)
  const justWon = feedback && flight?.id === round?.answers.length ? flight?.won : undefined
  const streak = round ? round.answers.reduce((n, a, i) => a === lookup(round.ids[i]).q.answer ? n + 1 : 0, 0) : 0
  const backToMenu = (round || bonus) && !(homeEntry && picnic)
  const title = picnic ? '今天的野餐' : bonus ? subject === 'zh' ? '手寫練字' : '乘法配對' : round ? modes[round.mode] : '期末闖關'
  return (
    <main className="screen fq theme-butter" style={{ backgroundImage: `url("${import.meta.env.BASE_URL}art/scene-play-orchard.jpg")` }} data-testid="finals" onClickCapture={guardRepeat}>
      <ScreenHeader title={title} onBack={backToMenu ? leave : () => { if (!saving.current) onBack() }} backLabel={backToMenu ? '回選關' : homeEntry ? '回首頁' : '回地圖'}
        right={<strong className="fq-counter" ref={basket} data-testid="finals-basket"><Art name="ui-play-basket" size={38} />{total} / {lessons.length}</strong>} />
      {bonus ? subject === 'zh' ? <Writing progress={progress} /> : <MatchGame /> :
        !round ? <>
        <PicnicCard today={today} progress={progress} start={depart} busy={busy} />
        <Menu review={review} bonus={() => setBonus(true)} subject={subject} choose={choose} progress={progress} start={start}
          walkFrom={walkFrom} onArrive={() => setWalkFrom(null)} onFinale={() => play(FINALE)} /></> :
        finished && picnic ? <PicnicBreak parts={picnic.parts} count={progress.lights?.length ?? 0} home={onHome} leave={leave}
          next={() => enterPicnic(picnic.day, picnic.parts)} /> :
        finished ? <Summary voiceOn={voiceOn} waiting={review.waiting.length} remaining={review.active.length} round={round} start={start} leave={leave} rewards={rewards} /> :
        step && <section className={'fq-paper fq-quiz' + (step.q.passageId ? ' fq-reading' : '')} data-testid="finals-question" data-id={step.q.id}>
          <div className="fq-status">
            <span>{subjects[subject]} · {unitName(step.lesson)} {!exam && step.lesson.title}</span>
            {(!exam || subject === 'math') && !feedback && !step.q.sound && !/[ㄅ-ㄩ]|讀音|怎麼讀|讀什麼/.test(step.q.prompt) &&
              <Listen text={step.q.prompt} label="唸題" />}
            <b>{index + 1} / {round.ids.length}</b>
          </div>
          <div className="fq-track" aria-hidden>
            {round.ids.map((id, i) => <i key={i + id} className={i >= round.answers.length ? '' : exam ? 'sent' : round.answers[i] === lookup(id).q.answer ? 'right' : 'retry'} />)}
          </div>
          {step.q.passageId && <Passage q={step.q} reveal={feedback} jumpToQuestion>
            {!exam && <Listen text={stories[step.q.passageId].passage} label="唸短文" />}
          </Passage>}
          <h2 className="fq-ask" ref={step.q.passageId ? readingHeading : null} tabIndex={step.q.passageId ? -1 : undefined}
            aria-live={readingResult ? undefined : 'polite'} aria-describedby={readingResult ? verdictId + ' ' + answerId : undefined}>
            {step.q.passageId ? <ReadAlong text={step.q.prompt} /> : <Reading text={step.q.prompt} ask fill={{
              sound: step.q.sound, right: feedback, widest: step.q.kind === 'pick' ? Math.max(...step.q.options.map(o => o.length)) : step.q.kind === 'number' ? 2 : 1,
              text: feedback ? step.q.answer : draft?.id === step.q.id && draft.index === index ? draft.text : undefined,
            }} />}
          </h2>
          {feedback ? <div className={`fq-feedback ${hasDiagram(step.q) ? 'has-side' : ''}`} role={readingResult ? undefined : 'status'}>
            <Diagram q={step.q} />
            <div className="fq-explain">
              <div className="fq-cheer">
                {response === step.q.answer
                  ? <strong id={readingResult ? verdictId : undefined} className="fq-correct">
                      <svg viewBox="0 0 18 18" aria-hidden="true" focusable="false">
                        <path d="M2 9l5 5L16 4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      {streak > 1 ? `連續答對 ${streak} 題！` : '答對了！'}
                    </strong>
                  : <strong id={readingResult ? verdictId : undefined}>還差一點！你的答案是<span className={markName(response ?? '') ? 'fq-word' : undefined}>「<Phrase text={answerText(response ?? '')} />」。</span></strong>}
                {justWon && <strong className="fq-won" data-testid="finals-won"><Art name={'food-' + step.lesson.food} alt="" size={40} />拿到{justWon}了！</strong>}
              </div>
              <div className="fq-cheer">
                <CorrectAnswer q={step.q} id={readingResult ? answerId : undefined} />
                <Listen text={explanationText(step.q, response)} label="唸解法" />
              </div>
              <Explanation q={step.q} answer={response} />
              {review.waiting.includes(step.q.id) && <strong>今天答對了，明天再答對一次就過關！</strong>}
            </div>
            <div className="fq-foot">
              <MoreBelow />
              {step.q.passageId && <BackToPassage />}
              <FeedbackNext label={last ? picnic && currentPart(picnic.parts) !== -1 ? '下一步' : '看成果' : '下一題'} onNext={() => {
                setFeedback(false)
                if (last) playSfx('reward', soundOn)
              }} />
            </div>
          </div> :
            <FinalsTask key={index + step.q.id} q={step.q} busy={busy} submit={submit} onDraft={text => setDraft({ id: step.q.id, index, text })} label={exam ? last ? '交卷' : '確定，下一題' : '確定答案'} />}
          <Companion pose={feedback ? response === step.q.answer ? 'cheer' : 'happy' : 'think'} size={84} className="fq-buddy" />
        </section>}
      {flight && !exam && <FoodFly key={flight.id} flight={flight} basket={basket} />}
    </main>
  )
}
