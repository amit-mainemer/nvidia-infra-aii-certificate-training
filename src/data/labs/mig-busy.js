import { makeGpus, smiTable, queryGpu, QUERY_GPU_RE } from './_sim.js'

const gpus = makeGpus({
  0: { migPending: 'Enabled' },
  3: { util: 41, power: 212, memUsed: 30140, temp: 44 },
})

const MIG_ON = `Enabled MIG Mode for GPU 00000000:18:00.0

Warning: MIG mode is in pending enable state for GPU 00000000:18:00.0:In use by another client
00000000:18:00.0 is currently being used by one or more other processes (e.g. CUDA application or a monitoring application such as another instance of nvidia-smi). Please first kill all processes using the device and retry the command or reboot the system to make MIG mode effective.
All done.`

const LSOF_0 = `COMMAND    PID USER   FD   TYPE  DEVICE SIZE/OFF NODE NAME
dcgm-expo 3127 root   17u   CHR 195,0      0t0  812 /dev/nvidia0`
const LSOF_3 = `COMMAND     PID   USER   FD   TYPE  DEVICE SIZE/OFF NODE NAME
python3   48211 jovyan   44u   CHR 195,3      0t0  821 /dev/nvidia3`
const LSOF_ALL = `COMMAND     PID   USER   FD   TYPE  DEVICE SIZE/OFF NODE NAME
nvidia-pe  2210 nvidia-persistenced    3u   CHR 195,255      0t0  809 /dev/nvidiactl
dcgm-expo  3127   root   15u   CHR 195,255      0t0  809 /dev/nvidiactl
dcgm-expo  3127   root   17u   CHR   195,0      0t0  812 /dev/nvidia0
dcgm-expo  3127   root   18u   CHR   195,1      0t0  815 /dev/nvidia1
dcgm-expo  3127   root   19u   CHR   195,2      0t0  818 /dev/nvidia2
dcgm-expo  3127   root   20u   CHR   195,3      0t0  821 /dev/nvidia3
dcgm-expo  3127   root   21u   CHR   195,4      0t0  824 /dev/nvidia4
dcgm-expo  3127   root   22u   CHR   195,5      0t0  827 /dev/nvidia5
dcgm-expo  3127   root   23u   CHR   195,6      0t0  830 /dev/nvidia6
dcgm-expo  3127   root   24u   CHR   195,7      0t0  833 /dev/nvidia7
python3   48211 jovyan   43u   CHR 195,255      0t0  809 /dev/nvidiactl
python3   48211 jovyan   44u   CHR   195,3      0t0  821 /dev/nvidia3`

const PS = `UID          PID    PPID  C STIME TTY          TIME CMD
root           1       0  0 Oct09 ?        00:00:21 /sbin/init
root         912       1  0 Oct09 ?        00:00:02 /lib/systemd/systemd-journald
nvidia-+    2210       1  0 Oct09 ?        00:00:00 /usr/bin/nvidia-persistenced --user nvidia-persistenced --verbose
root        3127       1  1 Oct09 ?        01:12:40 /usr/bin/dcgm-exporter -f /etc/dcgm-exporter/dcp-metrics-included.csv -a :9400
root        3301       1  0 Oct09 ?        00:00:11 /usr/sbin/sshd -D
jovyan     48190    3301  0 09:12 ?        00:00:00 sshd: jovyan@notty
jovyan     48211   48190 38 09:12 ?        00:41:03 python3 serve_embeddings.py --device cuda:3
admin      51002    3301  0 10:20 pts/0    00:00:00 -bash
admin      51388   51002  0 10:31 pts/0    00:00:00 ps -ef`

const PIDS = {
  1: ['systemd', '/sbin/init'],
  2210: ['nvidia-persiste', '/usr/bin/nvidia-persistenced --user nvidia-persistenced --verbose'],
  3127: ['dcgm-exporter', '/usr/bin/dcgm-exporter -f /etc/dcgm-exporter/dcp-metrics-included.csv -a :9400'],
  48211: ['python3', 'python3 serve_embeddings.py --device cuda:3'],
}

const EXPORTER = `● dcgm-exporter.service - NVIDIA DCGM Exporter (Prometheus GPU metrics)
     Loaded: loaded (/etc/systemd/system/dcgm-exporter.service; enabled; vendor preset: enabled)
     Active: active (running) since Thu 2025-10-09 07:44:18 UTC; 5 days ago
   Main PID: 3127 (dcgm-exporter)
      Tasks: 21 (limit: 629145)
     Memory: 148.2M
        CPU: 1h 12min 40.112s
     CGroup: /system.slice/dcgm-exporter.service
             └─3127 /usr/bin/dcgm-exporter -f /etc/dcgm-exporter/dcp-metrics-included.csv -a :9400

Oct 09 07:44:18 dgx-node03 systemd[1]: Started NVIDIA DCGM Exporter (Prometheus GPU metrics).
Oct 09 07:44:19 dgx-node03 dcgm-exporter[3127]: level=info msg="Starting dcgm-exporter"
Oct 09 07:44:19 dgx-node03 dcgm-exporter[3127]: level=info msg="DCGM successfully initialized!"
Oct 09 07:44:19 dgx-node03 dcgm-exporter[3127]: level=info msg="Collecting DCP Metrics"`

const HOSTENGINE = `○ nvidia-dcgm.service - NVIDIA DCGM service
     Loaded: loaded (/lib/systemd/system/nvidia-dcgm.service; disabled; vendor preset: enabled)
     Active: inactive (dead)`

const PERSIST = `● nvidia-persistenced.service - NVIDIA Persistence Daemon
     Loaded: loaded (/lib/systemd/system/nvidia-persistenced.service; enabled; vendor preset: enabled)
     Active: active (running) since Thu 2025-10-09 07:43:58 UTC; 5 days ago
   Main PID: 2210 (nvidia-persiste)
     CGroup: /system.slice/nvidia-persistenced.service
             └─2210 /usr/bin/nvidia-persistenced --user nvidia-persistenced --verbose`

export default {
  id: 'mig-busy',
  moduleId: 'physical',
  title: 'MIG will not switch on',
  difficulty: 'Medium',
  minutes: 12,
  host: 'dgx-node03',
  ticket: 'REQ-8812',
  from: 'Inference platform team',
  briefing: [
    "The inference team asked for GPU 0 on dgx-node03 to be split into seven 1g.10gb [[mig|MIG]] instances. A colleague ran `nvidia-smi -i 0 -mig 1` but MIG never became active, and `nvidia-smi` shows no processes on GPU 0.",
    "A notebook user is serving embeddings on GPU 3 and must not be disturbed. Find out what is really blocking MIG on GPU 0.",
  ],
  goal: 'Name the process that is holding GPU 0 open.',
  commands: [
    { match: 'nvidia-smi', usage: 'nvidia-smi', desc: 'GPU summary table', out: () => smiTable(gpus, { procs: [{ gpu: 3, pid: 48211, name: 'python3', mem: 30122 }] }) },
    { match: /^nvidia-smi -i 0 -mig 1$|^nvidia-smi -mig 1 -i 0$/, usage: 'nvidia-smi -i 0 -mig 1', example: 'nvidia-smi -i 0 -mig 1', desc: 'Request MIG mode on GPU 0', out: MIG_ON },
    { match: QUERY_GPU_RE, usage: 'nvidia-smi --query-gpu=<fields> --format=csv', example: 'nvidia-smi --query-gpu=index,mig.mode.current,mig.mode.pending --format=csv', desc: 'Per-GPU fields (mig.mode.current, mig.mode.pending, ...)', out: ({ line }) => queryGpu(gpus, line) },
    { match: /^nvidia-smi --query-compute-apps=\S+ --format=csv(,noheader)?$/, usage: 'nvidia-smi --query-compute-apps=pid,process_name,gpu_bus_id --format=csv', example: 'nvidia-smi --query-compute-apps=pid,process_name,gpu_bus_id --format=csv', desc: 'CUDA compute processes', out: 'pid, process_name, gpu_bus_id\n48211, python3, 00000000:5D:00.0' },
    { match: /^lsof \/dev\/nvidia0$/, usage: 'lsof /dev/nvidia<N>', example: 'lsof /dev/nvidia0', desc: 'Who has a GPU device node open', out: LSOF_0 },
    { match: /^lsof \/dev\/nvidia3$/, hidden: true, example: 'lsof /dev/nvidia3', out: LSOF_3 },
    { match: /^lsof \/dev\/nvidia[1-24-7]$/, hidden: true, example: 'lsof /dev/nvidia5', out: ({ line }) => `COMMAND    PID USER   FD   TYPE  DEVICE SIZE/OFF NODE NAME\ndcgm-expo 3127 root   ${18 + Number(line.slice(-1))}u   CHR 195,${line.slice(-1)}      0t0  ${812 + 3 * Number(line.slice(-1))} /dev/nvidia${line.slice(-1)}` },
    { match: /^lsof \/dev\/nvidia\*$/, usage: 'lsof /dev/nvidia*', example: 'lsof /dev/nvidia*', desc: 'Every open NVIDIA device node', out: LSOF_ALL },
    { match: /^fuser -v \/dev\/nvidia0$/, usage: 'fuser -v /dev/nvidia0', example: 'fuser -v /dev/nvidia0', desc: 'Processes using GPU 0', out: '                     USER        PID ACCESS COMMAND\n/dev/nvidia0:        root       3127 F.... dcgm-exporter' },
    { match: /^ps (-ef|aux)$/, usage: 'ps -ef', example: 'ps -ef', desc: 'Process list', out: PS },
    { match: /^ps -p (\d+)( -o \S+)?$/, usage: 'ps -p <pid> -o comm,args', example: 'ps -p 3127 -o comm,args', desc: 'Details for one PID', out: ({ m }) => {
      const p = PIDS[m[1]]
      return p ? `COMMAND         COMMAND\n${p[0].padEnd(16)}${p[1]}` : 'COMMAND         COMMAND'
    } },
    { match: 'systemctl status dcgm-exporter', usage: 'systemctl status <service>', example: 'systemctl status dcgm-exporter', desc: 'dcgm-exporter, nvidia-dcgm, nvidia-persistenced', out: EXPORTER },
    { match: /^systemctl status nvidia-dcgm(\.service)?$/, hidden: true, example: 'systemctl status nvidia-dcgm', out: HOSTENGINE },
    { match: /^systemctl status nvidia-persistenced(\.service)?$/, hidden: true, example: 'systemctl status nvidia-persistenced', out: PERSIST },
  ],
  hints: [
    { text: "`nvidia-smi` only lists CUDA compute and graphics processes. Monitoring agents that open the GPU through NVML do not appear there, but they still count as 'another client'." },
    { text: 'Ask the kernel which processes hold the GPU 0 device node open.', try: 'lsof /dev/nvidia0' },
    { text: '`lsof` truncates command names to nine characters. Resolve the PID to its full name, or check the matching systemd service.', try: 'ps -p 3127 -o comm,args' },
  ],
  answer: {
    type: 'text',
    q: 'Which process (or service) is holding GPU 0 and blocking MIG mode?',
    placeholder: 'process name or PID',
    accept: ['dcgm-exporter', 'dcgm-exporter.service', 'dcgm exporter', '3127', 'pid3127', 'dcgm-exporter(3127)', 'dcgm-exporter 3127', '/usr/bin/dcgm-exporter'],
    solution: 'dcgm-exporter',
    evidence: 'dcgm-exporter',
    wrong: 'Not that one. The notebook is on GPU 3 and nvidia-persistenced only holds the control node. Look at /dev/nvidia0 specifically.',
  },
  debrief: {
    trail: [
      '`nvidia-smi -i 0 -mig 1` leaves MIG in a pending enable state: the GPU is in use by another client.',
      '`nvidia-smi` and `--query-compute-apps` show only python3 (PID 48211) on bus 5D, which is GPU 3, not GPU 0.',
      '`lsof /dev/nvidia0` (or `fuser -v /dev/nvidia0`) shows PID 3127, truncated to `dcgm-expo`.',
      '`ps -p 3127` and `systemctl status dcgm-exporter` confirm it is the Prometheus exporter, which keeps every GPU open through NVML.',
      'Red herrings: nvidia-dcgm (nv-hostengine) is stopped, and nvidia-persistenced only holds /dev/nvidiactl.',
    ],
    takeaway: "Enabling [[mig|MIG]] needs an idle GPU: stop jobs **and** monitoring agents (DCGM, dcgm-exporter, other NVML clients) first. Here: `systemctl stop dcgm-exporter`, run `nvidia-smi -i 0 -mig 1` again (or reset the GPU with `nvidia-smi -i 0 -r`), check `mig.mode.current`, create the instances with `nvidia-smi mig -cgi 19,19,19,19,19,19,19 -C`, then start the exporter again. GPU 3's user is never touched.",
  },
}
