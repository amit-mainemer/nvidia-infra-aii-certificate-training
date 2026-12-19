/* Eight NDR compute rails (mlx5_0..7) plus two 200GbE storage ports (mlx5_8, mlx5_9). */
const GUID = (i) => `0xa088c20300e8a6${(0xb0 + i * 8).toString(16)}`
const LID = (i) => 112 + i
const BAD = 3 // symbol errors keep climbing on this rail
const STALE = 6 // old errors from a reseat last week, not increasing

function ibstatCa(i) {
  const eth = i >= 8
  return `CA 'mlx5_${i}'
\tCA type: MT4129
\tNumber of ports: 1
\tFirmware version: 28.39.1002
\tHardware version: 0
\tNode GUID: ${GUID(i)}
\tSystem image GUID: ${GUID(i)}
\tPort 1:
\t\tState: Active
\t\tPhysical state: LinkUp
\t\tRate: ${eth ? 200 : 400}
\t\tBase lid: ${eth ? 0 : LID(i)}
\t\tLMC: 0
\t\tSM lid: ${eth ? 0 : 1}
\t\tCapability mask: ${eth ? '0x00010000' : '0xa751e848'}
\t\tPort GUID: ${eth ? '0xa288c2fffee8a6' + (0xb0 + i * 8).toString(16) : GUID(i)}
\t\tLink layer: ${eth ? 'Ethernet' : 'InfiniBand'}`
}

function counters(i, count) {
  if (i === BAD) {
    const sym = 18432 + count * 1271
    return { minutes: (1452.3 + count * 0.7).toFixed(1), eff: 0, effBer: '15E-255', raw: [`${312 + count * 9}`, `${287 + count * 7}`, `${16511 + count * 1203}`, `${301 + count * 8}`], rawBer: '2E-7', sym, symBer: '3E-11', down: 0, recov: 4 + count * 2 }
  }
  if (i === STALE) {
    return { minutes: (8821.6 + count * 0.7).toFixed(1), eff: 0, effBer: '15E-255', raw: ['21', '17', '25', '19'], rawBer: '1E-13', sym: 14, symBer: '1E-15', down: 1, recov: 1 }
  }
  return { minutes: (1452.3 + count * 0.7).toFixed(1), eff: 0, effBer: '15E-255', raw: ['3', '1', '4', '2'].map((x) => String(Number(x) + (i % 3))), rawBer: '1E-14', sym: 0, symBer: '15E-255', down: 0, recov: 0 }
}

const row = (k, v) => `${k.padEnd(35)}: ${v}`

function mlxlink(i, count, withCounters, withEye) {
  if (i >= 8) {
    return [
      'Operational Info', '----------------',
      row('State', 'Active'), row('Physical state', 'LinkUp'), row('Speed', '200G'), row('Width', '4x'),
      row('FEC', 'Standard RS-FEC - RS(528,514)'), row('Loopback Mode', 'No Loopback'), row('Auto Negotiation', 'ON'),
      '', 'Supported Info', '--------------',
      row('Enabled Link Speed (Ext.)', '0x000007f2 (200G_2X,200G_4X,100G_1X,100G_2X,100G_4X,50G_1X,50G_2X,40G,25G,10G,1G)'),
      row('Supported Cable Speed (Ext.)', '0x000002f2 (200G_4X,100G_4X,50G_2X,40G,25G,10G,1G)'),
      '', 'Troubleshooting Info', '--------------------',
      row('Status Opcode', '0'), row('Group Opcode', 'N/A'), row('Recommendation', 'No issue was observed'),
    ].join('\n')
  }
  const L = [
    'Operational Info', '----------------',
    row('State', 'Active'), row('Physical state', 'LinkUp'), row('Speed', 'IB-NDR'), row('Width', '4x'),
    row('FEC', 'Standard LL RS-FEC - RS(271,257)'), row('Loopback Mode', 'No Loopback'), row('Auto Negotiation', 'ON'),
    '', 'Supported Info', '--------------',
    row('Enabled Link Speed', '0x000000f0 (NDR,HDR,EDR,FDR)'), row('Supported Cable Speed', '0x000000f0 (NDR,HDR,EDR,FDR)'),
    '', 'Troubleshooting Info', '--------------------',
    row('Status Opcode', '0'), row('Group Opcode', 'N/A'), row('Recommendation', 'No issue was observed'),
    '', 'Tool Information', '----------------',
    row('Firmware Version', '28.39.1002'), row('amBER Version', '3.4'), row('MFT Version', 'mft 4.28.0-92'),
  ]
  if (withCounters) {
    const c = counters(i, count)
    L.push('', 'Physical Counters and BER Info', '------------------------------',
      row('Time Since Last Clear [Min]', c.minutes),
      row('Effective Physical Errors', c.eff),
      row('Effective Physical BER', c.effBer),
      row('Raw Physical Errors Per Lane', c.raw.join(',')),
      row('Raw Physical BER', c.rawBer),
      row('Symbol Errors', c.sym),
      row('Symbol BER', c.symBer),
      row('Link Down Counter', c.down),
      row('Link Error Recovery Counter', c.recov))
  }
  if (withEye) {
    const grades = i === BAD ? ['118', '121', '41', '116'] : ['122', '119', '124', '120']
    L.push('', 'EYE Opening Info (PAM4)', '-----------------------',
      row('Physical Grade', grades.join(', ')),
      row('Height Eye Opening [mV]', (i === BAD ? ['112', '109', '37', '110'] : ['115', '111', '117', '113']).join(', ')),
      row('Phase  Eye Opening [psec]', (i === BAD ? ['14', '14', '6', '13'] : ['14', '13', '14', '14']).join(', ')))
  }
  return L.join('\n')
}

function perfquery(lid, count) {
  const i = lid - 112
  if (i < 0 || i > 7) return `ibwarn: [${4000 + count}] mad_rpc_open_port: can't open UMAD port ((null):0)\nperfquery: iberror: failed: perfquery: can't resolve destination port ${lid}`
  const c = counters(i, count)
  const f = (k, v) => `${(k + ':').padEnd(33, '.')}${v}`
  return [
    `# Port extended counters: Lid ${lid} port 1 (CapMask: 0x5A00)`,
    f('PortSelect', 1), f('CounterSelect', '0x0000'),
    f('PortXmitData', 9123412290 + i * 1771 + count * 5000), f('PortRcvData', 9123408731 + i * 1771 + count * 5000),
    f('PortXmitPkts', 412377102 + i * 91), f('PortRcvPkts', 412376660 + i * 91),
    f('PortUnicastXmitPkts', 412377102 + i * 91), f('PortUnicastRcvPkts', 412376660 + i * 91),
    f('PortMulticastXmitPkts', 0), f('PortMulticastRcvPkts', 0),
    f('SymbolErrorCounter', Math.min(65535, c.sym)), f('LinkErrorRecoveryCounter', c.recov), f('LinkDownedCounter', c.down),
    f('PortRcvErrors', 0), f('PortRcvRemotePhysicalErrors', 0), f('PortRcvSwitchRelayErrors', 0),
    f('PortXmitDiscards', 0), f('PortXmitConstraintErrors', 0), f('PortRcvConstraintErrors', 0),
    f('LocalLinkIntegrityErrors', 0), f('ExcessiveBufferOverrunErrors', 0), f('VL15Dropped', 0),
    f('PortXmitWait', 1201 + i * 13),
  ].join('\n')
}

export default {
  id: 'ib-symbol-errors',
  moduleId: 'verification',
  title: 'A rail that is up but not healthy',
  difficulty: 'Hard',
  minutes: 15,
  host: 'dgx-node15',
  ticket: 'INC-20488',
  from: 'Cluster acceptance lead',
  briefing: [
    "During the multi-node NCCL burn-in, jobs that include dgx-node15 show short bandwidth dips every few minutes. Every port on the node reports `Active` and `LinkUp`, so the vendor says the cabling is fine.",
    "The node has eight NDR compute rails (mlx5_0 to mlx5_7) and two 200GbE storage ports. Last week a technician reseated one cable on this node. Find the rail that is degrading the burn-in.",
  ],
  goal: 'Name the HCA (mlx5_N) whose link is actively taking errors.',
  commands: [
    { match: 'ibstat', usage: 'ibstat', desc: 'All HCAs, port state and rate', out: Array.from({ length: 10 }, (_, i) => ibstatCa(i)).join('\n') },
    { match: /^ibstat mlx5_(\d)$/, usage: 'ibstat mlx5_<N>', example: 'ibstat mlx5_3', desc: 'One HCA', out: ({ m }) => (Number(m[1]) <= 9 ? ibstatCa(Number(m[1])) : `ibpanic: [${m[1]}] main: 'mlx5_${m[1]}' IB device can't be found`) },
    { match: /^ibstatus$/, usage: 'ibstatus', hidden: true, out: Array.from({ length: 10 }, (_, i) => `Infiniband device 'mlx5_${i}' port 1 status:\n\tdefault gid:\t fe80:0000:0000:0000:${GUID(i).slice(2, 6)}:${GUID(i).slice(6, 10)}:${GUID(i).slice(10, 14)}:${GUID(i).slice(14)}\n\tbase lid:\t 0x${(i >= 8 ? 0 : LID(i)).toString(16)}\n\tsm lid:\t\t 0x${i >= 8 ? 0 : 1}\n\tstate:\t\t 4: ACTIVE\n\tphys state:\t 5: LinkUp\n\trate:\t\t ${i >= 8 ? '200 Gb/sec (4X HDR)' : '400 Gb/sec (4X NDR)'}\n\tlink_layer:\t ${i >= 8 ? 'Ethernet' : 'InfiniBand'}\n`).join('\n') },
    { match: /^mlxlink -d mlx5_(\d)((?: -[a-z]+| --show_eye| --show_ber)*)$/, usage: 'mlxlink -d mlx5_<N> [-c] [-e]', example: 'mlxlink -d mlx5_3 -c', desc: 'Link info; -c adds error counters and BER, -e eye opening', out: ({ m, count }) => {
      const i = Number(m[1])
      if (i > 9) return `-E- Failed to open device: "mlx5_${i}", No such file or directory`
      const flags = m[2] || ''
      return mlxlink(i, count, /-c\b|--show_ber/.test(flags), /-e\b|--show_eye/.test(flags))
    } },
    { match: /^perfquery -x (\d+) 1$|^perfquery -x (\d+)$/, usage: 'perfquery -x <lid> 1', example: 'perfquery -x 115 1', desc: 'Extended port counters by LID', out: ({ m, count }) => perfquery(Number(m[1] || m[2]), count) },
    { match: 'perfquery', usage: 'perfquery', hidden: true, out: ({ count }) => perfquery(112, count) },
    { match: 'mst status -v', usage: 'mst status -v', desc: 'Map mlx5 devices to PCI and network names', out: `MST modules:
------------
    MST PCI module is not loaded
    MST PCI configuration module loaded
PCI devices:
------------
DEVICE_TYPE             MST                           PCI       RDMA            NET                                     NUMA
ConnectX7(rev:0)        /dev/mst/mt4129_pciconf0      1a:00.0   mlx5_0          net-ibp26s0                             0
ConnectX7(rev:0)        /dev/mst/mt4129_pciconf1      2c:00.0   mlx5_1          net-ibp44s0                             0
ConnectX7(rev:0)        /dev/mst/mt4129_pciconf2      3c:00.0   mlx5_2          net-ibp60s0                             0
ConnectX7(rev:0)        /dev/mst/mt4129_pciconf3      5e:00.0   mlx5_3          net-ibp94s0                             0
ConnectX7(rev:0)        /dev/mst/mt4129_pciconf4      9c:00.0   mlx5_4          net-ibp156s0                            1
ConnectX7(rev:0)        /dev/mst/mt4129_pciconf5      ad:00.0   mlx5_5          net-ibp173s0                            1
ConnectX7(rev:0)        /dev/mst/mt4129_pciconf6      bc:00.0   mlx5_6          net-ibp188s0                            1
ConnectX7(rev:0)        /dev/mst/mt4129_pciconf7      dc:00.0   mlx5_7          net-ibp220s0                            1
ConnectX7(rev:0)        /dev/mst/mt4129_pciconf8      a8:00.0   mlx5_8          net-enp168s0f0np0                       1
ConnectX7(rev:0)        /dev/mst/mt4129_pciconf8.1    a8:00.1   mlx5_9          net-enp168s0f1np1                       1` },
  ],
  hints: [
    { text: "`State: Active` only means the link trained. Errors show up in the [[ib-port-counters|port counters]] and BER, so look at those for every compute rail.", try: 'mlxlink -d mlx5_0 -c' },
    { text: 'A non-zero counter is not proof of a current problem: it may be left over from an old event. Run the counter command **twice** on any suspect port and compare.' },
    { text: 'Look at the `Symbol Errors` and `Time Since Last Clear` lines together. Which rail is still climbing? `-e` shows the eye opening per lane.', try: 'mlxlink -d mlx5_3 -c -e' },
  ],
  answer: {
    type: 'text',
    q: 'Which HCA has a link that is actively taking errors?',
    placeholder: 'mlx5_N',
    accept: ['mlx5_3', 'mlx5_3/1', 'mlx5_3:1', 'mlx5_3port1', 'mlx53', 'lid115', '115'],
    solution: 'mlx5_3',
    evidence: "CA 'mlx5_3'",
    wrong: 'Not that one. Did you run the counters twice? An old count that does not move is history, not an active fault.',
  },
  debrief: {
    trail: [
      '`ibstat` shows every compute rail Active at rate 400. The two ports at rate 200 are the Ethernet storage ports (`Link layer: Ethernet`), which is expected: a red herring.',
      '`mlxlink -d mlx5_6 -c` shows 14 symbol errors and one link down, but running it again shows the same numbers. That is the cable reseated last week, and the counters have not been cleared since (about 6 days).',
      '`mlxlink -d mlx5_3 -c` shows over 18,000 symbol errors, a raw BER around 2E-7 and a rising error recovery counter. Running it again shows the count climbing by over a thousand each time. Lane 2 carries almost all of the raw errors.',
      '`-e` shows lane 2 of mlx5_3 with a much lower eye opening than the other lanes. `perfquery -x 115 1` (LID 115) shows the same climbing SymbolErrorCounter.',
      'FEC is still correcting everything (effective errors 0), which is why the link stays up while performance suffers from retries and recovery events.',
    ],
    takeaway: "A link can be Active and still be bad. Check symbol errors and [[ber|BER]] with [[mlxlink|mlxlink]] or [[ib-port-counters|perfquery]], and always sample twice: rising counters are a current fault, static ones are history. For a bad lane, clean and reseat the optics, then swap the cable or transceiver. Clear the counters afterwards (`mlxlink -d mlx5_3 --pc`) and re-check under load.",
  },
}
