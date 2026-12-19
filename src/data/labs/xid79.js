import { makeGpus, smiTable, queryGpu, QUERY_GPU_RE, smiQ, SMI_Q_RE } from './_sim.js'

const gpus = makeGpus()

const BOOTS = `IDX BOOT ID                          FIRST ENTRY                 LAST ENTRY
 -2 6b1f0c2e9a7d4e43b1c0f3a2d9e8c711 Thu 2025-10-02 06:11:40 UTC Thu 2025-10-09 11:20:13 UTC
 -1 e3a9d17b52c84f6fa0b2c9d3e4f51a28 Thu 2025-10-09 11:22:02 UTC Wed 2025-10-15 02:31:55 UTC
  0 0c7d2f81ab3e4c9d8e1f6a5b4c3d2e10 Wed 2025-10-15 03:05:17 UTC Wed 2025-10-15 09:44:02 UTC`

// Current boot: clean (the node was power-cycled by on-call after the crash).
const DMESG_NOW = `[Wed Oct 15 03:05:17 2025] Linux version 5.15.0-1063-nvidia (buildd@lcy02-amd64-031) (gcc (Ubuntu 11.4.0-1ubuntu1~22.04) 11.4.0)
[Wed Oct 15 03:05:31 2025] NVRM: loading NVIDIA UNIX Open Kernel Module for x86_64  550.90.07  Release Build  (dvs-builder@U16-I3-B03-4-3)  Fri May 31 09:35:42 UTC 2024
[Wed Oct 15 03:05:33 2025] nvidia-modeset: Loading NVIDIA UNIX Open Kernel Mode Setting Driver for x86_64  550.90.07
[Wed Oct 15 03:05:34 2025] nvidia-nvswitch0: open (major=509)
[Wed Oct 15 03:05:41 2025] mlx5_core 0000:1a:00.0: firmware version: 28.39.1002`

// Previous boot, kernel messages only. Includes the crash and an older, unrelated user error.
const KERNEL_PREV = `Oct 13 16:42:09 dgx-node07 kernel: NVRM: Xid (PCI:0000:2a:00): 13, pid=31877, name=python3, Graphics SM Warp Exception on (GPC 1, TPC 4, SM 1): Illegal Instruction Encoding
Oct 13 16:42:09 dgx-node07 kernel: NVRM: Xid (PCI:0000:2a:00): 13, pid=31877, name=python3, Graphics Exception: ESR 0x50c730=0x2000d 0x50c734=0x0 0x50c728=0xc81eb60 0x50c72c=0x1174
Oct 13 16:42:10 dgx-node07 kernel: NVRM: Xid (PCI:0000:2a:00): 43, pid=31877, name=python3, Ch 00000010
Oct 15 02:14:07 dgx-node07 kernel: NVRM: GPU at PCI:0000:9a:00: GPU-e5a98e2a-41d7-6b0c-9a3e-2f61a9c3d6cc
Oct 15 02:14:07 dgx-node07 kernel: NVRM: GPU Board Serial Number: 1654922000046
Oct 15 02:14:07 dgx-node07 kernel: NVRM: Xid (PCI:0000:9a:00): 79, pid=48113, name=python3, GPU has fallen off the bus.
Oct 15 02:14:07 dgx-node07 kernel: NVRM: GPU 0000:9a:00.0: GPU has fallen off the bus.
Oct 15 02:14:07 dgx-node07 kernel: pcieport 0000:98:01.0: AER: Uncorrected (Fatal) error received: 0000:98:01.0
Oct 15 02:14:07 dgx-node07 kernel: pcieport 0000:98:01.0: PCIe Bus Error: severity=Uncorrected (Fatal), type=Transaction Layer, (Receiver ID)
Oct 15 02:14:08 dgx-node07 kernel: NVRM: Xid (PCI:0000:2a:00): 45, pid=48113, name=python3, Ch 00000008
Oct 15 02:14:08 dgx-node07 kernel: NVRM: Xid (PCI:0000:5d:00): 45, pid=48113, name=python3, Ch 00000008
Oct 15 02:14:08 dgx-node07 kernel: NVRM: Xid (PCI:0000:db:00): 45, pid=48113, name=python3, Ch 00000008
Oct 15 02:31:55 dgx-node07 kernel: ipmi_si IPI0001:00: IPMI message handler: BMC power cycle requested`

const JOB_LOG = `[rank5]:[E1015 02:14:07.912] ProcessGroupNCCL.cpp:1316] [PG 0 Rank 5] NCCL watchdog thread terminated with exception: CUDA error: unspecified launch failure
dgx-node07:48113:48290 [4] NCCL INFO [Service thread] Connection closed by localRank 4
dgx-node07:48113:48290 [4] include/alloc.h:125 NCCL WARN Cuda failure 'unspecified launch failure'
terminate called after throwing an instance of 'c10::DistBackendError'
srun: error: dgx-node07: task 5: Aborted (core dumped)`

export default {
  id: 'xid79',
  moduleId: 'troubleshoot',
  title: 'Which GPU fell off the bus?',
  difficulty: 'Medium',
  minutes: 12,
  host: 'dgx-node07',
  ticket: 'INC-20455',
  from: 'ML training team',
  briefing: [
    "Training job 48113 crashed at 02:14 last night on dgx-node07 with `CUDA error: unspecified launch failure`. The on-call engineer power-cycled the node through the BMC at 02:31 and it came back with all eight GPUs.",
    "The team wants to know which physical GPU to suspect before the node goes back into the queue. The job log is in `~/job-48113.err`.",
  ],
  goal: 'Give the nvidia-smi index of the GPU that failed.',
  commands: [
    { match: 'nvidia-smi', usage: 'nvidia-smi', desc: 'GPU summary table', out: () => smiTable(gpus, { date: 'Wed Oct 15 09:44:10 2025' }) },
    { match: QUERY_GPU_RE, usage: 'nvidia-smi --query-gpu=<fields> --format=csv', example: 'nvidia-smi --query-gpu=index,pci.bus_id,serial --format=csv', desc: 'Per-GPU fields (index, pci.bus_id, serial, ...)', out: ({ line }) => queryGpu(gpus, line) },
    { match: SMI_Q_RE, usage: 'nvidia-smi -q [-i N]', example: 'nvidia-smi -q -i 4', desc: 'Detailed report for one or all GPUs', out: ({ line }) => smiQ(gpus, line, { date: 'Wed Oct 15 09:44:31 2025' }) },
    { match: /^dmesg( -T)?$/, usage: 'dmesg -T', desc: 'Kernel ring buffer (current boot only)', out: DMESG_NOW },
    { match: 'journalctl --list-boots', usage: 'journalctl --list-boots', desc: 'Boots recorded in the journal', out: BOOTS },
    { match: /^journalctl (-k -b -1|-b -1 -k|-kb -1|--dmesg -b -1|-k -b e3a9d17b52c84f6fa0b2c9d3e4f51a28)( --no-pager)?$/, usage: 'journalctl -k -b -1', example: 'journalctl -k -b -1', desc: 'Kernel messages from the previous boot', out: '-- Logs begin at Thu 2025-10-02 06:11:40 UTC, end at Wed 2025-10-15 09:44:02 UTC. --\n' + KERNEL_PREV },
    { match: /^journalctl -k( -b( 0)?)?( --no-pager)?$/, usage: 'journalctl -k', hidden: true, example: 'journalctl -k', out: DMESG_NOW.replace(/^\[Wed Oct 15 (\S+) 2025\]/gm, 'Oct 15 $1 dgx-node07 kernel:') },
  ],
  files: { 'job-48113.err': JOB_LOG },
  hints: [
    { text: 'The power cycle cleared the kernel ring buffer, so `dmesg` only shows the current boot. The persistent journal still has the previous one.', try: 'journalctl --list-boots' },
    { text: 'Read the kernel messages from the boot that crashed and find the hardware-class [[xid|Xid]]. Note its PCI bus ID.', try: 'journalctl -k -b -1 | grep -i xid' },
    { text: 'Map that bus ID to an index. Careful: the job log talks about NCCL ranks and local ranks, which are not nvidia-smi indexes.', try: 'nvidia-smi --query-gpu=index,pci.bus_id,serial --format=csv' },
  ],
  answer: {
    type: 'text',
    q: 'Which GPU (nvidia-smi index) fell off the bus?',
    placeholder: 'e.g. 2',
    accept: ['4', 'gpu4', 'gpu-4', 'index4', 'gpu index 4'],
    solution: '4',
    evidence: 'Xid (PCI:0000:9a:00): 79',
    wrong: 'Not that one. Find the Xid 79 line, take its bus ID, and look that bus ID up in nvidia-smi.',
  },
  debrief: {
    trail: [
      "`dmesg` is clean because the node was power-cycled. `journalctl --list-boots` and `journalctl -k -b -1` recover the previous boot's kernel log.",
      'At 02:14:07: `NVRM: Xid (PCI:0000:9a:00): 79 ... GPU has fallen off the bus`, with a fatal PCIe AER error on the upstream port 0000:98:01.0. The log also records the board serial number 1654922000046.',
      '`nvidia-smi --query-gpu=index,pci.bus_id,serial` maps bus 00000000:9A:00.0 to **index 4**, serial 1654922000046.',
      'Red herrings: the Xid 45 lines on other GPUs are follow-on cleanup when the job was killed. The Xid 13/43 on 0000:2a:00 two days earlier are application errors from a different process.',
      "The job log mentions rank 5 and local rank 4. Ranks are the job's own numbering and can be remapped by CUDA_VISIBLE_DEVICES, so never use them as hardware IDs.",
    ],
    takeaway: "[[gpu-fell-off-bus|Xid 79]] is a hardware-class fault: [[node-drain|drain]] the node, collect `nvidia-bug-report.sh`, and check BMC SEL, power and thermals for that GPU. If it happens again on the same bus ID and serial, RMA it. Always identify the GPU by bus ID and serial, because a reboot or a missing GPU can change indexes. And remember that a reboot clears dmesg: use the persistent journal.",
  },
}
