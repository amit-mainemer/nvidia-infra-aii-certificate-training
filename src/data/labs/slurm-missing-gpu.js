import { makeGpus, queryGpu, QUERY_GPU_RE, smiTable, smiList } from './_sim.js'

// GPU at BA:00.0 failed to initialise; the driver enumerates the remaining seven.
const all = makeGpus()
const gpus = all.filter((g) => !g.bus.startsWith('00000000:BA')).map((g, i) => ({ ...g, index: i }))

const SINFO = `PARTITION AVAIL  TIMELIMIT  NODES  STATE NODELIST
batch*       up 2-00:00:00      1  drain dgx-node09
batch*       up 2-00:00:00      1  drain dgx-node04
batch*       up 2-00:00:00     14  alloc dgx-node[01-03,05-08,10-16]
interact     up    4:00:00      2   idle dgx-node[17-18]`

const SINFO_R = `REASON               USER      TIMESTAMP           NODELIST
kernel upgrade test  jsmith    2025-10-20T08:02:11 dgx-node09
gres/gpu count repor slurm     2025-10-21T02:47:33 dgx-node04`

const NODE04 = `NodeName=dgx-node04 Arch=x86_64 CoresPerSocket=56
   CPUAlloc=0 CPUEfctv=224 CPUTot=224 CPULoad=0.41
   AvailableFeatures=h100,ib-ndr
   ActiveFeatures=h100,ib-ndr
   Gres=gpu:h100:8(S:0-1)
   NodeAddr=dgx-node04 NodeHostName=dgx-node04 Version=23.11.6
   OS=Linux 5.15.0-1063-nvidia #64-Ubuntu SMP Fri Aug 9 17:13:45 UTC 2024
   RealMemory=2063000 AllocMem=0 FreeMem=1998312 Sockets=2 Boards=1
   State=IDLE+DRAIN ThreadsPerCore=2 TmpDisk=0 Weight=1 Owner=N/A MCS_label=N/A
   Partitions=batch
   BootTime=2025-10-21T02:41:09 SlurmdStartTime=2025-10-21T02:47:30
   LastBusyTime=2025-10-21T02:47:30 ResumeAfterTime=None
   CfgTRES=cpu=224,mem=2063000M,billing=224,gres/gpu=8
   AllocTRES=
   CapWatts=n/a
   CurrentWatts=0 AveWatts=0
   ExtSensorsJoules=n/s ExtSensorsWatts=0 ExtSensorsTemp=n/s
   Reason=gres/gpu count reported lower than configured (7 < 8) [slurm@2025-10-21T02:47:33]`

const NODE09 = `NodeName=dgx-node09 Arch=x86_64 CoresPerSocket=56
   CPUAlloc=0 CPUEfctv=224 CPUTot=224 CPULoad=0.02
   Gres=gpu:h100:8(S:0-1)
   State=IDLE+DRAIN ThreadsPerCore=2 TmpDisk=0 Weight=1 Owner=N/A MCS_label=N/A
   Partitions=batch
   CfgTRES=cpu=224,mem=2063000M,billing=224,gres/gpu=8
   Reason=kernel upgrade test [jsmith@2025-10-20T08:02:11]`

const LSPCI = all.map((g) => `${g.bus.slice(4).toLowerCase()} 3D controller: NVIDIA Corporation GH100 [H100 SXM5 80GB] (rev a1)`).join('\n') + `
0000:e4:00.0 Bridge: NVIDIA Corporation Device 22a3 (rev a1)
0000:e5:00.0 Bridge: NVIDIA Corporation Device 22a3 (rev a1)
0000:e6:00.0 Bridge: NVIDIA Corporation Device 22a3 (rev a1)
0000:e7:00.0 Bridge: NVIDIA Corporation Device 22a3 (rev a1)
0000:1a:00.0 Infiniband controller: Mellanox Technologies MT2910 Family [ConnectX-7]
0000:3c:00.0 Infiniband controller: Mellanox Technologies MT2910 Family [ConnectX-7]`

const DMESG = `[Tue Oct 21 02:41:30 2025] NVRM: loading NVIDIA UNIX Open Kernel Module for x86_64  550.90.07  Release Build  (dvs-builder@U16-I3-B03-4-3)  Fri May 31 09:35:42 UTC 2024
[Tue Oct 21 02:41:36 2025] NVRM: GPU 0000:ba:00.0: RmInitAdapter failed! (0x24:0x65:1457)
[Tue Oct 21 02:41:36 2025] NVRM: GPU 0000:ba:00.0: rm_init_adapter failed, device minor number 6
[Tue Oct 21 02:41:37 2025] nvidia-modeset: Loading NVIDIA UNIX Open Kernel Mode Setting Driver for x86_64  550.90.07
[Tue Oct 21 02:41:52 2025] mlx5_core 0000:1a:00.0: Port module event: module 0, Cable plugged
[Tue Oct 21 02:41:55 2025] mlx5_core 0000:1a:00.0: mlx5_pcie_event:301:(pid 1021): PCIe slot advertised sufficient power (75W).
[Tue Oct 21 02:43:10 2025] EDAC MC0: 1 CE memory read error on CPU_SrcID#0_MC#1_Chan#0_DIMM#0 (channel:0 slot:0 page:0x1a2f3 offset:0x240 grain:32 syndrome:0x0)`

const GRES_CONF = `# Managed by Base Command Manager (cm-wlm-setup). Do not edit by hand.
AutoDetect=nvml
NodeName=dgx-node[01-16] Name=gpu Type=h100 File=/dev/nvidia[0-7]`

const SSH = 'dgx-node04'
const remote = (cmd) => new RegExp(`^ssh ${SSH} ${cmd}$`)

export default {
  id: 'slurm-missing-gpu',
  moduleId: 'controlplane',
  title: 'The node Slurm will not schedule',
  difficulty: 'Medium',
  minutes: 14,
  host: 'bcm-head01',
  ticket: 'INC-20462',
  from: 'Research computing',
  briefing: [
    "Eight-GPU jobs (`--gres=gpu:8`) never start on dgx-node04, and `sinfo` shows it drained. Nobody on the team drained it. The node was power-cycled by the overnight firmware job.",
    "You are on the [[head-node|head node]] bcm-head01. Commands on the compute node run over one-shot ssh, for example `ssh dgx-node04 nvidia-smi`. Find out why Slurm drained the node and which physical GPU is at fault.",
  ],
  goal: 'Give the PCI bus ID of the GPU that is missing.',
  commands: [
    { match: 'sinfo', usage: 'sinfo', desc: 'Partition and node states', out: SINFO },
    { match: /^sinfo -R(L)?$/, usage: 'sinfo -R', example: 'sinfo -R', desc: 'Why nodes are down or drained', out: SINFO_R },
    { match: 'squeue', usage: 'squeue', desc: 'Queued and running jobs', out: `             JOBID PARTITION     NAME     USER ST       TIME  NODES NODELIST(REASON)
             91827     batch  llm-pt8    rkhan PD       0:00      2 (Resources)
             91790     batch  llm-pt8    rkhan  R    7:41:02      4 dgx-node[05-08]
             91655     batch   sweep3   lchen  R   21:13:09      6 dgx-node[01-03,10-12]
             91654     batch   sweep3   lchen  R   21:13:12      4 dgx-node[13-16]` },
    { match: /^scontrol show node(s)? dgx-node04$/, usage: 'scontrol show node <name>', example: 'scontrol show node dgx-node04', desc: 'Full node record, including Reason', out: NODE04 },
    { match: /^scontrol show node(s)? dgx-node09$/, hidden: true, example: 'scontrol show node dgx-node09', out: NODE09 },
    { match: 'cat /etc/slurm/gres.conf', usage: 'cat /etc/slurm/gres.conf', desc: 'GPU GRES definition', out: GRES_CONF },
    { match: `ssh ${SSH}`, usage: `ssh ${SSH} <command>`, example: `ssh ${SSH}`, desc: 'Run one command on the compute node', out: `This lab uses one-shot ssh. Try for example: ssh ${SSH} nvidia-smi` },
    { match: remote('nvidia-smi'), usage: `ssh ${SSH} nvidia-smi`, desc: 'GPU table on the node', example: `ssh ${SSH} nvidia-smi`, out: () => smiTable(gpus, { date: 'Tue Oct 21 09:31:55 2025' }) },
    { match: remote('nvidia-smi -L'), usage: `ssh ${SSH} nvidia-smi -L`, desc: 'List GPUs with UUIDs', example: `ssh ${SSH} nvidia-smi -L`, out: smiList(gpus) },
    { match: /^ssh dgx-node04 (nvidia-smi .*--query-gpu.*)$/, usage: `ssh ${SSH} nvidia-smi --query-gpu=<fields> --format=csv`, desc: 'Per-GPU fields', example: `ssh ${SSH} nvidia-smi --query-gpu=index,pci.bus_id --format=csv`, out: ({ m }) => queryGpu(gpus, m[1]) },
    { match: remote('lspci'), usage: `ssh ${SSH} lspci`, desc: 'PCI devices on the node', example: `ssh ${SSH} lspci`, out: LSPCI },
    { match: remote('(dmesg|dmesg -T)'), usage: `ssh ${SSH} dmesg -T`, desc: 'Kernel log on the node', example: `ssh ${SSH} dmesg -T`, out: DMESG },
    { match: remote('systemctl status slurmd'), usage: `ssh ${SSH} systemctl status slurmd`, desc: 'slurmd service and log', example: `ssh ${SSH} systemctl status slurmd`, out: `● slurmd.service - Slurm node daemon
     Loaded: loaded (/lib/systemd/system/slurmd.service; enabled; vendor preset: enabled)
     Active: active (running) since Tue 2025-10-21 02:47:29 UTC; 6h ago
   Main PID: 3390 (slurmd)

Oct 21 02:47:30 dgx-node04 slurmd[3390]: slurmd: gpu/nvml: _get_system_gpu_list_nvml: 7 GPU system device(s) detected
Oct 21 02:47:30 dgx-node04 slurmd[3390]: slurmd: error: Gres count for gpu reported lower than configured (7 < 8)
Oct 21 02:47:30 dgx-node04 slurmd[3390]: slurmd: slurmd started on Tue, 21 Oct 2025 02:47:30 +0000` },
  ],
  hints: [
    { text: '`sinfo -R` truncates the reason to 20 characters. Read the full record for the node.', try: 'scontrol show node dgx-node04' },
    { text: 'Slurm saw 7 GPUs instead of 8. Compare what the PCI bus sees with what the driver enumerated.', try: `ssh ${SSH} nvidia-smi --query-gpu=index,pci.bus_id --format=csv` },
    { text: 'Which bus ID appears in `lspci` but not in nvidia-smi? The kernel log will say why the driver gave up on it.', try: `ssh ${SSH} dmesg -T | grep NVRM` },
  ],
  answer: {
    type: 'text',
    q: 'What is the PCI bus ID of the GPU that failed to initialise?',
    placeholder: 'e.g. 18:00.0',
    accept: ['ba:00.0', '0000:ba:00.0', '00000000:ba:00.0', 'ba', 'ba:00', '0xba', 'pci:0000:ba:00'],
    solution: '0000:ba:00.0',
    evidence: 'RmInitAdapter failed',
    wrong: 'That bus ID is visible to the driver. Look for the one that lspci lists but nvidia-smi does not.',
  },
  debrief: {
    trail: [
      "`sinfo -R` shows dgx-node04 drained by user `slurm` (not a person) with a truncated reason. dgx-node09 is a planned drain by jsmith.",
      '`scontrol show node dgx-node04` gives the full reason: `gres/gpu count reported lower than configured (7 < 8)`. The node is configured with `Gres=gpu:h100:8`.',
      "`nvidia-smi` on the node lists only seven GPUs, and their indexes have shifted: index 6 is now bus DB:00.0. That is why you never identify hardware by index alone.",
      '`lspci` still shows eight GH100 devices, including `ba:00.0`. The GPU is on the bus, but `dmesg` shows `RmInitAdapter failed` for 0000:ba:00.0, so the driver did not bring it up.',
      'Red herrings: dgx-node09 is a planned drain, and the single corrected (CE) host memory error from EDAC is a DIMM event that ECC already fixed. Neither explains a missing GPU.',
    ],
    takeaway: "Slurm drains a node itself when the [[gres|GRES]] it detects is lower than configured. Do not just `scontrol update state=resume` it, and do not fix it by lowering the count in gres.conf. Treat the GPU as faulty: collect `nvidia-bug-report.sh`, check BMC [[sel|SEL]] and power for that tray, try a cold power cycle, and RMA by serial number if it still fails to initialise. Always map bus ID to serial, because indexes shift when a GPU is missing.",
  },
}
