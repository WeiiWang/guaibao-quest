import type { Question } from '../../../learning/finals/question'
import type { CSSProperties } from 'react'
import { askFrom, clauses, sentences, words } from './lineBreaks'

/** 填空格子裡要放什麼。sound：這一格的注音；text：已經選好的答案；widest：最長的選項有幾個字，選了之後格子才不會變寬、把下面的按鈕推走 */
export interface Fill { sound?: string; text?: string; right?: boolean; widest?: number }

export function markName(text: string) {
  const names: Record<string, string> = { '？': '問號', '。': '句號', '、': '頓號', '！': '驚嘆號', '：': '冒號' }
  return names[text]
}

export function answerText(text: string) {
  const name = markName(text)
  return name ? `${text}（${name}）` : text
}

/** 題庫用「□」記空格，但畫出來跟國字「口」一樣，孩子會唸成「口」，所以畫面上一律換成填空格子。 */
function Blank({ sound, text, right, widest = 1 }: Fill) {
  return <span className={`fq-blank ${text ? 'is-filled' : ''} ${right ? 'is-right' : ''}`} role="img" data-sound={sound}
    aria-label={sound ? `${text || '空格'}，注音${sound}` : text ? markName(text) ?? text : '空格'} style={{ '--n': widest } as CSSProperties}>
    {sound && <i>{sound === 'ㄧ' && <small>注音 </small>}{sound}</i>}{text && <b>{text}</b>}
  </span>
}

/** 選項和字卡：不拆詞，其他不變。 */
export function Phrase({ text, fill }: { text: string; fill?: Fill }) {
  return <>{words(text).map((w, i) => {
    const body = w.includes('□') ? w.split('□').flatMap((s, j) => j ? [<Blank key={j} {...fill} />, s] : [s]) : w
    return w.length > 1 && w.length <= 12 ? <span key={i} className="fq-word">{body}</span> : body
  })}</>
}

/** 題目和解說：一句一行，優先在逗號換行。ask 會強調最後的問句。 */
export function Reading({ text, ask = false, fill }: { text: string; ask?: boolean; fill?: Fill }) {
  const lines = sentences(text)
  const from = ask ? askFrom(lines) : -1
  return <>{lines.map((line, i) =>
    <span key={i} className={`fq-line ${from < 0 ? '' : i < from ? 'is-given' : 'is-ask'}`}>
      {clauses(line).map((c, j) => <span key={j} className="fq-clause"><Phrase text={c} fill={fill} /></span>)}
    </span>)}</>
}

/** 問號和驚嘆號是答案本身，不能當成句尾把名稱拆到下一行。 */
export function AnswerValue({ text }: { text: string }) {
  const value = answerText(text)
  return value === text ? <Reading text={text} /> : <span className="fq-word">{value}</span>
}

export function CorrectAnswer({ q, id }: { q: Question; id?: string }) {
  return <strong className="fq-answer" id={id}>
    <span className="fq-label">正確答案 </span>
    {q.correction
      ? <span className="fq-fix" role="img" aria-label={`把「${q.answer}」改成「${q.correction}」`}>
          <s className="fq-mistake">{q.answer}</s> → <b>{q.correction}</b>
        </span>
      : <AnswerValue text={q.answer} />}
  </strong>
}
