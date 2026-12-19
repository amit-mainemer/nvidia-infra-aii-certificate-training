import { useState, useRef, useEffect, useCallback } from 'react'
import { runLine, complete } from '../lib/terminal.js'

/**
 * Simulated shell for a lab. Every command is scripted in the lab data;
 * the engine in lib/terminal.js handles matching, pipes and built-ins.
 * The terminal stays dark in both themes, like a real console.
 */
export default function Terminal({ lab, onCommand }) {
  const prompt = `${lab.user || 'admin'}@${lab.host}:~$`
  const intro = () => [{ k: 'sys', t: lab.motd || `Connected to ${lab.host}. Type help to list the commands scripted for this lab.` }]

  const [lines, setLines] = useState(intro)
  const [value, setValue] = useState('')
  const [history, setHistory] = useState([])
  const [hIdx, setHIdx] = useState(-1)
  const draft = useRef('')
  const counts = useRef({})
  const inputRef = useRef(null)
  const screenRef = useRef(null)

  // New lab: fresh session.
  useEffect(() => {
    setLines(intro()); setValue(''); setHistory([]); setHIdx(-1); counts.current = {}
    // Focus only where there is a real keyboard, so phones do not pop one up on load.
    if (window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus({ preventScroll: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lab.id])

  useEffect(() => {
    const el = screenRef.current
    if (el) { el.scrollTop = el.scrollHeight; el.scrollLeft = 0 }
  }, [lines])

  // Toolbar buttons keep a hardware keyboard focused, but do not pop up the on-screen keyboard on phones.
  const focusSoft = () => {
    if (window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus({ preventScroll: true })
  }

  const push = useCallback((add) => setLines((ls) => [...ls, ...add].slice(-600)), [])

  function submit(raw) {
    const line = raw.replace(/\s+$/, '')
    const echo = { k: 'cmd', t: line }
    setValue(''); setHIdx(-1); draft.current = ''
    if (!line.trim()) { push([echo]); return }
    const nextHistory = history[history.length - 1] === line ? history : [...history, line]
    setHistory(nextHistory)

    if (line.trim() === 'history') {
      push([echo, { k: 'out', t: nextHistory.map((h, i) => `${String(i + 1).padStart(5)}  ${h}`).join('\n') }])
      return
    }
    const r = runLine(lab, line, counts.current)
    if (r.clear) { setLines([]); return }
    push([echo, r.err ? { k: 'err', t: r.err } : { k: 'out', t: r.out }])
    onCommand?.(line, r)
  }

  function onKey(e) {
    if (e.key === 'Enter') { e.preventDefault(); submit(value); return }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!history.length) return
      if (hIdx === -1) draft.current = value
      const i = hIdx === -1 ? history.length - 1 : Math.max(0, hIdx - 1)
      setHIdx(i); setValue(history[i])
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (hIdx === -1) return
      const i = hIdx + 1
      if (i >= history.length) { setHIdx(-1); setValue(draft.current) } else { setHIdx(i); setValue(history[i]) }
      return
    }
    // Tab completes; on an empty line (or with Shift) it moves focus as usual, so keyboard users are not trapped.
    if (e.key === 'Tab' && !e.shiftKey && value.trim()) { e.preventDefault(); tab(); return }
    if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); setLines([]); return }
    if (e.key === 'c' && e.ctrlKey && !window.getSelection()?.toString()) {
      e.preventDefault(); push([{ k: 'cmd', t: value + '^C' }]); setValue('')
    }
  }

  function tab() {
    const r = complete(lab, value)
    if (r.options.length > 1) push([{ k: 'cmd', t: value }, { k: 'out', t: r.options.join('\n') }])
    setValue(r.value)
    focusSoft()
  }

  function focusInput() {
    if (window.getSelection()?.toString()) return // let people select and copy output
    inputRef.current?.focus({ preventScroll: true })
  }

  function quick(cmd) {
    submit(cmd)
    focusSoft()
  }

  return (
    <div className="term">
      <div className="term-bar">
        <span className="term-dots" aria-hidden="true"><i /><i /><i /></span>
        <span className="term-title">{lab.user || 'admin'}@{lab.host}</span>
        <span className="term-tools">
          <button type="button" onClick={() => quick('help')}>help</button>
          <button type="button" onClick={tab} aria-label="Complete command (Tab)">Tab</button>
          <button type="button" onClick={() => { setLines([]); focusSoft() }}>clear</button>
        </span>
      </div>
      <div className="term-screen" ref={screenRef} onClick={focusInput} role="log" aria-live="polite" aria-label="Terminal output">
        {lines.map((l, i) => (
          l.k === 'cmd'
            ? <pre key={i} className="term-line"><span className="term-prompt">{prompt}</span> {l.t}</pre>
            : <pre key={i} className={`term-line term-${l.k}`}>{l.t}</pre>
        ))}
        <form className="term-input" onSubmit={(e) => { e.preventDefault(); submit(value) }}>
          <label className="term-prompt" htmlFor={`term-${lab.id}`}>{prompt}</label>
          <input
            id={`term-${lab.id}`}
            ref={inputRef}
            value={value}
            onChange={(e) => { setValue(e.target.value); setHIdx(-1) }}
            onKeyDown={onKey}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-label="Command"
          />
        </form>
      </div>
    </div>
  )
}
