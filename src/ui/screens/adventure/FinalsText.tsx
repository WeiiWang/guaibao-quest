import { clauses, hasAsk, sentences, words } from './lineBreaks'

/** 選項和字卡：不拆詞，其他不變。 */
export function Phrase({ text }: { text: string }) {
  return <>{words(text).map((w, i) => w.length > 1 && w.length <= 12 ? <span key={i} className="fq-word">{w}</span> : w)}</>
}

/** 題目和解說：一句一行，優先在逗號換行。ask 會強調最後的問句。 */
export function Reading({ text, ask = false }: { text: string; ask?: boolean }) {
  const lines = sentences(text)
  const mark = ask && hasAsk(lines)
  return <>{lines.map((line, i) =>
    <span key={i} className={`fq-line ${mark ? i === lines.length - 1 ? 'is-ask' : 'is-given' : ''}`}>
      {clauses(line).map((c, j) => <span key={j} className="fq-clause"><Phrase text={c} /></span>)}
    </span>)}</>
}
