import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../../db/db'
import { saveFinals } from '../../../db/finals'
import { localDateStr } from '../../../domain/date'
import { SHOP_ITEMS } from '../../../domain/constants'
import { curriculum, earned, emptyProgress, examSize, goal, lessons, lookup, reviewState, plan, score, solvedCount, type FinalsProgress, type Mode, type Round } from '../../../learning/finals/round'
import type { Food, Lesson, Subject } from '../../../learning/finals/question'
import { cancelSpeech, sayText } from '../../../learning/speech'
import { playSfx } from '../../../learning/sfx'
import { Art } from '../../components/Art'
import { ScreenHeader } from '../../components/Header'
import { Loading } from '../../components/Loading'
import { useLearningSettings } from '../../learningHooks'
import { useNow, useToast } from '../../hooks'
import { useSpeciesName } from '../../species'
import { Companion } from './Companion'
import { Diagram, FinalsTask, hasDiagram } from './FinalsTask'
import { Reading } from './FinalsText'
import { MatchGame, Writing } from './FinalsBonus'
import './finals.css'
import './finals-question.css'

const subjects = { zh: '國語', math: '數學' }
const unitName = (u: Lesson) => `第 ${u.number} ${u.subject === 'zh' ? '課' : '單元'}`
const foodName = (id: Food) => SHOP_ITEMS.find(f => f.id === id)!.name
const modes = { lesson: '野餐任務', mix: '綜合練習', review: '錯題再戰', exam: '挑戰 100 分' }
type Start = (mode: Mode, unit?: Lesson) => void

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

function Picnic({ subject, choose, start, progress, bonus, review }: {
  review: ReturnType<typeof reviewState>
  bonus: () => void
  subject: Subject; choose: (s: Subject) => void; start: Start; progress: FinalsProgress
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
          <span>{subjects[s]}<small>{s === 'zh' ? '1/12（二）第 7–12 課' : '1/13（三）第 6–10 單元'}</small></span>
        </button>)}
    </nav>
    <div className="fq-scene">
      <div className="fq-host">
        <Companion pose="happy" size="clamp(88px, 18dvh, 155px)" />
        <div>
          <strong>和{name}去野餐！</strong>
          <span>每關答對 5 道不同的題目，就能拿到食物。</span>
        </div>
        <button className="adv-btn fq-bonus" onClick={bonus} data-testid="finals-bonus">
          <Art name={subject === 'zh' ? 'ui-coloring' : 'ui-game-catch'} size={46} />
          {subject === 'zh' ? '手寫練字' : '乘法配對'}
        </button>
      </div>
      <div className="fq-picnic">
        <section className="fq-lessons" aria-label={subjects[subject] + '選關'}>
          {curriculum[subject].map(u => {
            const n = earned(u, progress)
            const count = u.questions.filter(q => missed.includes(q.id)).length
            return <button key={u.id} onClick={() => start('lesson', u)} data-testid={`finals-${u.id}`} className={n === goal ? 'is-won' : ''}>
              <Art name={'food-' + u.food} size="clamp(54px, 8.5dvh, 84px)" />
              <span><small>{unitName(u)}</small><b>{u.title}</b>
                <small className="fq-coverage">答對過 {solvedCount(u, progress)}／{u.questions.length} 題</small>
                <span className="fq-dots" aria-label={`食物進度 ${n}／${goal}`}>
                  {[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= n ? 'lit' : ''} />)}
                  {n === goal ? '食物已拿到' : `食物 ${n}/5`}
                </span>
                {count > 0 && <small className="fq-redo">再練 {count} 題</small>}
              </span>
            </button>
          })}
        </section>
        <div className="fq-missions">
          <button className="adv-btn" onClick={() => start('mix')} data-testid="finals-mix">綜合練習<small>每關 1 題</small></button>
          <button className="adv-btn" onClick={() => start('review')} disabled={!missed.length} data-testid="finals-review">
            錯題再戰<small>{missed.length ? `還有 ${missed.length} 題` : waiting.length ? '今天練完了' : '沒有錯題'}{waiting.length > 0 && <span className="fq-tomorrow">明天再考 {waiting.length} 題</span>}</small>
          </button>
          <button className="adv-btn" onClick={() => start('exam')} data-testid="finals-exam">
            <Art name="ui-crown" size="2.4em" />
            <span>{draft ? '繼續挑戰' : '挑戰 100 分'}<small>{draft ? `已完成 ${draft.answers.length} / ${examSize} 題` : best != null ? `上次 ${progress.last?.[subject] ?? best} 分 · 最高 ${best} 分` : '20 題 · 交卷後看解答'}</small></span>
          </button>
        </div>
      </div>
    </div>
  </>
}

function Summary({ round, rewards, start, leave, remaining, waiting }: { remaining: number; waiting: number; round: Round; rewards: Food[]; start: Start; leave: () => void }) {
  const n = score(round)
  const exam = round.mode === 'exam'
  const perfect = n === round.ids.length
  const weak = curriculum[round.subject].map(unit => ({
    unit,
    count: round.ids.filter((id, i) => lookup(id).lesson === unit && lookup(id).q.answer !== round.answers[i]).length,
  })).filter(w => w.count > 0).sort((a, b) => b.count - a.count)
  const more = round.mode === 'review' && remaining > 0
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
      {!!rewards.length && <div className="fq-prizes">{rewards.map((f, i) =>
        <span key={i}><Art name={'food-' + f} size={46} />{foodName(f)}已放進背包</span>)}</div>}
      <div className="adv-actions">
        {remaining > 0 && (!perfect || more) && <button className="adv-btn primary" onClick={() => start('review')}>{more ? `繼續練剩下 ${remaining} 題` : '重練錯題'}</button>}
        <button className="adv-btn" onClick={() => start(round.mode === 'review' ? 'mix' : round.mode, lookup(round.ids[0]).lesson)}>
          {round.mode === 'review' ? '綜合練習' : exam ? '再挑戰一次' : '再玩一回'}
        </button>
        <button className="adv-btn" onClick={leave}>回去選關</button>
      </div>
      {!perfect && <div className="fq-corrections">
        {exam && <><h3>選一關加強練習</h3>
          <div className="adv-actions">{weak.map(({ unit, count }) => <button className="adv-btn" key={unit.id} onClick={() => start('lesson', unit)}>
            {unit.title} · 錯 {count} 題
          </button>)}</div></>}
        <h3>一起看解法</h3>
        {round.ids.map((id, i) => {
          const { q, lesson } = lookup(id)
          if (q.answer === round.answers[i]) return null
          return <article key={id} className={hasDiagram(q) ? 'has-side' : ''}>
            <small>{unitName(lesson)} · {lesson.title}</small>
            <b className="fq-again"><Reading text={q.prompt} ask /></b><Diagram q={q} />
            <div className="fq-explain">
              <span className="fq-yours">你的答案 <Reading text={round.answers[i]} /></span>
              <strong className="fq-answer">正確答案 <Reading text={q.answer} /></strong>
              <p className="fq-why"><Reading text={q.why} /></p><Listen text={q.why} label="唸解法" />
            </div>
          </article>
        })}
      </div>}
    </section>
  )
}

export function FinalsScreen({ onBack }: { onBack: () => void }) {
  const today = localDateStr(useNow())
  const progress = useLiveQuery(async () => (await db.settings.get('main'))?.finals ?? emptyProgress(), [])
  const [subject, choose] = useState<Subject>('zh')
  const [bonus, setBonus] = useState(false)
  const [round, setRound] = useState<Round | null>(null)
  const [feedback, setFeedback] = useState(false)
  const [rewards, setRewards] = useState<Food[]>([])
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const { soundOn } = useLearningSettings()
  const toast = useToast()
  const index = (round?.answers.length ?? 0) - Number(feedback)
  const finished = round && index === round.ids.length
  const exam = round?.mode === 'exam'
  useEffect(() => {
    window.scrollTo(0, 0)
    return cancelSpeech
  }, [index, feedback, round?.mode, bonus])
  if (!progress) return <Loading />
  const review = reviewState(subject, progress, today)
  const start: Start = (mode, unit) => {
    const next = plan(subject, mode, progress, today, unit)
    if (!next.ids.length) return
    if (mode === 'review' && round) {
      const wrong = round.ids.filter((id, i) => review.active.includes(id) && lookup(id).q.answer !== round.answers[i])
      next.ids = [...new Set([...wrong, ...next.ids])].slice(0, goal)
    }
    setRound(next)
    setRewards([])
    setFeedback(false)
    playSfx('tap', soundOn)
  }
  function leave() {
    if (saving.current) return
    setBonus(false)
    setRound(null)
    setFeedback(false)
  }
  async function submit(answer: string) {
    if (!round || saving.current || feedback) return
    saving.current = true
    setBusy(true)
    const next = { ...round, answers: [...round.answers, answer] }
    try {
      const result = await saveFinals(next)
      setRewards(old => [...old, ...result.rewards])
      setRound(exam ? result.progress.drafts[subject] ?? next : next)
      setFeedback(!exam)
      if (exam) playSfx(next.answers.length === examSize ? 'reward' : 'tap', soundOn)
      else playSfx(answer === lookup(round.ids[index]).q.answer ? 'correct' : 'wrong', soundOn)
    } catch {
      toast('沒有存好，請再按一次。', 'warn')
    } finally {
      saving.current = false
      setBusy(false)
    }
  }
  const step = round && !finished ? lookup(round.ids[index]) : null
  const response = round?.answers[index]
  const last = round && index === round.ids.length - 1
  const total = lessons.filter(u => earned(u, progress) === goal).length
  const streak = round ? round.answers.reduce((n, a, i) => a === lookup(round.ids[i]).q.answer ? n + 1 : 0, 0) : 0
  const title = bonus ? subject === 'zh' ? '手寫練字' : '乘法配對' : round ? modes[round.mode] : '期末闖關'
  return (
    <main className="screen fq theme-butter" style={{ backgroundImage: `url("${import.meta.env.BASE_URL}art/scene-play-orchard.jpg")` }} data-testid="finals">
      <ScreenHeader title={title} onBack={round || bonus ? leave : onBack} backLabel={round || bonus ? '回選關' : '回地圖'}
        right={<strong className="fq-counter"><Art name="ui-play-basket" size={38} />{total} / {lessons.length}</strong>} />
      {bonus ? subject === 'zh' ? <Writing progress={progress} /> : <MatchGame /> :
        !round ? <Picnic review={review} bonus={() => setBonus(true)} subject={subject} choose={choose} progress={progress} start={start} /> :
        finished ? <Summary waiting={review.waiting.length} remaining={review.active.length} round={round} start={start} leave={leave} rewards={rewards} /> :
        step && <section className="fq-paper fq-quiz" data-testid="finals-question" data-id={step.q.id}>
          <div className="fq-status">
            <span>{subjects[subject]} · {unitName(step.lesson)} {!exam && step.lesson.title}</span>
            {(!exam || subject === 'math') && !feedback && !/[ㄅ-ㄩ]|讀音|怎麼讀|讀什麼/.test(step.q.prompt) &&
              <Listen text={step.q.prompt} label="唸題" />}
            <b>{index + 1} / {round.ids.length}</b>
          </div>
          <div className="fq-track" aria-hidden>
            {round.ids.map((id, i) => <i key={id} className={i >= round.answers.length ? '' : exam ? 'sent' : round.answers[i] === lookup(id).q.answer ? 'right' : 'retry'} />)}
          </div>
          <h2 className="fq-ask" aria-live="polite"><Reading text={step.q.prompt} ask /></h2>
          {feedback ? <div className={`fq-feedback ${hasDiagram(step.q) ? 'has-side' : ''}`} role="status">
            <Diagram q={step.q} />
            <div className="fq-explain">
              <strong>{response === step.q.answer ? streak > 1 ? `連續答對 ${streak} 題！` : '答對了！' : `你答了「${response}」，再看看正解。`}</strong>
              <b className="fq-answer"><Reading text={step.q.answer} /></b>
              <p className="fq-why"><Reading text={step.q.why} /></p>
              {review.waiting.includes(step.q.id) && <strong>今天答對了，明天再答對一次就過關！</strong>}
              <Listen text={step.q.why} label="唸解法" />
            </div>
            <div className="fq-foot">
              <button className="adv-btn primary fq-send" data-testid="finals-next" onClick={() => {
                setFeedback(false)
                if (last) playSfx('reward', soundOn)
              }}>{last ? '看成果' : '下一題'}</button>
            </div>
          </div> :
            <FinalsTask key={step.q.id} q={step.q} busy={busy} submit={submit} label={exam ? last ? '交卷' : '確定，下一題' : '確定答案'} />}
          <Companion pose={feedback ? response === step.q.answer ? 'cheer' : 'happy' : 'think'} size={84} className="fq-buddy" />
        </section>}
    </main>
  )
}
