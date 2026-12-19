/**
 * Scripted shell engine for the hands-on labs. Pure JavaScript (no React),
 * so tools/check-labs.mjs can run the same logic in Node.
 *
 * A lab provides:
 *   commands: [{ match, usage, desc, example?, out }]
 *     match   exact string, { prefix: '...' } or a RegExp. Matching is done on a
 *             canonical form of the input: "sudo " removed, quotes removed,
 *             whitespace collapsed.
 *     usage   what `help` prints, e.g. "lspci -vv -s <bus-id>"
 *     example a concrete command that must match (required for prefix/regex)
 *     out     string, or (ctx) => string. ctx = { line, args, m, count }
 *             (m = RegExp match, count = how many times this command has run, from 1)
 *   files: { 'path/name.log': 'contents' }  optional, used by ls / cat / grep
 *
 * Generic pipes on any output: grep [-i] [-v] [-E] [-c] pattern, head [-n N],
 * tail [-n N], wc -l, plus cat/less/more as no-ops.
 */

export const canon = (s) =>
  s.replace(/["']/g, '').replace(/\s+/g, ' ').trim().replace(/^sudo\s+/, '')

/** Split on | outside quotes. */
export function splitPipes(line) {
  const out = []
  let cur = ''
  let q = null
  for (const ch of line) {
    if (q) { if (ch === q) q = null; cur += ch; continue }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue }
    if (ch === '|') { out.push(cur); cur = ''; continue }
    cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

/** Shell-like word splitting with quote removal. */
export function tokenize(seg) {
  const out = []
  let cur = ''
  let q = null
  let has = false
  for (const ch of seg) {
    if (q) { if (ch === q) q = null; else cur += ch; continue }
    if (ch === '"' || ch === "'") { q = ch; has = true; continue }
    if (/\s/.test(ch)) { if (has || cur) { out.push(cur); cur = ''; has = false } continue }
    cur += ch
  }
  if (has || cur) out.push(cur)
  return out
}

function matches(cmd, c) {
  const { match } = cmd
  if (typeof match === 'string') return canon(match) === c ? [c] : null
  if (match instanceof RegExp) return match.exec(c)
  if (match && match.prefix) {
    const p = canon(match.prefix)
    return c === p || c.startsWith(p + ' ') ? [c] : null
  }
  return null
}

export function findCommand(lab, line) {
  const c = canon(line)
  for (let i = 0; i < lab.commands.length; i++) {
    const m = matches(lab.commands[i], c)
    if (m) return { index: i, cmd: lab.commands[i], m }
  }
  return null
}

/* ---- tiny virtual filesystem ------------------------------------------ */

const HOME_RE = /^(~\/|\.\/)/
const normPath = (p) => p.replace(HOME_RE, '').replace(/\/+$/, '')

function globToRe(g) {
  return new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]') + '$')
}

function expand(files, arg) {
  const p = normPath(arg)
  const names = Object.keys(files)
  if (/[*?]/.test(p)) return names.filter((n) => globToRe(p).test(n)).sort()
  return names.includes(p) ? [p] : []
}

function listDir(files, arg) {
  const dir = arg ? normPath(arg) : ''
  const names = Object.keys(files)
  if (dir && names.includes(dir)) return { ok: dir }
  const prefix = dir ? dir + '/' : ''
  const entries = new Set()
  for (const n of names) {
    if (!n.startsWith(prefix) || (!dir && n.startsWith('/'))) continue
    const rest = n.slice(prefix.length)
    entries.add(rest.includes('/') ? rest.split('/')[0] + '/' : rest)
  }
  if (!entries.size) return { err: `ls: cannot access '${arg}': No such file or directory` }
  return { ok: [...entries].sort().join('  ') }
}

/* ---- grep ---------------------------------------------------------------- */

function parseGrep(args) {
  const flags = { i: false, v: false, E: false, c: false, H: false, h: false, n: false, w: false, A: 0, B: 0 }
  let n = 0
  while (n < args.length && /^-[a-zA-Z0-9]+$/.test(args[n])) {
    const a = args[n]
    const ctx = /^-([ABC])(\d*)$/.exec(a)
    if (ctx) {
      let num = ctx[2]
      if (!num) { n++; num = args[n] }
      const k = parseInt(num, 10)
      if (!Number.isFinite(k)) return { err: `grep: ${num}: invalid context length argument` }
      if (ctx[1] !== 'B') flags.A = k
      if (ctx[1] !== 'A') flags.B = k
      n++
      continue
    }
    for (const f of a.slice(1)) {
      if (f in flags && typeof flags[f] === 'boolean') flags[f] = true
      else return { err: `grep: invalid option -- '${f}'` }
    }
    n++
  }
  if (n < args.length && args[n] === '-e') n++
  if (n >= args.length) return { err: 'Usage: grep [OPTION]... PATTERNS [FILE]...' }
  const pattern = args[n]
  let src = pattern
  if (!flags.E) {
    // basic regex: | + ? ( ) { } are literal unless escaped
    src = pattern
      .replace(/\\([|+?(){}])/g, '\u0000$1')
      .replace(/([|+?(){}])/g, '\\$1')
      .replace(/\u0000\\?([|+?(){}])/g, '$1')
  }
  if (flags.w) src = `\\b(?:${src})\\b`
  try {
    return { flags, re: new RegExp(src, flags.i ? 'i' : ''), files: args.slice(n + 1) }
  } catch {
    return { err: 'grep: Invalid regular expression' }
  }
}

function grepLines(text, g, label) {
  const lines = text.split('\n')
  const keep = new Set()
  const matchIdx = []
  lines.forEach((l, i) => {
    if (g.re.test(l) !== g.flags.v) matchIdx.push(i)
  })
  if (g.flags.c) return matchIdx.map((i) => lines[i])
  for (const i of matchIdx) {
    for (let j = Math.max(0, i - g.flags.B); j <= Math.min(lines.length - 1, i + g.flags.A); j++) keep.add(j)
  }
  const ctx = g.flags.A || g.flags.B
  const out = []
  let last = -2
  for (const i of [...keep].sort((a, b) => a - b)) {
    if (ctx && last >= 0 && i > last + 1) out.push('--')
    out.push((label ? label + ':' : '') + (g.flags.n ? `${i + 1}:` : '') + lines[i])
    last = i
  }
  return out
}

/* ---- pipe filters -------------------------------------------------------- */

function countArg(args, def = 10) {
  let n = def
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-n' && args[i + 1]) n = parseInt(args[i + 1], 10)
    else if (/^-n\d+$/.test(args[i])) n = parseInt(args[i].slice(2), 10)
    else if (/^-\d+$/.test(args[i])) n = parseInt(args[i].slice(1), 10)
  }
  return Number.isFinite(n) ? n : def
}

function applyFilter(text, seg) {
  const [name, ...args] = tokenize(seg)
  const lines = text === '' ? [] : text.split('\n')
  switch (name) {
    case 'grep': {
      const g = parseGrep(args)
      if (g.err) return { err: g.err }
      const hit = grepLines(text, g)
      return { out: g.flags.c ? String(hit.length) : hit.join('\n') }
    }
    case 'head': return { out: lines.slice(0, countArg(args)).join('\n') }
    case 'tail': return { out: lines.slice(Math.max(0, lines.length - countArg(args))).join('\n') }
    case 'wc':
      if (args.includes('-l')) return { out: String(lines.length) }
      return { out: `${String(lines.length).padStart(7)} ${String(text.split(/\s+/).filter(Boolean).length).padStart(7)} ${String(text.length + 1).padStart(7)}` }
    case 'cat': case 'less': case 'more': return { out: text }
    case 'sort': return { out: [...lines].sort().join('\n') }
    case undefined: return { err: 'bash: syntax error near unexpected token `|\'' }
    default: return { err: `bash: ${name}: command not found` }
  }
}

/* ---- built-in file commands ---------------------------------------------- */

function runFileCommand(lab, seg) {
  const files = lab.files || {}
  const [name, ...args] = tokenize(seg.replace(/^sudo\s+/, ''))
  if (name === 'ls') {
    const target = args.filter((a) => !a.startsWith('-'))[0]
    const r = listDir(files, target)
    return r.err ? { err: r.err } : { out: r.ok }
  }
  if (name === 'cat' || name === 'less' || name === 'more') {
    if (!args.length) return { err: `${name}: missing file operand` }
    const outs = []
    for (const a of args) {
      const hit = expand(files, a)
      if (!hit.length) return { err: `${name}: ${a}: No such file or directory` }
      for (const f of hit) outs.push(files[f])
    }
    return { out: outs.join('\n') }
  }
  if (name === 'grep') {
    const g = parseGrep(args)
    if (g.err) return { err: g.err }
    if (!g.files.length) return { err: 'grep: (standard input): no input. Pipe a command into grep, or give it a file.' }
    const targets = []
    for (const a of g.files) {
      const hit = expand(files, a)
      if (!hit.length) return { err: `grep: ${a}: No such file or directory` }
      targets.push(...hit)
    }
    const label = (targets.length > 1 || g.flags.H) && !g.flags.h
    const out = []
    for (const f of targets) {
      const hit = grepLines(files[f], g, label ? f : null)
      if (g.flags.c) out.push((label ? f + ':' : '') + hit.length)
      else out.push(...hit)
    }
    return { out: out.join('\n') }
  }
  if ((name === 'head' || name === 'tail') && args.some((a) => !a.startsWith('-') && !/^\d+$/.test(a))) {
    const fileArgs = args.filter((a, i) => !a.startsWith('-') && args[i - 1] !== '-n')
    const n = countArg(args)
    const outs = []
    for (const a of fileArgs) {
      const hit = expand(files, a)
      if (!hit.length) return { err: `${name}: cannot open '${a}' for reading: No such file or directory` }
      for (const f of hit) {
        const ls = files[f].split('\n')
        outs.push((name === 'head' ? ls.slice(0, n) : ls.slice(Math.max(0, ls.length - n))).join('\n'))
      }
    }
    return { out: outs.join('\n') }
  }
  return null
}

/* ---- main entry ---------------------------------------------------------- */

/**
 * Run one input line. Returns { out?, err?, clear?, index? } where index is
 * the matched scripted command (or -1 for built-ins and errors).
 * counts is a mutable object { [commandIndex]: timesRun }.
 */
export function runLine(lab, line, counts = {}) {
  const trimmed = line.trim()
  if (!trimmed) return { out: '' }
  const [base, ...filters] = splitPipes(trimmed)
  const c = canon(base)

  let res = null
  let index = -1
  if (c === 'clear') return { clear: true }
  if (c === 'help') res = { out: helpText(lab) }
  else if (c === 'whoami') res = { out: lab.user || 'admin' }
  else if (c === 'hostname') res = { out: lab.host }
  else if (c === 'pwd') res = { out: `/home/${lab.user || 'admin'}` }
  else if (/^echo( |$)/.test(c)) res = { out: tokenize(base).slice(1).join(' ') }

  if (!res) {
    const found = findCommand(lab, base)
    if (found) {
      index = found.index
      counts[index] = (counts[index] || 0) + 1
      const { cmd, m } = found
      const out = typeof cmd.out === 'function'
        ? cmd.out({ line: c, args: tokenize(base).slice(1), m, count: counts[index] })
        : cmd.out
      res = { out: out ?? '' }
    }
  }
  if (!res) res = runFileCommand(lab, base)
  if (!res) {
    const name = tokenize(base)[0] || base
    const known = KNOWN_BINARIES.has(name.replace(/^sudo$/, ''))
    res = {
      err: known
        ? `${name}: this form of the command is not part of this lab. Type help to see what is available here.`
        : `bash: ${name}: command not found\n(Type help to see the commands available in this lab.)`,
    }
  }
  if (res.err) return { err: res.err, index }

  let text = res.out
  for (const f of filters) {
    const r = applyFilter(text, f)
    if (r.err) return { err: r.err, index }
    text = r.out
  }
  return { out: text, index }
}

/* Real tool names: an unscripted variant gets a lab hint, not "command not found". */
const KNOWN_BINARIES = new Set([
  'nvidia-smi', 'dmesg', 'lspci', 'ipmitool', 'ibstat', 'ibstatus', 'mlxlink', 'perfquery', 'dcgmi',
  'systemctl', 'journalctl', 'dpkg', 'apt', 'sinfo', 'scontrol', 'squeue', 'srun', 'sbatch', 'nvsm',
  'cat', 'ls', 'grep', 'lsof', 'fuser', 'ps', 'kill', 'modinfo', 'ssh', 'nvidia-bug-report.sh', 'ibdiagnet',
  'iblinkinfo', 'mst', 'mlxconfig', 'all_reduce_perf', 'cmsh', 'docker', 'uname', 'head', 'tail', 'reboot',
])

export function helpText(lab) {
  const rows = lab.commands.filter((c) => !c.hidden).map((c) => [c.usage || (typeof c.match === 'string' ? c.match : c.example), c.desc || ''])
  const w = Math.min(46, Math.max(0, ...rows.map((r) => r[0].length)) + 2)
  const lines = rows.length
    ? [
        `Commands scripted for this lab (${lab.host}):`,
        '',
        ...rows.map(([u, d]) => (u.length + 2 > w ? `  ${u}\n  ${' '.repeat(w)}${d}` : `  ${u.padEnd(w)}${d}`)),
      ]
    : [`This lab is about reading files on ${lab.host}.`]
  if (lab.files && Object.keys(lab.files).length) {
    lines.push('', 'Files: ls [dir], cat <file>, head/tail -n N <file>, grep [-i] [-c] [-H] <pattern> <files...>', '       Globs like nccl-results/*.log work.')
  }
  lines.push(
    '',
    'Pipes work on any output: | grep [-i] [-v] [-E] pattern, | head -n N, | tail -n N, | wc -l',
    'Also: clear, history, Up/Down for history, Tab to complete. sudo is accepted.',
  )
  return lines.join('\n')
}

/** Candidate strings for Tab completion. */
export function completions(lab) {
  const set = new Set(['help', 'clear', 'history'])
  for (const c of lab.commands) {
    const u = c.usage || (typeof c.match === 'string' ? c.match : c.example)
    if (!u) continue
    const fixed = u.split(/[<[|]/)[0].trim()
    if (fixed) set.add(fixed)
    if (c.example) set.add(c.example)
  }
  for (const f of Object.keys(lab.files || {})) {
    set.add(`cat ${f}`)
    if (f.includes('/') && !f.startsWith('/')) set.add(`ls ${f.split('/')[0]}`)
  }
  if (lab.files) set.add('ls')
  return [...set]
}

export function complete(lab, input) {
  if (!input.trim()) return { value: input, options: [] }
  const opts = completions(lab).filter((s) => s.startsWith(input) && s !== input)
  if (!opts.length) return { value: input, options: [] }
  if (opts.length === 1) return { value: opts[0] + ' ', options: [] }
  let p = opts[0]
  for (const o of opts) while (!o.startsWith(p)) p = p.slice(0, -1)
  return { value: p.length > input.length ? p : input, options: opts }
}

/* ---- answers ------------------------------------------------------------- */

export const normAnswer = (s) =>
  String(s).toLowerCase().replace(/["'`]/g, '').replace(/\s+/g, '').replace(/[.,;:!]+$/, '')

/** answer: { type: 'text', accept: [...] } or { type: 'choice', correct: n } */
export function checkAnswer(answer, value) {
  if (answer.type === 'choice') return value === answer.correct
  const v = normAnswer(value)
  return v !== '' && answer.accept.some((a) => normAnswer(a) === v)
}
