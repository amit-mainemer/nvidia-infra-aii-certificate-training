import { makeGpus, smiTable, queryGpu, QUERY_GPU_RE, smiQ, SMI_Q_RE } from './_sim.js'

const BUS = { '18': 0, '2a': 1, '3a': 2, '5d': 3, '9a': 4, 'ab': 5, 'ba': 6, 'db': 7 }
const SLOT = { '18': 9, '2a': 10, '3a': 11, '5d': 12, '9a': 13, 'ab': 14, 'ba': 15, 'db': 16 }

// A data-loading job runs on every GPU except GPU 2, which is idle.
const gpus = makeGpus({
  2: { gen: 1, util: 0, power: 69, sm: 345, reasons: { idle: true } },
  5: { width: 8, util: 97, power: 402, memUsed: 61344, temp: 51 },
}, { util: 98, power: 455, memUsed: 61344, temp: 54, sm: 1980 })
gpus[2].temp = 31; gpus[2].memUsed = 4

function lspciVV(bus) {
  const i = BUS[bus]
  const g = gpus[i]
  const sta = g.gen === 1
    ? 'Speed 2.5GT/s (downgraded), Width x16'
    : g.width < 16 ? 'Speed 32GT/s, Width x8 (downgraded)' : 'Speed 32GT/s, Width x16'
  return `${bus}:00.0 3D controller: NVIDIA Corporation GH100 [H100 SXM5 80GB] (rev a1)
\tSubsystem: NVIDIA Corporation Device 16c1
\tPhysical Slot: ${SLOT[bus]}
\tControl: I/O- Mem+ BusMaster+ SpecCycle- MemWINV- VGASnoop- ParErr+ Stepping- SERR+ FastB2B- DisINTx+
\tStatus: Cap+ 66MHz- UDF- FastB2B- ParErr- DEVSEL=fast >TAbort- <TAbort- <MAbort- >SERR- <PERR- INTx-
\tLatency: 0
\tInterrupt: pin A routed to IRQ ${18 + i}
\tNUMA node: ${i < 4 ? 0 : 1}
\tIOMMU group: ${40 + i * 13}
\tRegion 0: Memory at ${['e6', 'e4', 'e2', 'e0', 'b6', 'b4', 'b2', 'b0'][i]}000000 (32-bit, non-prefetchable) [size=16M]
\tRegion 1: Memory at 2${30 + i}000000000 (64-bit, prefetchable) [size=128G]
\tRegion 3: Memory at 2${30 + i}2000000000 (64-bit, prefetchable) [size=32M]
\tCapabilities: [60] Power Management version 3
\tCapabilities: [68] Null
\tCapabilities: [78] Express (v2) Endpoint, MSI 00
\t\tDevCap:\tMaxPayload 256 bytes, PhantFunc 0, Latency L0s unlimited, L1 <64us
\t\t\tExtTag+ AttnBtn- AttnInd- PwrInd- RBE+ FLReset+ SlotPowerLimit 0.000W
\t\tDevCtl:\tCorrErr- NonFatalErr+ FatalErr+ UnsupReq-
\t\t\tRlxdOrd+ ExtTag+ PhantFunc- AuxPwr- NoSnoop+ FLReset-
\t\t\tMaxPayload 256 bytes, MaxReadReq 4096 bytes
\t\tDevSta:\tCorrErr- NonFatalErr- FatalErr- UnsupReq- AuxPwr- TransPend-
\t\tLnkCap:\tPort #0, Speed 32GT/s, Width x16, ASPM not supported
\t\t\tClockPM+ Surprise- LLActRep- BwNot- ASPMOptComp+
\t\tLnkCtl:\tASPM Disabled; RCB 64 bytes, Disabled- CommClk+
\t\t\tExtSynch- ClockPM+ AutWidDis- BWInt- AutBWInt-
\t\tLnkSta:\t${sta}
\t\t\tTrErr- Train- SlotClk+ DLActive- BWMgmt- ABWMgmt-
\t\tLnkCtl2: Target Link Speed: 32GT/s, EnterCompliance- SpeedDis-
\tCapabilities: [b4] Vendor Specific Information: Len=14 <?>
\tCapabilities: [100 v1] Virtual Channel
\tCapabilities: [250 v1] Latency Tolerance Reporting
\tCapabilities: [258 v1] L1 PM Substates
\tCapabilities: [420 v2] Advanced Error Reporting
\tKernel driver in use: nvidia
\tKernel modules: nvidiafb, nouveau, nvidia_drm, nvidia`
}

const LSPCI = `0000:00:00.0 Host bridge: Intel Corporation Device 09a2 (rev 04)
0000:16:01.0 PCI bridge: Broadcom / LSI PEX890xx PCIe Gen 5 Switch (rev b0)
0000:18:00.0 3D controller: NVIDIA Corporation GH100 [H100 SXM5 80GB] (rev a1)
0000:1a:00.0 Infiniband controller: Mellanox Technologies MT2910 Family [ConnectX-7]
0000:28:01.0 PCI bridge: Broadcom / LSI PEX890xx PCIe Gen 5 Switch (rev b0)
0000:2a:00.0 3D controller: NVIDIA Corporation GH100 [H100 SXM5 80GB] (rev a1)
0000:2c:00.0 Infiniband controller: Mellanox Technologies MT2910 Family [ConnectX-7]
0000:38:01.0 PCI bridge: Broadcom / LSI PEX890xx PCIe Gen 5 Switch (rev b0)
0000:3a:00.0 3D controller: NVIDIA Corporation GH100 [H100 SXM5 80GB] (rev a1)
0000:3c:00.0 Infiniband controller: Mellanox Technologies MT2910 Family [ConnectX-7]
0000:5b:01.0 PCI bridge: Broadcom / LSI PEX890xx PCIe Gen 5 Switch (rev b0)
0000:5d:00.0 3D controller: NVIDIA Corporation GH100 [H100 SXM5 80GB] (rev a1)
0000:5e:00.0 Infiniband controller: Mellanox Technologies MT2910 Family [ConnectX-7]
0000:98:01.0 PCI bridge: Broadcom / LSI PEX890xx PCIe Gen 5 Switch (rev b0)
0000:9a:00.0 3D controller: NVIDIA Corporation GH100 [H100 SXM5 80GB] (rev a1)
0000:9c:00.0 Infiniband controller: Mellanox Technologies MT2910 Family [ConnectX-7]
0000:a9:01.0 PCI bridge: Broadcom / LSI PEX890xx PCIe Gen 5 Switch (rev b0)
0000:ab:00.0 3D controller: NVIDIA Corporation GH100 [H100 SXM5 80GB] (rev a1)
0000:ad:00.0 Infiniband controller: Mellanox Technologies MT2910 Family [ConnectX-7]
0000:b8:01.0 PCI bridge: Broadcom / LSI PEX890xx PCIe Gen 5 Switch (rev b0)
0000:ba:00.0 3D controller: NVIDIA Corporation GH100 [H100 SXM5 80GB] (rev a1)
0000:bc:00.0 Infiniband controller: Mellanox Technologies MT2910 Family [ConnectX-7]
0000:d9:01.0 PCI bridge: Broadcom / LSI PEX890xx PCIe Gen 5 Switch (rev b0)
0000:db:00.0 3D controller: NVIDIA Corporation GH100 [H100 SXM5 80GB] (rev a1)
0000:dc:00.0 Infiniband controller: Mellanox Technologies MT2910 Family [ConnectX-7]
0000:e4:00.0 Bridge: NVIDIA Corporation Device 22a3 (rev a1)
0000:e5:00.0 Bridge: NVIDIA Corporation Device 22a3 (rev a1)
0000:e6:00.0 Bridge: NVIDIA Corporation Device 22a3 (rev a1)
0000:e7:00.0 Bridge: NVIDIA Corporation Device 22a3 (rev a1)`

const NVBW = `nvbandwidth Version: v0.5
Built from Git version: v0.5

NOTE: This tool reports current measured bandwidth on your system.
Additional system-specific tuning may be required to achieve maximal peak bandwidth.

CUDA Runtime Version: 12040
CUDA Driver Version: 12040
Driver Version: 550.90.07

Device 0: NVIDIA H100 80GB HBM3
Device 1: NVIDIA H100 80GB HBM3
Device 2: NVIDIA H100 80GB HBM3
Device 3: NVIDIA H100 80GB HBM3
Device 4: NVIDIA H100 80GB HBM3
Device 5: NVIDIA H100 80GB HBM3
Device 6: NVIDIA H100 80GB HBM3
Device 7: NVIDIA H100 80GB HBM3

Running host_to_device_memcpy_ce.
memcpy CE CPU(row) -> GPU(column) bandwidth (GB/s)
           0         1         2         3         4         5         6         7
 0     55.21     55.18     55.30     55.12     55.27     27.64     55.19     55.25

SUM host_to_device_memcpy_ce 414.16`

const DMESG = `[Mon Oct 13 22:41:05 2025] Linux version 5.15.0-1063-nvidia (buildd@lcy02-amd64-031) (gcc (Ubuntu 11.4.0-1ubuntu1~22.04) 11.4.0)
[Mon Oct 13 22:41:05 2025] Command line: BOOT_IMAGE=/vmlinuz-5.15.0-1063-nvidia root=/dev/md0 ro pci=realloc=off
[Mon Oct 13 22:41:09 2025] pci 0000:ab:00.0: 126.016 Gb/s available PCIe bandwidth, limited by 32.0 GT/s PCIe x8 link at 0000:a9:01.0 (capable of 504.032 Gb/s with 32.0 GT/s PCIe x16 link)
[Mon Oct 13 22:41:21 2025] nvidia: loading out-of-tree module taints kernel.
[Mon Oct 13 22:41:21 2025] nvidia-nvlink: Nvlink Core is being initialized, major device number 506
[Mon Oct 13 22:41:22 2025] NVRM: loading NVIDIA UNIX x86_64 Kernel Module  550.90.07  Fri May 31 09:35:42 UTC 2024
[Mon Oct 13 22:41:24 2025] nvidia-modeset: Loading NVIDIA Kernel Mode Setting Driver for UNIX platforms  550.90.07
[Mon Oct 13 22:41:31 2025] mlx5_core 0000:1a:00.0: firmware version: 28.39.1002
[Mon Oct 13 22:41:33 2025] mlx5_core 0000:1a:00.0: 252.048 Gb/s available PCIe bandwidth (16.0 GT/s PCIe x16 link)
[Tue Oct 14 08:02:57 2025] NVRM: Xid (PCI:0000:2a:00): 13, pid=40918, name=python3, Graphics SM Warp Exception on (GPC 3, TPC 1, SM 0): Out Of Range Address
[Tue Oct 14 08:02:57 2025] NVRM: Xid (PCI:0000:2a:00): 13, pid=40918, name=python3, Graphics Exception: ESR 0x51e730=0x2000d 0x51e734=0x0 0x51e728=0x4c1eb72 0x51e72c=0x174`

export default {
  id: 'pcie-width',
  moduleId: 'bringup',
  title: 'One GPU feeds slower than the rest',
  difficulty: 'Easy',
  minutes: 10,
  host: 'dgx-node07',
  ticket: 'INC-20417',
  from: 'Data platform team',
  briefing: [
    "dgx-node07 had its CPU/motherboard tray replaced on Monday night. Since then the data-loading benchmark (host to device copies on every GPU) reports that **one** of the eight GPUs receives data at roughly half the speed of the others. There are no crashes and the team's job is still running on seven GPUs; one GPU is idle because a user released it.",
    "Find which GPU has the problem and prove it from the PCIe link state, not just the benchmark.",
  ],
  goal: 'Give the nvidia-smi index of the GPU whose PCIe link is degraded.',
  commands: [
    { match: 'nvidia-smi', usage: 'nvidia-smi', desc: 'GPU summary table', out: () => smiTable(gpus, { procs: [0, 1, 3, 4, 5, 6, 7].map((i) => ({ gpu: i, pid: 51200 + i, name: '/usr/bin/python3', mem: 61330 })) }) },
    { match: QUERY_GPU_RE, usage: 'nvidia-smi --query-gpu=<fields> --format=csv', example: 'nvidia-smi --query-gpu=index,pci.bus_id,pcie.link.gen.current,pcie.link.width.current,pcie.link.width.max --format=csv', desc: 'Scripted per-GPU fields (pcie.link.*, power.draw, ...)', out: ({ line }) => queryGpu(gpus, line) },
    { match: SMI_Q_RE, usage: 'nvidia-smi -q [-d PERFORMANCE] [-i N]', example: 'nvidia-smi -q -i 5', desc: 'Detailed GPU report (includes GPU Link Info)', out: ({ line }) => smiQ(gpus, line) },
    { match: 'lspci', usage: 'lspci', desc: 'List PCI devices', out: LSPCI },
    { match: /^lspci (?:-vv?v?|-v -v) -s (?:0000:)?([0-9a-f]{2}):00\.0$/i, usage: 'lspci -vv -s <bus>:00.0', example: 'lspci -vv -s ab:00.0', desc: 'Verbose PCI capability for one device (LnkCap / LnkSta)', out: ({ m }) => {
      const b = m[1].toLowerCase()
      return BUS[b] === undefined ? '' : lspciVV(b)
    } },
    { match: /^dmesg( -T)?$/, usage: 'dmesg -T', desc: 'Kernel ring buffer', out: DMESG },
    { match: 'nvbandwidth -t host_to_device_memcpy_ce', usage: 'nvbandwidth -t host_to_device_memcpy_ce', desc: 'Host to GPU copy-engine bandwidth test', out: NVBW },
  ],
  hints: [
    { text: 'The benchmark tells you which GPU is slow, but an exam stem will ask for the link state. Start by listing every GPU with its PCIe generation and width.', try: 'nvidia-smi --query-gpu=index,pci.bus_id,pcie.link.gen.current,pcie.link.width.current,pcie.link.width.max --format=csv' },
    { text: 'One GPU shows Gen 1 and another shows width 8. A GPU that is **idle** lowers its link speed to save power, so a low generation on an idle GPU is normal. A lower **width** is not.' },
    { text: 'Confirm with lspci: compare `LnkCap` with `LnkSta` for the suspect bus ID.', try: 'lspci -vv -s ab:00.0 | grep -E "LnkCap|LnkSta"' },
  ],
  answer: {
    type: 'text',
    q: 'Which GPU (nvidia-smi index) has the degraded PCIe link?',
    placeholder: 'e.g. 3',
    accept: ['5', 'gpu5', 'gpu-5', 'index5', 'gpu index 5'],
    solution: '5',
    evidence: 'Width x8 (downgraded)',
    wrong: 'Not that one. Check whether the GPU you picked is simply idle (low generation, full width) or really trained with fewer lanes.',
  },
  debrief: {
    trail: [
      '`nvbandwidth` shows GPU 5 at about 27.6 GB/s host to device against about 55 GB/s on the others: the symptom.',
      '`nvidia-smi --query-gpu=...pcie.link.width.current` shows GPU 5 (bus AB:00.0) at width 8 while its max is 16.',
      '`lspci -vv -s ab:00.0` confirms it: `LnkCap: Speed 32GT/s, Width x16` but `LnkSta: Speed 32GT/s, Width x8 (downgraded)`. The boot log even prints the bandwidth warning for 0000:ab:00.0.',
      'Red herring 1: GPU 2 is at PCIe Gen 1 (2.5GT/s) but x16. It is idle, and idle GPUs drop link speed to save power. Check link state under load.',
      'Red herring 2: the Xid 13 lines on 0000:2a:00 come from a user process (out-of-range address). Xid 13 is usually an application fault, not a PCIe problem.',
    ],
    takeaway: "A [[pcie-link-degraded|downgraded link]] halves bandwidth without any Xid. Compare `LnkSta` against `LnkCap` under load, and compare with the same slot on a healthy peer. After a tray swap the usual causes are a poorly seated riser, cable or board connector, or a BIOS bifurcation setting. Reseat, then re-check before you RMA the GPU.",
  },
}
