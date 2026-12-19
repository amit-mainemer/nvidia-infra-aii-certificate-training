import { useState, useEffect, useRef } from 'react'
import { Link, useParams, Navigate } from 'react-router-dom'
import { labs, labById } from '../data/labs/index.js'
import { moduleById } from '../data/modules/index.js'
import { useProgress } from '../lib/progress.js'
import { checkAnswer } from '../lib/terminal.js'
import Terminal from '../components/Terminal.jsx'
import RichText from '../components/RichText.jsx'
import { DIFF_CLASS } from '../components/LabRow.jsx'
import { KEYS } from '../components/Quiz.jsx'

export default function Lab() {
  const { labId } = useParams()
  const lab = labById[labId]
  const progress = useProgress()
  const solvedAt = lab ? progress.labs?.[lab.id] : null

  const [hintsShown, setHintsShown] = useState(0)
  const [text, setText] = useState('')
  const [choice, setChoice] = useState(null)
  const [attempts, setAttempts] = useState(0)
  const [result, setResult] = useState(null) // null | 'right' | 'wrong'
  const [ran, setRan] = useState(0)
  const debriefRef = useRef(null)

  useEffect(() => {
    setHintsShown(0); setText(''); setChoice(null); setAttempts(0); setResult(null); setRan(0)
  }, [labId])

  if (!lab) return <Navigate to="/labs" replace />

  const mod = moduleById[lab.moduleId]
  const idx = labs.findIndex((l) => l.id === lab.id)
  const next = labs.slice(idx + 1).find((l) => !progress.labs?.[l.id]) || labs[idx + 1] || null
  const a = lab.answer
  const solved = result === 'right' || !!solvedAt

  function submit(e) {
    e?.preventDefault()
    const value = a.type === 'choice' ? choice : text
    if (value === null || value === '' || (typeof value === 'string' && !value.trim())) return
    const ok = checkAnswer(a, value)
    setAttempts((n) => n + 1)
    setResult(ok ? 'right' : 'wrong')
    if (ok) {
      progress.saveLab(lab.id)
      requestAnimationFrame(() => debriefRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }

  return (
    <div className="wrap">
      <div className="crumb">
        <Link to="/labs">Labs</Link> <span>/</span>
        <Link to={`/module/${mod.id}`}>Module {mod.n}</Link> <span>/</span>
        <span>{lab.title}</span>
      </div>

      <div className="row" style={{ marginBottom: 10 }}>
        <span className={`pill ${DIFF_CLASS[lab.difficulty]}`}>{lab.difficulty}</span>
        <span className="pill">About {lab.minutes} min</span>
        {solvedAt && <span className="pill pill-ok">✓ Solved</span>}
      </div>
      <h1 className="lesson-title">{lab.title}</h1>

      <section className="lab-ticket">
        <div className="lab-ticket-h">
          <span className="eyebrow">Ticket {lab.ticket}</span>
          <span className="tiny dim">From: {lab.from} · Host: <code className="inline-code">{lab.host}</code></span>
        </div>
        {lab.briefing.map((p, i) => <p key={i}><RichText>{p}</RichText></p>)}
        <p className="lab-goal-line"><b>Your task:</b> <RichText>{lab.goal}</RichText></p>
      </section>

      <Terminal lab={lab} onCommand={(_, r) => { if (!r.err) setRan((n) => n + 1) }} />
      <p className="tiny dim lab-term-note">
        Simulated shell: only the commands for this ticket are scripted. Type <code className="inline-code">help</code> to list them.
        Pipes such as <code className="inline-code">| grep -i xid</code> work on any output.
      </p>

      <div className="lab-grid">
        <section className="card lab-hints">
          <h3>Hints</h3>
          {hintsShown === 0 && <p className="muted tiny">Stuck? Hints open one at a time, from a nudge to the command that settles it.</p>}
          <ol>
            {lab.hints.slice(0, hintsShown).map((h, i) => (
              <li key={i}>
                <RichText>{h.text}</RichText>
                {h.try && <div className="lab-try"><span>Try</span><code>{h.try}</code></div>}
              </li>
            ))}
          </ol>
          {hintsShown < lab.hints.length && (
            <button className="btn btn-ghost btn-sm" onClick={() => setHintsShown((n) => n + 1)}>
              Show hint {hintsShown + 1} of {lab.hints.length}
            </button>
          )}
        </section>

        <section className="card lab-answer">
          <h3>Your finding</h3>
          <form onSubmit={submit}>
            <p className="q-text" style={{ marginBottom: 14 }}><RichText>{a.q}</RichText></p>
            {a.type === 'choice' ? (
              <div className="opts">
                {a.options.map((o, i) => {
                  const cls = result && choice === i ? (result === 'right' ? 'right' : 'wrong') : choice === i ? 'sel' : ''
                  return (
                    <button
                      type="button"
                      key={i}
                      className={`opt ${cls}`}
                      onClick={() => { setChoice(i); if (result !== 'right') setResult(null) }}
                      disabled={result === 'right'}
                      aria-pressed={choice === i}
                    >
                      <span className="opt-k">{KEYS[i]}</span>
                      <span><RichText>{o}</RichText></span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <input
                className={`search lab-input ${result || ''}`}
                value={text}
                onChange={(e) => { setText(e.target.value); if (result === 'wrong') setResult(null) }}
                placeholder={a.placeholder || 'Your answer'}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                disabled={result === 'right'}
                aria-label="Your answer"
              />
            )}
            {result !== 'right' && (
              <button
                type="submit"
                className="btn btn-primary"
                style={{ marginTop: 14 }}
                disabled={a.type === 'choice' ? choice === null : !text.trim()}
              >
                Submit finding
              </button>
            )}
          </form>
          {result === 'wrong' && (
            <div className="lab-feedback wrong" role="status">
              <b>Not quite.</b> {a.wrong || 'Go back to the evidence and try again.'}
              {attempts >= 2 && hintsShown < lab.hints.length && <> A hint might help.</>}
            </div>
          )}
          {result === 'right' && (
            <div className="lab-feedback right" role="status">
              <b>Correct.</b> {attempts === 1 && hintsShown === 0 ? 'First try, no hints. ' : ''}The debrief below walks through the evidence.
            </div>
          )}
          {!solved && ran === 0 && <p className="tiny dim" style={{ margin: '12px 0 0' }}>Gather evidence in the terminal first: the answer is in the output.</p>}
        </section>
      </div>

      {solved ? (
        <section className="lab-debrief" ref={debriefRef}>
          <span className="eyebrow">Debrief</span>
          <h2>The evidence trail</h2>
          <ol className="lab-trail">
            {lab.debrief.trail.map((t, i) => <li key={i}><RichText>{t}</RichText></li>)}
          </ol>
          <div className="callout exam">
            <div className="callout-h">Exam takeaway</div>
            <p><RichText>{lab.debrief.takeaway}</RichText></p>
          </div>
          {result !== 'right' && solvedAt && (
            <p className="tiny dim">You solved this lab on {new Date(solvedAt).toLocaleDateString()}. The terminal and answer are still here to practise again.</p>
          )}
        </section>
      ) : (
        <p className="tiny dim" style={{ marginTop: 26 }}>The debrief, with the full evidence trail and the exam takeaway, opens once you submit the right finding.</p>
      )}

      <div className="lesson-nav">
        <Link className="btn btn-ghost" to="/labs">← All labs</Link>
        {next
          ? <Link className={`btn ${solved ? 'btn-primary' : 'btn-ghost'}`} to={`/labs/${next.id}`}>Next lab: {next.title.length > 28 ? next.title.slice(0, 28) + '…' : next.title} →</Link>
          : <Link className="btn btn-ghost" to={`/module/${mod.id}`}>Back to Module {mod.n} →</Link>}
      </div>
    </div>
  )
}
