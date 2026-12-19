/**
 * Output generators shared by the labs, so every node prints nvidia-smi,
 * nvidia-smi --query-gpu, nvidia-smi -q and dcgmi diag in the real layouts.
 * Values are fictional but internally consistent.
 */

export const H100_BUS = ['18', '2a', '3a', '5d', '9a', 'ab', 'ba', 'db']

/** Eight healthy H100 SXM GPUs; pass overrides per index. */
export function makeGpus(overrides = {}, base = {}) {
  return H100_BUS.map((b, i) => ({
    index: i,
    bus: `00000000:${b.toUpperCase()}:00.0`,
    name: 'NVIDIA H100 80GB HBM3',
    serial: `16549220${String(18 + i * 7).padStart(5, '0')}`,
    uuid: `GPU-${['3f1c', '9b2e', 'c04a', '77d1', 'e5a9', '1d6b', 'a8f3', '5c20'][i]}8e2a-41d7-6b0c-9a3e-${(0x2f61a9c3d000 + i * 0x1b3).toString(16)}`,
    temp: 33 + ((i * 3) % 5),
    memTemp: 40 + ((i * 2) % 4),
    power: 71 + ((i * 5) % 9),
    cap: 700,
    memUsed: 4,
    memTotal: 81559,
    util: 0,
    perf: 'P0',
    pers: 'On',
    mig: 'Disabled',
    migPending: 'Disabled',
    gen: 5, genMax: 5, width: 16, widthMax: 16,
    sm: 1980, smMax: 1980, memClock: 2619,
    ecc: 0,
    vbios: '96.00.99.00.01',
    fabric: 'Completed', fabricStatus: 'Success',
    reasons: {},
    ...base,
    ...(overrides[i] || {}),
  }))
}

const pad = (s, n) => String(s).padEnd(n)
const lpad = (s, n) => String(s).padStart(n)
const cell = (left, right, w) => left + ' '.repeat(Math.max(1, w - left.length - right.length)) + right

export function smiTable(gpus, { driver = '550.90.07', cuda = '12.4', date = 'Tue Oct 14 10:14:02 2025', procs = [], header = '' } = {}) {
  const L = []
  if (header) L.push(header)
  L.push(`${date}       `)
  L.push('+-----------------------------------------------------------------------------------------+')
  L.push('|' + cell(` NVIDIA-SMI ${driver}`, `Driver Version: ${driver}      CUDA Version: ${cuda}     `, 89) + '|')
  L.push('|-----------------------------------------+------------------------+----------------------+')
  L.push('| GPU  Name                 Persistence-M | Bus-Id          Disp.A | Volatile Uncorr. ECC |')
  L.push('| Fan  Temp   Perf          Pwr:Usage/Cap |           Memory-Usage | GPU-Util  Compute M. |')
  L.push('|                                         |                        |               MIG M. |')
  L.push('|=========================================+========================+======================|')
  for (const g of gpus) {
    L.push('|' + cell(`${lpad(g.index, 4)}  ${g.name}`, `${g.pers}  `, 41) + '|' + `${lpad(g.bus, 19)} Off ` + '|' + `${lpad(g.ecc, 21)} ` + '|')
    L.push('|' + cell(` N/A   ${lpad(g.temp + 'C', 3)}    ${g.perf}`, `${lpad(g.power + 'W', 4)} / ${lpad(g.cap + 'W', 5)} `, 41) + '|' + lpad(`${g.memUsed}MiB / ${g.memTotal}MiB `, 24) + '|' + `${lpad(g.util + '%', 8)}${lpad('Default', 13)} ` + '|')
    L.push('|' + ' '.repeat(41) + '|' + ' '.repeat(24) + '|' + `${lpad(g.mig, 21)} ` + '|')
    L.push('+-----------------------------------------+------------------------+----------------------+')
  }
  L.push('')
  L.push('+-----------------------------------------------------------------------------------------+')
  L.push('| Processes:                                                                              |')
  L.push('|  GPU   GI   CI        PID   Type   Process name                              GPU Memory |')
  L.push('|        ID   ID                                                               Usage      |')
  L.push('|=========================================================================================|')
  if (!procs.length) L.push('|  No running processes found                                                             |')
  for (const p of procs) {
    L.push('|' + cell(`${lpad(p.gpu, 5)}   N/A  N/A  ${lpad(p.pid, 9)}      ${p.type || 'C'}   ${p.name}`, `${p.mem}MiB `, 89) + '|')
  }
  L.push('+-----------------------------------------------------------------------------------------+')
  return L.join('\n')
}

/* --query-gpu ---------------------------------------------------------- */

const REASON_BITS = { idle: 0x1, appClocks: 0x2, swPower: 0x4, hwSlowdown: 0x8, syncBoost: 0x10, swThermal: 0x20, hwThermal: 0x40, hwPowerBrake: 0x80 }
const reasonMask = (r) => Object.entries(REASON_BITS).reduce((m, [k, v]) => (r[k] ? m | v : m), 0)

const FIELDS = {
  index: (g) => g.index,
  name: (g) => g.name,
  'pci.bus_id': (g) => g.bus,
  serial: (g) => g.serial,
  uuid: (g) => g.uuid,
  'temperature.gpu': (g) => g.temp,
  'temperature.memory': (g) => g.memTemp,
  'power.draw': (g, u) => `${g.power.toFixed ? g.power.toFixed(2) : g.power}${u ? '' : ' W'}`,
  'power.limit': (g, u) => `${g.cap.toFixed(2)}${u ? '' : ' W'}`,
  'clocks.sm': (g, u) => `${g.sm}${u ? '' : ' MHz'}`,
  'clocks.max.sm': (g, u) => `${g.smMax}${u ? '' : ' MHz'}`,
  'clocks.mem': (g, u) => `${g.memClock}${u ? '' : ' MHz'}`,
  'utilization.gpu': (g, u) => `${g.util}${u ? '' : ' %'}`,
  'memory.used': (g, u) => `${g.memUsed}${u ? '' : ' MiB'}`,
  'memory.total': (g, u) => `${g.memTotal}${u ? '' : ' MiB'}`,
  'pcie.link.gen.current': (g) => g.gen,
  'pcie.link.gen.gpucurrent': (g) => g.gen,
  'pcie.link.gen.max': (g) => g.genMax,
  'pcie.link.width.current': (g) => g.width,
  'pcie.link.width.max': (g) => g.widthMax,
  'ecc.errors.uncorrected.volatile.total': (g) => g.ecc,
  'persistence_mode': (g) => g.pers === 'On' ? 'Enabled' : 'Disabled',
  'mig.mode.current': (g) => g.mig,
  'mig.mode.pending': (g) => g.migPending,
  'vbios_version': (g) => g.vbios,
  'driver_version': (g, u, d) => d,
  'clocks_event_reasons.active': (g) => '0x' + reasonMask(g.reasons).toString(16).padStart(16, '0'),
  'clocks_throttle_reasons.active': (g) => '0x' + reasonMask(g.reasons).toString(16).padStart(16, '0'),
  'clocks_event_reasons.hw_thermal_slowdown': (g) => (g.reasons.hwThermal ? 'Active' : 'Not Active'),
  'clocks_event_reasons.hw_power_brake_slowdown': (g) => (g.reasons.hwPowerBrake ? 'Active' : 'Not Active'),
  'clocks_event_reasons.sw_power_cap': (g) => (g.reasons.swPower ? 'Active' : 'Not Active'),
}
const UNIT_HEADER = { 'power.draw': ' [W]', 'power.limit': ' [W]', 'clocks.sm': ' [MHz]', 'clocks.max.sm': ' [MHz]', 'clocks.mem': ' [MHz]', 'utilization.gpu': ' [%]', 'memory.used': ' [MiB]', 'memory.total': ' [MiB]' }
export const QUERY_FIELDS = Object.keys(FIELDS)

/** Matcher for any nvidia-smi --query-gpu=... --format=csv[,noheader][,nounits] [-i N]. */
export const QUERY_GPU_RE = /^nvidia-smi (?=.*--query-gpu[= ])(?=.*--format[= ]).*$/

export function queryGpu(gpus, line, { driver = '550.90.07', missing = [] } = {}) {
  const q = /--query-gpu[= ](\S+)/.exec(line)
  const f = /--format[= ](\S+)/.exec(line)
  const fmt = f[1].split(',')
  if (fmt[0] !== 'csv') return `"${f[1]}" is not a valid format. Use --format=csv`
  const noheader = fmt.includes('noheader')
  const nounits = fmt.includes('nounits')
  const fields = q[1].split(',').filter(Boolean)
  for (const name of fields) {
    if (!FIELDS[name]) return `Field "${name}" is not a valid field to query.`
  }
  const sel = /(?:^| )(?:-i|--id)[= ](\S+)/.exec(line)
  let rows = gpus
  if (sel) {
    const ids = sel[1].split(',')
    rows = gpus.filter((g) => ids.includes(String(g.index)) || ids.some((x) => g.bus.toLowerCase().endsWith(x.toLowerCase())))
    if (!rows.length) return `No devices were found matching ${sel[1]}`
  }
  const out = []
  if (missing.length) out.push(...missing)
  if (!noheader) out.push(fields.map((n) => n + (nounits ? '' : UNIT_HEADER[n] || '')).join(', '))
  for (const g of rows) out.push(fields.map((n) => FIELDS[n](g, nounits, driver)).join(', '))
  return out.join('\n')
}

/** nvidia-smi -L */
export const smiList = (gpus) => gpus.map((g) => `GPU ${g.index}: ${g.name} (UUID: ${g.uuid})`).join('\n')

/* nvidia-smi -q sections ----------------------------------------------- */

const kv = (indent, k, v) => `${' '.repeat(indent)}${pad(k, 42 - indent)}: ${v}`
const act = (b) => (b ? 'Active' : 'Not Active')

function qHeader(gpus, driver, date) {
  return [
    '',
    '==============NVSMI LOG==============',
    '',
    kv(0, 'Timestamp', date),
    kv(0, 'Driver Version', driver),
    kv(0, 'CUDA Version', '12.4'),
    '',
    kv(0, 'Attached GPUs', gpus.length),
  ]
}

export function sectionPerformance(g) {
  const r = g.reasons
  return [
    kv(4, 'Performance State', g.perf),
    '    Clocks Event Reasons',
    kv(8, 'Idle', act(r.idle)),
    kv(8, 'Applications Clocks Setting', act(r.appClocks)),
    kv(8, 'SW Power Cap', act(r.swPower)),
    kv(8, 'HW Slowdown', act(r.hwSlowdown || r.hwThermal || r.hwPowerBrake)),
    kv(12, 'HW Thermal Slowdown', act(r.hwThermal)),
    kv(12, 'HW Power Brake Slowdown', act(r.hwPowerBrake)),
    kv(8, 'Sync Boost', act(r.syncBoost)),
    kv(8, 'SW Thermal Slowdown', act(r.swThermal)),
    kv(8, 'Display Clock Setting', act(false)),
    kv(4, 'Sparse Operation Mode', 'N/A'),
  ]
}

export function sectionTemperature(g) {
  return [
    '    Temperature',
    kv(8, 'GPU Current Temp', `${g.temp} C`),
    kv(8, 'GPU T.Limit Temp', `${Math.max(0, 87 - g.temp)} C`),
    kv(8, 'GPU Shutdown T.Limit Temp', '-5 C'),
    kv(8, 'GPU Slowdown T.Limit Temp', '-2 C'),
    kv(8, 'GPU Max Op T.Limit Temp', '0 C'),
    kv(8, 'GPU Target Temperature', 'N/A'),
    kv(8, 'Memory Current Temp', `${g.memTemp} C`),
    kv(8, 'Memory Max Operating Temp', '95 C'),
  ]
}

export function sectionPower(g) {
  return [
    '    GPU Power Readings',
    kv(8, 'Power Draw', `${Number(g.power).toFixed(2)} W`),
    kv(8, 'Current Power Limit', `${g.cap.toFixed(2)} W`),
    kv(8, 'Requested Power Limit', `${g.cap.toFixed(2)} W`),
    kv(8, 'Default Power Limit', '700.00 W'),
    kv(8, 'Min Power Limit', '200.00 W'),
    kv(8, 'Max Power Limit', '700.00 W'),
  ]
}

export function sectionRowRemap(g) {
  const r = g.remap || {}
  return [
    '    Remapped Rows',
    kv(8, 'Correctable Error', r.corr || 0),
    kv(8, 'Uncorrectable Error', r.uncorr || 0),
    kv(8, 'Pending', r.pending ? 'Yes' : 'No'),
    kv(8, 'Remapping Failure Occurred', r.failure ? 'Yes' : 'No'),
    '        Bank Remap Availability Histogram',
    kv(12, 'Max', `${r.max ?? 640} bank(s)`),
    kv(12, 'High', `${r.high ?? 0} bank(s)`),
    kv(12, 'Partial', `${r.partial ?? 0} bank(s)`),
    kv(12, 'Low', `${r.low ?? 0} bank(s)`),
    kv(12, 'None', `${r.none ?? 0} bank(s)`),
  ]
}

export function sectionEcc(g) {
  const e = g.eccDetail || {}
  const v = e.volatile || {}
  const a = e.aggregate || {}
  return [
    '    ECC Mode',
    kv(8, 'Current', 'Enabled'),
    kv(8, 'Pending', 'Enabled'),
    '    ECC Errors',
    '        Volatile',
    kv(12, 'SRAM Correctable', v.sramCorr || 0),
    kv(12, 'SRAM Uncorrectable Parity', 0),
    kv(12, 'SRAM Uncorrectable SEC-DED', 0),
    kv(12, 'DRAM Correctable', v.dramCorr || 0),
    kv(12, 'DRAM Uncorrectable', v.dramUncorr || 0),
    '        Aggregate',
    kv(12, 'SRAM Correctable', a.sramCorr || 0),
    kv(12, 'SRAM Uncorrectable Parity', 0),
    kv(12, 'SRAM Uncorrectable SEC-DED', 0),
    kv(12, 'DRAM Correctable', a.dramCorr || 0),
    kv(12, 'DRAM Uncorrectable', a.dramUncorr || 0),
    kv(12, 'SRAM Threshold Exceeded', 'No'),
  ]
}

export function sectionPci(g) {
  const [, bus] = g.bus.split(':')
  return [
    '    PCI',
    kv(8, 'Bus', `0x${bus}`),
    kv(8, 'Device', '0x00'),
    kv(8, 'Domain', '0x0000'),
    kv(8, 'Device Id', '0x233010DE'),
    kv(8, 'Bus Id', g.bus),
    kv(8, 'Sub System Id', '0x16C110DE'),
    '        GPU Link Info',
    '            PCIe Generation',
    kv(16, 'Max', g.genMax),
    kv(16, 'Current', g.gen),
    kv(16, 'Device Current', g.gen),
    kv(16, 'Device Max', g.genMax),
    kv(16, 'Host Max', 5),
    '            Link Width',
    kv(16, 'Max', `${g.widthMax}x`),
    kv(16, 'Current', `${g.width}x`),
  ]
}

const SECTIONS = {
  PERFORMANCE: sectionPerformance,
  TEMPERATURE: sectionTemperature,
  POWER: sectionPower,
  ROW_REMAPPER: sectionRowRemap,
  ECC: sectionEcc,
}

/** nvidia-smi -q [-d A,B] [-i N] for the sections above, or a condensed full -q. */
export const SMI_Q_RE = /^nvidia-smi(?=.* -q(?: |$))(?: -q| -d [A-Za-z_,]+| -i \d)+$/

export function smiQ(gpus, line, { driver = '550.90.07', date = 'Tue Oct 14 10:16:40 2025' } = {}) {
  const d = /-d ([A-Za-z_,]+)/.exec(line)
  const i = /-i (\d)/.exec(line)
  const rows = i ? gpus.filter((g) => String(g.index) === i[1]) : gpus
  if (!rows.length) return `No devices were found matching ${i[1]}`
  const wanted = d ? d[1].toUpperCase().split(',').filter(Boolean) : null
  if (wanted) {
    for (const w of wanted) if (!SECTIONS[w]) return `Invalid display option "${w}". Supported in this lab: ${Object.keys(SECTIONS).join(', ')}`
  }
  const L = qHeader(gpus, driver, date)
  for (const g of rows) {
    L.push(`GPU ${g.bus}`)
    if (wanted) {
      for (const w of wanted) L.push(...SECTIONS[w](g))
    } else {
      L.push(
        kv(4, 'Product Name', g.name),
        kv(4, 'Product Brand', 'NVIDIA'),
        kv(4, 'Product Architecture', 'Hopper'),
        kv(4, 'Persistence Mode', g.pers === 'On' ? 'Enabled' : 'Disabled'),
        '    MIG Mode',
        kv(8, 'Current', g.mig),
        kv(8, 'Pending', g.migPending),
        kv(4, 'Serial Number', g.serial),
        kv(4, 'GPU UUID', g.uuid),
        kv(4, 'Minor Number', g.index),
        kv(4, 'VBIOS Version', g.vbios),
        '    Fabric',
        kv(8, 'State', g.fabric),
        kv(8, 'Status', g.fabricStatus),
        ...sectionPci(g),
        ...sectionPerformance(g),
        ...sectionTemperature(g),
        ...sectionPower(g),
        ...sectionRowRemap(g),
      )
    }
    L.push('')
  }
  return L.join('\n')
}

/* dcgmi diag ------------------------------------------------------------ */

const DIAG_W1 = 27
const DIAG_W2 = 48
const drow = (a, b) => `| ${pad(a, DIAG_W1 - 1)}| ${pad(b, DIAG_W2 - 1)}|`
const dsec = (name) => `+-----  ${name}  ${'-'.repeat(DIAG_W1 - name.length - 9)}+${'-'.repeat(DIAG_W2)}+`

/** results: { 'Test name': 'Pass - All' | 'Fail - GPU: 2' }, warnings: [[label, text]] after a test. */
export function dcgmDiag({ level = 3, version = '3.3.7', driver = '550.90.07', deployment = {}, hardware = {}, integration = {}, stress = {}, notes = {} }) {
  const L = [
    'Successfully ran diagnostic for group.',
    `+${'-'.repeat(DIAG_W1)}+${'-'.repeat(DIAG_W2)}+`,
    drow('Diagnostic', 'Result'),
    `+${'='.repeat(DIAG_W1)}+${'='.repeat(DIAG_W2)}+`,
    `|-----  Metadata  ${'-'.repeat(DIAG_W1 - 17)}+${'-'.repeat(DIAG_W2)}|`,
    drow('DCGM Version', version),
    drow('Driver Version Detected', driver),
    drow('GPU Device IDs Detected', '2330,2330,2330,2330,2330,2330,2330,2330'),
  ]
  const block = (name, tests) => {
    L.push(dsec(name))
    for (const [t, r] of Object.entries(tests)) {
      L.push(drow(t, r))
      for (const w of notes[t] || []) {
        // wrap long warnings across rows the way dcgmi does
        const words = w.text.split(' ')
        let cur = ''
        let first = true
        for (const word of words) {
          if ((cur + ' ' + word).trim().length > DIAG_W2 - 2) {
            L.push(drow(first ? w.label : '', cur.trim())); cur = ''; first = false
          }
          cur += ' ' + word
        }
        if (cur.trim()) L.push(drow(first ? w.label : '', cur.trim()))
      }
    }
  }
  block('Deployment', {
    Denylist: 'Pass', 'NVML Library': 'Pass', 'CUDA Main Library': 'Pass', 'Permissions and OS Blocks': 'Pass',
    'Persistence Mode': 'Pass', 'Environment Variables': 'Pass', 'Page Retirement/Row Remap': 'Pass',
    'Graphics Processes': 'Pass', Inforom: 'Pass', ...deployment,
  })
  if (level >= 2) block('Integration', { PCIe: 'Pass - All', ...integration })
  if (level >= 2) block('Hardware', { 'GPU Memory': 'Pass - All', ...(level >= 3 ? { Diagnostic: 'Pass - All' } : {}), ...hardware })
  if (level >= 3) block('Stress', { 'Targeted Stress': 'Pass - All', 'Targeted Power': 'Pass - All', 'Memory Bandwidth': 'Pass - All', ...stress })
  L.push(`+${'-'.repeat(DIAG_W1)}+${'-'.repeat(DIAG_W2)}+`)
  return L.join('\n')
}

/* misc ------------------------------------------------------------------ */

/** Deterministic pseudo-random jitter so outputs stay identical between runs. */
export function jitter(seed, spread) {
  const x = Math.sin(seed * 12.9898) * 43758.5453
  return (x - Math.floor(x) - 0.5) * 2 * spread
}
