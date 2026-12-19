import { makeGpus, smiTable, queryGpu, QUERY_GPU_RE, smiQ, SMI_Q_RE } from './_sim.js'

// HPL is running: every GPU is power-braked by the baseboard, not by its own limit.
const gpus = makeGpus({}, {
  util: 100, power: 431, memUsed: 72818, temp: 61, memTemp: 66, sm: 1335,
  reasons: { hwSlowdown: true, hwPowerBrake: true },
})
gpus.forEach((g, i) => { g.power = 424 + ((i * 7) % 15); g.temp = 59 + (i % 4) })

const SEL = `   1 | 06/02/2025 | 11:20:41 | Event Logging Disabled SEL_Status | Log area reset/cleared | Asserted
   2 | 06/02/2025 | 11:24:03 | System Event #0x6f | OEM System boot event | Asserted
   3 | 07/19/2025 | 03:12:55 | Fan FAN5_R | Lower Critical going low  | Asserted
   4 | 07/19/2025 | 03:13:01 | Fan FAN5_R | Lower Critical going low  | Deasserted
   5 | 07/21/2025 | 14:47:30 | Fan FAN5_R | Device Inserted / Device Present | Asserted
   6 | 09/30/2025 | 09:15:12 | Drive Slot / Bay NVMe_M2_1 | Drive Present | Asserted
   7 | 10/14/2025 | 02:31:47 | Power Supply PSU4_Status | Power Supply AC lost | Asserted
   8 | 10/14/2025 | 02:31:47 | Power Unit PWR_Redundancy | Redundancy Lost | Asserted
   9 | 10/14/2025 | 02:31:48 | Power Unit GPU_PWR_BRAKE | State Asserted | Asserted
  10 | 10/14/2025 | 09:02:10 | Temperature Inlet_Temp | Upper Non-critical going high | Asserted
  11 | 10/14/2025 | 09:04:36 | Temperature Inlet_Temp | Upper Non-critical going high | Deasserted`

const PSU = `PSU0_Status      | 9Ah | ok  | 10.1 | Presence detected
PSU1_Status      | 9Bh | ok  | 10.2 | Presence detected
PSU2_Status      | 9Ch | ok  | 10.3 | Presence detected
PSU3_Status      | 9Dh | ok  | 10.4 | Presence detected
PSU4_Status      | 9Eh | ok  | 10.5 | Presence detected, Power Supply AC lost
PSU5_Status      | 9Fh | ok  | 10.6 | Presence detected
PWR_Redundancy   | A0h | ok  | 19.1 | Redundancy Lost
GPU_PWR_BRAKE    | A1h | ok  | 19.2 | State Asserted`

const FANS = ['FAN1_F', 'FAN1_R', 'FAN2_F', 'FAN2_R', 'FAN3_F', 'FAN3_R', 'FAN4_F', 'FAN4_R', 'FAN5_F', 'FAN5_R', 'FAN6_F', 'FAN6_R']
const FAN = FANS.map((f, i) => `${f.padEnd(17)}| ${(0x30 + i).toString(16).toUpperCase()}h | ok  | 29.${i + 1} | ${(11760 + ((i * 377) % 900))} RPM`).join('\n')

const TEMP = `Inlet_Temp       | 11h | ok  | 64.1 | 27 degrees C
Exhaust_Temp     | 12h | ok  | 64.2 | 52 degrees C
CPU0_Temp        | 13h | ok  |  3.1 | 61 degrees C
CPU1_Temp        | 14h | ok  |  3.2 | 63 degrees C
GPU_Tray_Temp    | 15h | ok  | 66.1 | 44 degrees C
PSU0_Temp        | 16h | ok  | 10.1 | 41 degrees C
PSU4_Temp        | 1Ah | ok  | 10.5 | 29 degrees C`

const DCMI = `
    Instantaneous power reading:                  6148 Watts
    Minimum during sampling period:                812 Watts
    Maximum during sampling period:               6721 Watts
    Average power reading over sample period:     5980 Watts
    IPMI timestamp:                           Tue Oct 14 09:12:44 2025
    Sampling period:                          00000001 Seconds.
    Power reading state is:                   activated
`

export default {
  id: 'psu-sel',
  moduleId: 'bringup',
  title: 'HPL is slow on one node and nobody touched it',
  difficulty: 'Medium',
  minutes: 12,
  host: 'dgx-node12',
  ticket: 'INC-20433',
  from: 'Benchmarking team',
  briefing: [
    "Single-node HPL on dgx-node12 now finishes about 20% below its peers. It passed burn-in last month, and nobody changed its configuration. There are no Xid errors in dmesg and every GPU is visible.",
    "HPL is running right now, so the GPUs are under full load. Find what is limiting the node and decide what should happen next.",
  ],
  goal: 'Work out why the GPUs are running slow and pick the correct next step.',
  commands: [
    { match: 'nvidia-smi', usage: 'nvidia-smi', desc: 'GPU summary table', out: () => smiTable(gpus, { procs: gpus.map((g) => ({ gpu: g.index, pid: 70110 + g.index, name: './xhpl', mem: 72800 })) }) },
    { match: SMI_Q_RE, usage: 'nvidia-smi -q -d PERFORMANCE|POWER|TEMPERATURE', example: 'nvidia-smi -q -d PERFORMANCE', desc: 'Clock event reasons, power, temperature', out: ({ line }) => smiQ(gpus, line) },
    { match: QUERY_GPU_RE, usage: 'nvidia-smi --query-gpu=<fields> --format=csv', example: 'nvidia-smi --query-gpu=index,power.draw,power.limit,clocks.sm,temperature.gpu --format=csv', desc: 'Scripted per-GPU fields', out: ({ line }) => queryGpu(gpus, line) },
    { match: 'ipmitool sel elist', usage: 'ipmitool sel elist', desc: 'BMC System Event Log', out: SEL },
    { match: 'ipmitool sdr type Power Supply', usage: 'ipmitool sdr type "Power Supply"', desc: 'PSU sensors', out: PSU },
    { match: 'ipmitool sdr type Fan', usage: 'ipmitool sdr type Fan', desc: 'Fan sensors', out: FAN },
    { match: 'ipmitool sdr type Temperature', usage: 'ipmitool sdr type Temperature', desc: 'Temperature sensors', out: TEMP },
    { match: 'ipmitool dcmi power reading', usage: 'ipmitool dcmi power reading', desc: 'Chassis power draw', out: DCMI },
    { match: /^dmesg( -T)?$/, usage: 'dmesg -T', desc: 'Kernel ring buffer', out: `[Tue Oct 14 07:58:02 2025] NVRM: loading NVIDIA UNIX x86_64 Kernel Module  550.90.07  Fri May 31 09:35:42 UTC 2024
[Tue Oct 14 07:58:04 2025] nvidia-modeset: Loading NVIDIA Kernel Mode Setting Driver for UNIX platforms  550.90.07
[Tue Oct 14 07:58:09 2025] nvidia-nvswitch: Probing device 0000:e4:00.0, Vendor Id = 0x10de, Device Id = 0x22a3
[Tue Oct 14 08:40:13 2025] xhpl[70110]: segfault at 0 ip 0000000000000000 sp 00007ffd5b3e8a18 error 14 in xhpl[400000+2c000]` },
  ],
  hints: [
    { text: 'Slow but not broken GPUs usually explain themselves in the [[clock-event-reasons|clock event reasons]]. Look at which reason is Active.', try: 'nvidia-smi -q -d PERFORMANCE' },
    { text: '`HW Power Brake Slowdown` is asserted by the board, usually because the system thinks it cannot supply enough power. That evidence lives in the BMC, not the OS.', try: 'ipmitool sel elist' },
    { text: 'Read the SEL with dates in mind. Which events are recent and still Asserted? Then check the PSU sensors.', try: 'ipmitool sdr type "Power Supply"' },
  ],
  answer: {
    type: 'choice',
    q: 'What is limiting dgx-node12, and what should you do next?',
    options: [
      'A fan module failed (FAN5_R). Replace the fan, then rerun HPL.',
      'PSU4 has lost its AC input, so power redundancy is lost and the board is power-braking the GPUs. Check the PDU outlet and cord for PSU4 (replace the PSU if its input is good), then rerun HPL.',
      'Someone lowered the GPU power limit with nvidia-smi -pl. Reset it to 700 W.',
      'The inlet air is too hot and the GPUs are thermally throttling. Raise the CRAC set point.',
    ],
    correct: 1,
    wrong: 'Look again at which clock event reason is Active, and at which SEL events are recent and still Asserted.',
  },
  debrief: {
    trail: [
      '`nvidia-smi -q -d PERFORMANCE` shows `HW Slowdown: Active` with `HW Power Brake Slowdown: Active` on all eight GPUs. `SW Power Cap` and `HW Thermal Slowdown` are Not Active.',
      'Power draw is about 430 W per GPU against a 700 W limit, so this is not the software power limit.',
      '`ipmitool sel elist` shows, on 10/14 at 02:31, `PSU4_Status: Power Supply AC lost`, then `PWR_Redundancy: Redundancy Lost` and `GPU_PWR_BRAKE: State Asserted`, all still Asserted.',
      '`ipmitool sdr type "Power Supply"` confirms PSU4 is present but has no AC input.',
      'Red herrings: the FAN5_R event is from July and was Deasserted (the fan was replaced, see Device Inserted). The inlet temperature warning cleared after two minutes, and the GPUs are only around 60 C.',
    ],
    takeaway: "A redundant PSU losing input keeps the node running but removes headroom, and the baseboard asserts a [[psu-redundancy|power brake]] to stay inside what the remaining supplies can deliver. Read the [[sel|SEL]] with timestamps and Asserted/Deasserted in mind. Check the feed (PDU outlet, cord, breaker) first: 'AC lost' is about the input, not necessarily the supply. A PSU is hot-swappable once you confirm the others can carry the load.",
  },
}
