import { Diagram } from '../adventure/FinalsTask'
import { CorrectAnswer, Reading } from '../adventure/FinalsText'
import { Passage } from '../adventure/Passage'
import '../adventure/finals.css'
import '../adventure/finals-question.css'
import { frequentMistakes, curriculum, reviewState, solvedCount, type FinalsProgress } from '../../../learning/finals/round'
import { practiceWords } from '../../../learning/finals/writing'

export function FinalsReport({ progress, today }: { progress: FinalsProgress; today: string }) {
  const items = frequentMistakes(progress)
  const written = practiceWords.filter(w => progress.writing?.[w.char] === 'correct').length
  return <section className="card lt-finals" data-testid="finals-report">
    <h2>期末闖關</h2>
    <p className="lt-text">手寫自評 · 寫對 {written}／{practiceWords.length} 字</p>
    <p className="lt-note">累計進度另計，不列入最近 7 天的冒險題數。手寫不計分。</p>
    {(['zh', 'math'] as const).map(subject => {
      const name = subject === 'zh' ? '國語' : '數學'
      const { active, waiting } = reviewState(subject, progress, today)
      const best = progress.best[subject]
      const last = progress.last?.[subject]
      return <section key={subject} data-testid={`report-finals-${subject}`}>
        <h3>{name}<span>上次 {last == null ? '—' : `${last} 分`} · 最高 {best == null ? '—' : `${best} 分`}</span></h3>
        <table aria-label={name + '期末進度'}>
          <thead><tr><th scope="col">{subject === 'zh' ? '課次' : '單元'}</th><th scope="col">答對過</th><th scope="col">錯題</th><th scope="col">待複驗</th></tr></thead>
          <tbody>{curriculum[subject].map(unit => <tr key={unit.id} data-testid={`report-${unit.id}`}>
            <th scope="row">{unit.number}．{unit.title}</th>
            <td>{solvedCount(unit, progress)}／{unit.questions.length}</td>
            <td>{unit.questions.filter(q => active.includes(q.id)).length}</td>
            <td>{unit.questions.filter(q => waiting.includes(q.id)).length}</td>
          </tr>)}</tbody>
        </table>
      </section>
    })}
    <p className="lt-note">「答對過」按不同題目累計。錯題改對後先列在「待複驗」，隔天回到「錯題」，再答對一次才移除。分數顯示「—」代表尚無紀錄。</p>
    <section className="lt-revisit" data-testid="finals-revisit">
      <h3>陪孩子看這幾題</h3>
      {!items.length ? <p>目前沒有一錯再錯的題目</p> : <>
        <p className="lt-note">這些題目曾答錯兩次以上，還沒完成隔天複驗。點開看題目和解法，最近答錯的最多列五題。</p>
        {items.map(({ lesson, q, count, last }) => <details key={q.id}>
          <summary>
            {lesson.subject === 'zh' ? '國語第' + lesson.number + '課' : '數學第' + lesson.number + '單元'} · {lesson.title}
            <span>上次答錯 {last} · 共 {count} 次</span>
          </summary>
          <Passage q={q} reveal />
          <p><Reading text={q.prompt} fill={{ sound: q.sound }} /></p>
          <Diagram q={q} />
          <CorrectAnswer q={q} />
          <p>{q.why}</p>
        </details>)}
      </>}
    </section>
  </section>
}
