// Validate the hands-on labs: ids, modules, glossary links, commands, hints and answers.
// usage: node tools/check-labs.mjs
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const imp = (rel) => import(pathToFileURL(join(root, rel)).href)

const { labs } = await imp('src/data/labs/index.js')
const { modules } = await imp('src/data/modules/index.js')
const { glossaryById } = await imp('src/data/glossary.js')
const { runLine, findCommand, checkAnswer, normAnswer, helpText, complete } = await imp('src/lib/terminal.js')

const errors = []
const err = (lab, m) => errors.push(`${lab}: ${m}`)
const moduleIds = new Set(modules.map((m) => m.id))
const DIFF = ['Easy', 'Medium', 'Hard']
const DASH = /[\u2013\u2014]/

// every lab file must be registered in index.js
const files = readdirSync(join(root, 'src/data/labs')).filter((f) => f.endsWith('.js') && !f.startsWith('_') && f !== 'index.js')
if (files.length !== labs.length) errors.push(`index.js registers ${labs.length} labs but there are ${files.length} lab files`)

// no em/en dashes in any new source file
for (const f of [
  ...readdirSync(join(root, 'src/data/labs')).map((f) => `src/data/labs/${f}`),
  'src/lib/terminal.js', 'src/components/Terminal.jsx', 'src/components/LabRow.jsx', 'src/pages/Labs.jsx', 'src/pages/Lab.jsx',
]) {
  let text
  try { text = readFileSync(join(root, f), 'utf8') } catch { continue }
  text.split('\n').forEach((l, i) => { if (DASH.test(l)) errors.push(`${f}:${i + 1}: contains an em or en dash`) })
}

const seen = new Set()
const glossRefs = (lab, s, where) => {
  for (const m of String(s).matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) {
    if (!glossaryById[m[1].trim()]) err(lab, `${where}: unknown glossary id "${m[1]}"`)
  }
}

for (const lab of labs) {
  const id = lab.id || '(no id)'
  if (seen.has(id)) err(id, 'duplicate id')
  seen.add(id)
  for (const k of ['id', 'moduleId', 'title', 'difficulty', 'minutes', 'host', 'briefing', 'goal', 'commands', 'hints', 'answer', 'debrief']) {
    if (lab[k] === undefined) err(id, `missing field ${k}`)
  }
  if (!moduleIds.has(lab.moduleId)) err(id, `unknown moduleId "${lab.moduleId}"`)
  if (!DIFF.includes(lab.difficulty)) err(id, `difficulty must be one of ${DIFF.join('/')}`)
  if (!Array.isArray(lab.hints) || lab.hints.length < 1 || lab.hints.length > 3) err(id, 'needs 1 to 3 hints')

  ;[...lab.briefing, lab.goal, ...lab.hints.map((h) => h.text), ...lab.debrief.trail, lab.debrief.takeaway, lab.answer.q, ...(lab.answer.options || [])]
    .forEach((s, i) => glossRefs(id, s, `text #${i}`))

  // Every scripted command must be reachable from its own example and produce output.
  const outputs = []
  const counts = {}
  lab.commands.forEach((c, i) => {
    const example = c.example || (typeof c.match === 'string' ? c.match : null) || (c.usage && !/[<[|]/.test(c.usage) ? c.usage : null)
    if (!example) { err(id, `command #${i} (${c.usage}) needs an example`); return }
    if (!c.hidden && !c.usage && typeof c.match !== 'string') err(id, `command #${i} needs a usage string for help`)
    const found = findCommand(lab, example)
    if (!found) { err(id, `example "${example}" does not match any command`); return }
    if (found.index !== i) err(id, `example "${example}" is shadowed by command #${found.index}`)
    for (let n = 0; n < 2; n++) { // run twice to exercise stateful outputs
      const r = runLine(lab, example, counts)
      if (r.err) err(id, `"${example}" errored: ${r.err}`)
      else if (!r.out || !r.out.trim()) err(id, `"${example}" printed nothing`)
      else {
        outputs.push(r.out)
        if (DASH.test(r.out)) err(id, `"${example}" output contains an em or en dash`)
      }
    }
  })
  for (const [f, text] of Object.entries(lab.files || {})) {
    const r = runLine(lab, `cat ${f}`)
    if (r.err) err(id, `cat ${f} failed: ${r.err}`)
    outputs.push(text)
    if (DASH.test(text)) err(id, `file ${f} contains an em or en dash`)
  }
  if (!lab.commands.length && !Object.keys(lab.files || {}).length) err(id, 'no commands and no files')

  // Hints that suggest a command must point at something the lab can run.
  lab.hints.forEach((h, i) => {
    if (!h.text) err(id, `hint #${i + 1} has no text`)
    if (!h.try) return
    const r = runLine(lab, h.try, {})
    if (r.err) err(id, `hint #${i + 1} command "${h.try}" fails: ${r.err.split('\n')[0]}`)
    else if (!r.out.trim()) err(id, `hint #${i + 1} command "${h.try}" prints nothing`)
  })

  // Built-ins
  if (runLine(lab, 'help').err) err(id, 'help failed')
  if (!runLine(lab, 'definitely-not-a-command').err) err(id, 'unknown command did not error')
  void helpText(lab)
  void complete(lab, 'nv')

  // Answer
  const a = lab.answer
  if (a.type === 'choice') {
    if (!Array.isArray(a.options) || a.options.length < 3) err(id, 'choice answer needs at least 3 options')
    if (!(a.correct >= 0 && a.correct < a.options.length)) err(id, 'choice answer index out of range')
    if (new Set(a.options).size !== a.options.length) err(id, 'duplicate options')
    if (!checkAnswer(a, a.correct)) err(id, 'checker rejects the correct option')
    if (a.options.some((_, i) => i !== a.correct && checkAnswer(a, i))) err(id, 'checker accepts a wrong option')
  } else if (a.type === 'text') {
    if (!Array.isArray(a.accept) || !a.accept.length) err(id, 'text answer needs accept[]')
    if (!a.solution) err(id, 'text answer needs a solution')
    else {
      if (!checkAnswer(a, a.solution)) err(id, `checker rejects the solution "${a.solution}"`)
      if (!checkAnswer(a, `  ${String(a.solution).toUpperCase()}  `)) err(id, 'checker is not case/whitespace tolerant')
    }
    if (checkAnswer(a, '')) err(id, 'checker accepts an empty answer')
    const norm = a.accept.map(normAnswer)
    if (new Set(norm).size !== norm.length) err(id, 'accept[] has duplicates after normalisation')
    if (!a.evidence) err(id, 'text answer needs evidence (a string that must appear in some output)')
    else if (!outputs.some((o) => o.includes(a.evidence))) err(id, `evidence "${a.evidence}" never appears in any command output or file`)
  } else err(id, `unknown answer type "${a.type}"`)

  if (!Array.isArray(lab.debrief.trail) || !lab.debrief.trail.length) err(id, 'debrief.trail is empty')
  if (!lab.debrief.takeaway) err(id, 'debrief.takeaway missing')
}

// every module has at least one lab
for (const m of modules) if (!labs.some((l) => l.moduleId === m.id)) errors.push(`module ${m.id} has no lab`)

// engine self-test: pipes and filters
{
  const t = { id: 't', host: 'h', commands: [{ match: 'gen', out: 'alpha\nBeta\ngamma xid|nvrm\ndelta' }], files: { 'a/x.log': 'one\ntwo', 'a/y.log': 'two\nthree' } }
  const expect = (line, want) => {
    const r = runLine(t, line)
    const got = r.err ? `ERR ${r.err}` : r.out
    if (got !== want) errors.push(`engine: "${line}" gave ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`)
  }
  expect('gen | grep -i beta', 'Beta')
  expect('gen | grep -v a', '')
  expect('gen | grep -c a', '4')
  expect('gen | grep -E "alpha|delta"', 'alpha\ndelta')
  expect('gen | grep "xid|nvrm"', 'gamma xid|nvrm')
  expect('gen | grep "alpha\\|delta"', 'alpha\ndelta')
  expect('gen | head -n 2', 'alpha\nBeta')
  expect('gen | tail -1', 'delta')
  expect('gen | wc -l', '4')
  expect('gen | grep -A1 Beta', 'Beta\ngamma xid|nvrm')
  expect('sudo gen | grep -i ALPHA | wc -l', '1')
  expect('ls a', 'x.log  y.log')
  expect('grep two a/*.log', 'a/x.log:two\na/y.log:two')
  expect('cat a/y.log | tail -n 1', 'three')
}

if (errors.length) {
  console.error(`check-labs: ${errors.length} problem(s)`)
  for (const e of errors) console.error('  - ' + e)
  process.exit(1)
}
const byModule = modules.map((m) => `${m.id}=${labs.filter((l) => l.moduleId === m.id).length}`).join(', ')
console.log(`check-labs: OK. ${labs.length} labs (${byModule}), ${labs.reduce((n, l) => n + l.commands.length, 0)} scripted commands.`)
