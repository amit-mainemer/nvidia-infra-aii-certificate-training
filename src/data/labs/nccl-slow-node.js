import { H100_BUS, jitter } from './_sim.js'

/* Build an nccl-tests all_reduce_perf log in the real layout. */
function ncclLog(node, { minBytes, maxBytes, curve, seed }) {
  const n = 8
  const factor = (2 * (n - 1)) / n
  const L = [
    `# nThread 1 nGpus 8 minBytes ${minBytes} maxBytes ${maxBytes} step: 2(factor) warmup iters: 5 iters: 20 agg iters: 1 validation: 1 graph: 0`,
    '#',
    '# Using devices',
    ...H100_BUS.map((b, i) => `#  Rank  ${i} Group  0 Pid  ${20931 + seed * 3} on ${node.padStart(10)} device  ${i} [0x${b}] NVIDIA H100 80GB HBM3`),
    '#',
    '#                                                              out-of-place                       in-place          ',
    '#       size         count      type   redop    root     time   algbw   busbw #wrong     time   algbw   busbw #wrong',
    '#        (B)    (elements)                               (us)  (GB/s)  (GB/s)            (us)  (GB/s)  (GB/s)       ',
  ]
  const rows = []
  for (let size = minBytes, k = 0; size <= maxBytes; size *= 2, k++) {
    const target = curve(size)
    const fmt = (bus, salt) => {
      const b = Math.max(0.01, bus + jitter(seed * 97 + k * 7 + salt, bus * 0.008))
      const alg = b / factor
      const time = size / (alg * 1e3)
      return [time.toFixed(time < 1000 ? 2 : 1).padStart(8), alg.toFixed(2).padStart(7), b.toFixed(2).padStart(7), '0'.padStart(6)]
    }
    const o = fmt(target, 1)
    const ip = fmt(target, 2)
    rows.push(Number(o[2]), Number(ip[2]))
    L.push(`${String(size).padStart(12)}  ${String(size / 4).padStart(12)}     float     sum      -1 ${o.join(' ')} ${ip.join(' ')}`)
  }
  const avg = rows.reduce((a, b) => a + b, 0) / rows.length
  L.push('# Out of bounds values : 0 OK', `# Avg bus bandwidth    : ${avg.toFixed(3)} `, '#', '')
  return L.join('\n')
}

// Healthy NVLink/NVSwitch curve: latency bound for small messages, ~480 GB/s at 8 GB.
const healthy = (size) => {
  const peak = 482
  const half = 6e6 // bytes at which half of peak is reached
  return Math.max(0.0005 * size ** 0.5, (peak * size) / (size + half) * (1 - 0.06 * Math.exp(-size / 6e8)))
}
const slow = (size) => healthy(size) * 0.205 // NVLink traffic falling back to PCIe on one node

const NODES = ['dgx-01', 'dgx-02', 'dgx-03', 'dgx-04', 'dgx-05', 'dgx-06', 'dgx-07', 'dgx-08']
const files = {}
NODES.forEach((node, i) => {
  const wide = node === 'dgx-04'
  files[`nccl-results/${node}.log`] = ncclLog(node, {
    minBytes: wide ? 8 : 536870912,
    maxBytes: 8589934592,
    curve: node === 'dgx-06' ? slow : node === 'dgx-03' ? (s) => healthy(s) * 0.965 : healthy,
    seed: i + 1,
  })
})
files['run-nccl.sh'] = `#!/bin/bash
#SBATCH --job-name=nccl-1node
#SBATCH --nodes=1 --gpus-per-node=8 --exclusive
#SBATCH --array=1-8
# Single-node NVLink all-reduce acceptance test, one array task per node.
NODE=$(printf "dgx-%02d" $SLURM_ARRAY_TASK_ID)
srun -w $NODE --container-image=nvcr.io/nvidia/hpc-benchmarks:24.09 \\
     all_reduce_perf -b 512M -e 8G -f 2 -g 8 > nccl-results/$NODE.log
# acceptance: busbw at 8G >= 450 GB/s on every node, #wrong == 0`
files['nccl-results/NOTES.txt'] = `2025-10-22 rerun of dgx-04 by mpatel: ran it by hand with -b 8 to look at small-message latency after the
BIOS update. Same -e 8G and -g 8. Please do not delete.`

export default {
  id: 'nccl-slow-node',
  moduleId: 'verification',
  title: 'Which node fails the NCCL acceptance test?',
  difficulty: 'Easy',
  minutes: 10,
  host: 'bcm-head01',
  ticket: 'TASK-3301',
  from: 'Cluster acceptance lead',
  briefing: [
    "Eight new HGX H100 nodes ran a single-node [[nccl-tests|nccl-tests]] all_reduce_perf acceptance test overnight. The results are in `~/nccl-results/`, one log per node, produced by `run-nccl.sh`.",
    "The vendor claims all nodes passed because the average numbers 'look similar'. The acceptance criterion is in the script. Find the node that really fails before the cluster is handed over.",
  ],
  goal: 'Name the node whose NVLink all-reduce bandwidth is out of spec.',
  commands: [],
  files,
  hints: [
    { text: 'Start with the acceptance criterion in the batch script, then list the logs.', try: 'cat run-nccl.sh' },
    { text: 'Comparing the `Avg bus bandwidth` lines is a quick first pass, but the average depends on the message sizes in the run. Check the size range in each log header.', try: 'grep -H "Avg bus bandwidth" nccl-results/*.log' },
    { text: 'Compare the [[busbw|busbw]] of the largest message (8589934592 bytes) across every node.', try: 'grep 8589934592 nccl-results/*.log' },
  ],
  answer: {
    type: 'text',
    q: 'Which node fails the acceptance test?',
    placeholder: 'node name',
    accept: ['dgx-06', 'dgx06', 'dgx-6', 'node06', 'dgx-node06'],
    solution: 'dgx-06',
    evidence: 'dgx-06',
    wrong: 'That node meets the criterion at the large message sizes. Read busbw at 8G, not the average.',
  },
  debrief: {
    trail: [
      '`run-nccl.sh` defines the pass mark: busbw at 8G of at least 450 GB/s on every node, with `#wrong` equal to 0.',
      '`grep "Avg bus bandwidth"` shows two low averages: dgx-04 and dgx-06.',
      "dgx-04's header says `minBytes 8`. It was rerun by hand from 8 bytes (see NOTES.txt), so its average includes dozens of latency-bound small messages. At 8G it reaches about 480 GB/s, so it passes.",
      'dgx-06 ran the standard 512M to 8G sweep and still only reaches about 99 GB/s at 8G. That is roughly PCIe-class bandwidth: NVLink traffic is not flowing as it should.',
      'dgx-03 is a few percent lower than the rest but still above 450 GB/s at 8G, so it passes.',
    ],
    takeaway: "Judge nccl-tests by [[busbw|busbw]] at large message sizes, never by the average alone, and always check the run parameters. A single-node all-reduce far below the NVLink figure points at NVLink or the fabric on that node: next check `systemctl status nvidia-fabricmanager`, `nvidia-smi nvlink -s`, `nvidia-smi topo -m` and dmesg for Xid 74, then rerun.",
  },
}
