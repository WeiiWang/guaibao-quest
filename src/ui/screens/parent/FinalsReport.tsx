import { curriculum, reviewState, solvedCount, type FinalsProgress } from '../../../learning/finals/round'
import { practiceWords } from '../../../learning/finals/writing'

export function FinalsReport({ progress, today }: { progress: FinalsProgress; today: string }) {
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
  </section>
}
