import { makeGpus, smiTable, queryGpu, QUERY_GPU_RE, smiQ, SMI_Q_RE, dcgmDiag } from './_sim.js'

const gpus = makeGpus({
  2: {
    remap: { uncorr: 1, pending: true, high: 1, max: 639 },
    eccDetail: { volatile: { dramUncorr: 1 }, aggregate: { dramUncorr: 1 } },
    ecc: 1,
  },
  5: {
    remap: { corr: 2, max: 638, high: 2 },
    eccDetail: { volatile: { dramCorr: 0, sramCorr: 3 }, aggregate: { dramCorr: 214, sramCorr: 41 } },
  },
  6: {
    remap: { uncorr: 8, failure: true, max: 0, high: 0, partial: 0, low: 0, none: 640 },
    eccDetail: { volatile: { dramUncorr: 2 }, aggregate: { dramUncorr: 17, dramCorr: 9 } },
    ecc: 2,
  },
})

const DIAG = dcgmDiag({
  level: 3,
  deployment: { 'Page Retirement/Row Remap': 'Fail - GPU: 2, 6' },
  hardware: { 'GPU Memory': 'Fail - GPU: 6' },
  notes: {
    'Page Retirement/Row Remap': [
      { label: 'Warning', text: 'GPU 2 has uncorrectable memory errors and row remappings are pending. Run nvidia-smi -r to reset the GPU.' },
      { label: 'Warning', text: 'GPU 6 had uncorrectable memory errors and row remapping failed. The GPU should be replaced.' },
    ],
    'GPU Memory': [{ label: 'Warning', text: 'GPU 6 Encountered 2 uncorrectable DRAM errors during the memory test.' }],
  },
})

const DMESG = `[Mon Oct 20 18:22:41 2025] NVRM: loading NVIDIA UNIX Open Kernel Module for x86_64  550.90.07  Release Build  (dvs-builder@U16-I3-B03-4-3)  Fri May 31 09:35:42 UTC 2024
[Tue Oct 21 04:10:12 2025] NVRM: Xid (PCI:0000:3a:00): 48, pid=60122, name=python3, An uncorrectable double bit error (DBE) has been detected on GPU in the framebuffer at partition 6, subpartition 0.
[Tue Oct 21 04:10:12 2025] NVRM: Xid (PCI:0000:3a:00): 63, pid='<unknown>', name=<unknown>, Row Remapper: New row (0x00000000003d2a40) marked for remapping, reset gpu to activate.
[Tue Oct 21 04:10:13 2025] NVRM: Xid (PCI:0000:3a:00): 45, pid=60122, name=python3, Ch 00000008
[Tue Oct 21 11:47:30 2025] NVRM: Xid (PCI:0000:ba:00): 48, pid=71344, name=dcgmproftester, An uncorrectable double bit error (DBE) has been detected on GPU in the framebuffer at partition 2, subpartition 1.
[Tue Oct 21 11:47:30 2025] NVRM: Xid (PCI:0000:ba:00): 64, pid='<unknown>', name=<unknown>, Row Remapper Error: Failed to remap row (0x00000000001e7f00) in bank 11 of partition 2. All remapping resources are exhausted.
[Tue Oct 21 11:47:31 2025] NVRM: Xid (PCI:0000:ba:00): 45, pid=71344, name=dcgmproftester, Ch 00000010`

const REMAP_CSV = 'gpu_bus_id, remapped_rows.correctable, remapped_rows.uncorrectable, remapped_rows.pending, remapped_rows.failure\n' +
  gpus.map((g) => {
    const r = g.remap || {}
    return `${g.bus}, ${r.corr || 0}, ${r.uncorr || 0}, ${r.pending ? 'Yes' : 'No'}, ${r.failure ? 'Yes' : 'No'}`
  }).join('\n')

export default {
  id: 'row-remap',
  moduleId: 'troubleshoot',
  title: 'Reset or RMA? Reading the row remapper',
  difficulty: 'Hard',
  minutes: 15,
  host: 'dgx-node19',
  ticket: 'INC-20471',
  from: 'Operations on-call',
  briefing: [
    "dgx-node19 is drained after a training job died overnight. The post-incident [[dcgmi-diag|dcgmi diag -r 3]] fails, and the vendor support portal wants to know exactly which GPUs you are sending back.",
    "RMAs take weeks, so do not replace a GPU that only needs a reset, and do not return a GPU to service that cannot recover. Read the evidence and decide for each failing GPU.",
  ],
  goal: 'Choose the correct action for the GPUs on this node.',
  commands: [
    { match: /^dcgmi diag -r 3$|^dcgmi diag --run 3$|^dcgmi diag -r 3 -j$/, usage: 'dcgmi diag -r 3', example: 'dcgmi diag -r 3', desc: 'DCGM level 3 diagnostic (about 15 min, instant here)', out: DIAG },
    { match: 'nvidia-smi', usage: 'nvidia-smi', desc: 'GPU summary table', out: () => smiTable(gpus, { date: 'Tue Oct 21 13:02:51 2025' }) },
    { match: SMI_Q_RE, usage: 'nvidia-smi -q -d ROW_REMAPPER|ECC [-i N]', example: 'nvidia-smi -q -d ROW_REMAPPER', desc: 'Row remapping or ECC detail per GPU', out: ({ line }) => smiQ(gpus, line, { date: 'Tue Oct 21 13:03:12 2025' }) },
    { match: /^nvidia-smi --query-remapped-rows=\S+ --format=csv(,noheader)?$/, usage: 'nvidia-smi --query-remapped-rows=gpu_bus_id,remapped_rows.correctable,remapped_rows.uncorrectable,remapped_rows.pending,remapped_rows.failure --format=csv', example: 'nvidia-smi --query-remapped-rows=gpu_bus_id,remapped_rows.correctable,remapped_rows.uncorrectable,remapped_rows.pending,remapped_rows.failure --format=csv', desc: 'Remap summary, one row per GPU', out: REMAP_CSV },
    { match: QUERY_GPU_RE, usage: 'nvidia-smi --query-gpu=<fields> --format=csv', example: 'nvidia-smi --query-gpu=index,pci.bus_id,serial,ecc.errors.uncorrected.volatile.total --format=csv', desc: 'Per-GPU fields', out: ({ line }) => queryGpu(gpus, line) },
    { match: /^dmesg( -T)?$/, usage: 'dmesg -T', desc: 'Kernel ring buffer', out: DMESG },
  ],
  hints: [
    { text: 'Start with the diagnostic summary and its warnings. Note which GPUs fail and in which test.', try: 'dcgmi diag -r 3' },
    { text: 'For each failing GPU, look at **Pending** and **Remapping Failure Occurred** in the row remapper section.', try: 'nvidia-smi -q -d ROW_REMAPPER' },
    { text: 'Xid 63 means a row was marked for remapping and needs a reset. Xid 64 means remapping failed. A high count of *correctable* errors on its own is not an RMA reason.', try: 'dmesg -T | grep -E "Xid.*(63|64)"' },
  ],
  answer: {
    type: 'choice',
    q: 'What is the correct action for dgx-node19?',
    options: [
      'RMA GPU 2 and GPU 6: both have uncorrectable memory errors.',
      'Reset GPU 2 to apply its pending remap and re-run the diagnostic; open an RMA for GPU 6, whose remapping failed.',
      'Reset GPU 2 and GPU 6, re-run the diagnostic, and return the node to service if it passes.',
      'RMA GPU 5: it has by far the most corrected ECC errors, which means its memory is wearing out.',
    ],
    correct: 1,
    wrong: 'Look at each GPU separately: Pending: Yes and Remapping Failure Occurred: Yes lead to different actions.',
  },
  debrief: {
    trail: [
      '`dcgmi diag -r 3` fails `Page Retirement/Row Remap` for GPUs 2 and 6, and `GPU Memory` for GPU 6 only. Its warnings already hint at the two different outcomes.',
      'GPU 2 (bus 3A): one uncorrectable error, `Pending: Yes`, `Remapping Failure Occurred: No`, and a full bank histogram. dmesg shows Xid 48 followed by Xid 63 `reset gpu to activate`. A reset applies the remap.',
      'GPU 6 (bus BA): `Remapping Failure Occurred: Yes`, all banks in `None`, Xid 64 `All remapping resources are exhausted`, and fresh DBEs during the memory test. It cannot repair itself any more.',
      'GPU 5 is the red herring: hundreds of aggregate corrected errors and two correctable remaps, but nothing pending, no failure, and it passes every test. Corrected errors mean ECC is doing its job.',
    ],
    takeaway: "Row remapping (A100, H100 and later): **Pending: Yes** means reset the GPU (`nvidia-smi -i 2 -r` with the node drained, or reboot), then confirm the remap is no longer pending and re-run `dcgmi diag -r 3`. **Remapping Failure Occurred: Yes** (Xid 64) means replace the GPU. Record the serial with `nvidia-smi --query-gpu=index,pci.bus_id,serial` for the [[rma|RMA]]. Never disable ECC to make errors go away.",
  },
}
