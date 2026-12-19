import { makeGpus, smiTable, smiQ, SMI_Q_RE, queryGpu, QUERY_GPU_RE } from './_sim.js'

const gpus = makeGpus({}, { fabric: 'In Progress', fabricStatus: 'N/A' })

const FM_STATUS = `× nvidia-fabricmanager.service - NVIDIA fabric manager service
     Loaded: loaded (/lib/systemd/system/nvidia-fabricmanager.service; enabled; vendor preset: enabled)
     Active: failed (Result: exit-code) since Wed 2025-10-15 03:12:48 UTC; 6h ago
    Process: 4121 ExecStart=/usr/bin/nv-fabricmanager -c /usr/share/nvidia/nvswitch/fabricmanager.cfg (code=exited, status=1/FAILURE)
        CPU: 41ms

Oct 15 03:12:48 dgx-node21 systemd[1]: Starting NVIDIA fabric manager service...
Oct 15 03:12:48 dgx-node21 nv-fabricmanager[4121]: Connected to 1 node.
Oct 15 03:12:48 dgx-node21 nv-fabricmanager[4121]: fabric manager NVIDIA GPU driver interface version 550.54.15 don't…
Oct 15 03:12:48 dgx-node21 systemd[1]: nvidia-fabricmanager.service: Control process exited, code=exited, status=1/FAILURE
Oct 15 03:12:48 dgx-node21 systemd[1]: nvidia-fabricmanager.service: Failed with result 'exit-code'.
Oct 15 03:12:48 dgx-node21 systemd[1]: Failed to start NVIDIA fabric manager service.`

const FM_JOURNAL = `Oct 15 03:12:48 dgx-node21 systemd[1]: Starting NVIDIA fabric manager service...
Oct 15 03:12:48 dgx-node21 nv-fabricmanager[4121]: Connected to 1 node.
Oct 15 03:12:48 dgx-node21 nv-fabricmanager[4121]: fabric manager NVIDIA GPU driver interface version 550.54.15 don't match with driver version 550.90.07. Please update with matching NVIDIA driver package.
Oct 15 03:12:48 dgx-node21 systemd[1]: nvidia-fabricmanager.service: Control process exited, code=exited, status=1/FAILURE
Oct 15 03:12:48 dgx-node21 systemd[1]: nvidia-fabricmanager.service: Failed with result 'exit-code'.
Oct 15 03:12:48 dgx-node21 systemd[1]: Failed to start NVIDIA fabric manager service.`

const DPKG = `ii  libnvidia-cfg1-550:amd64              550.90.07-0ubuntu1              amd64        NVIDIA binary OpenGL/GLX configuration library
ii  libnvidia-compute-550:amd64           550.90.07-0ubuntu1              amd64        NVIDIA libcompute package
ii  libnvidia-nscq-550                    550.54.15-1                     amd64        NVSwitch Configuration and Query (NSCQ) library
ii  nvidia-compute-utils-550              550.90.07-0ubuntu1              amd64        NVIDIA compute utilities
ii  nvidia-dkms-550                       550.90.07-0ubuntu1              amd64        NVIDIA DKMS package
hi  nvidia-fabricmanager-550              550.54.15-1                     amd64        Fabric Manager for NVSwitch based systems.
ii  nvidia-kernel-common-550              550.90.07-0ubuntu1              amd64        Shared files used with the kernel module
ii  nvidia-kernel-source-550-open         550.90.07-0ubuntu1              amd64        NVIDIA kernel source package
ii  nvidia-utils-550                      550.90.07-0ubuntu1              amd64        NVIDIA driver support binaries
ii  datacenter-gpu-manager                1:3.3.7                         amd64        NVIDIA Datacenter GPU Management Tools`

const APT_HISTORY = `Start-Date: 2025-10-15  02:58:31
Commandline: apt-get -y install nvidia-driver-550-server-open=550.90.07-0ubuntu1
Requested-By: maint-bot (1001)
Upgrade: libnvidia-compute-550:amd64 (550.54.15-0ubuntu1, 550.90.07-0ubuntu1), nvidia-dkms-550:amd64 (550.54.15-0ubuntu1, 550.90.07-0ubuntu1), nvidia-utils-550:amd64 (550.54.15-0ubuntu1, 550.90.07-0ubuntu1), nvidia-kernel-common-550:amd64 (550.54.15-0ubuntu1, 550.90.07-0ubuntu1), nvidia-compute-utils-550:amd64 (550.54.15-0ubuntu1, 550.90.07-0ubuntu1), libnvidia-cfg1-550:amd64 (550.54.15-0ubuntu1, 550.90.07-0ubuntu1), nvidia-kernel-source-550-open:amd64 (550.54.15-0ubuntu1, 550.90.07-0ubuntu1)
End-Date: 2025-10-15  03:09:02

Start-Date: 2025-10-15  03:09:40
Commandline: /usr/bin/unattended-upgrade
Upgrade: openssh-server:amd64 (1:8.9p1-3ubuntu0.10, 1:8.9p1-3ubuntu0.11), openssh-client:amd64 (1:8.9p1-3ubuntu0.10, 1:8.9p1-3ubuntu0.11)
End-Date: 2025-10-15  03:10:12`

const DEVICE_QUERY = `./deviceQuery Starting...

 CUDA Device Query (Runtime API) version (CUDART static linking)

cudaGetDeviceCount returned 802
-> system not yet initialized
Result = FAIL`

const DMESG = `[Wed Oct 15 03:12:20 2025] NVRM: loading NVIDIA UNIX Open Kernel Module for x86_64  550.90.07  Release Build  (dvs-builder@U16-I3-B03-4-3)  Fri May 31 09:35:42 UTC 2024
[Wed Oct 15 03:12:22 2025] nvidia-modeset: Loading NVIDIA UNIX Open Kernel Mode Setting Driver for x86_64  550.90.07
[Wed Oct 15 03:12:23 2025] nvidia-nvswitch0: open (major=509)
[Wed Oct 15 03:12:23 2025] nvidia-nvswitch1: open (major=509)
[Wed Oct 15 03:12:23 2025] nvidia-nvswitch2: open (major=509)
[Wed Oct 15 03:12:23 2025] nvidia-nvswitch3: open (major=509)
[Wed Oct 15 03:12:31 2025] mlx5_core 0000:a8:00.1: mlx5e: Link down
[Wed Oct 15 03:12:35 2025] mlx5_core 0000:a8:00.1 enp168s0f1np1: Link up`

export default {
  id: 'fm-mismatch',
  moduleId: 'controlplane',
  title: 'CUDA says the system is not initialized',
  difficulty: 'Medium',
  minutes: 12,
  host: 'dgx-node21',
  ticket: 'INC-20450',
  from: 'ML training team',
  briefing: [
    "Last night's maintenance window upgraded the GPU driver on dgx-node21. Since then every CUDA job on the node fails immediately with `system not yet initialized`. `nvidia-smi` lists all eight GPUs and they look healthy.",
    "The other nodes were upgraded by the same automation and are fine. Find the root cause and tell the team exactly what has to be installed.",
  ],
  goal: 'Give the Fabric Manager version that must be installed.',
  commands: [
    { match: 'nvidia-smi', usage: 'nvidia-smi', desc: 'GPU summary table', out: () => smiTable(gpus, { date: 'Wed Oct 15 09:20:11 2025' }) },
    { match: SMI_Q_RE, usage: 'nvidia-smi -q [-i N]', example: 'nvidia-smi -q -i 0', desc: 'Detailed report (includes the Fabric section)', out: ({ line }) => smiQ(gpus, line, { date: 'Wed Oct 15 09:20:40 2025' }) },
    { match: QUERY_GPU_RE, usage: 'nvidia-smi --query-gpu=<fields> --format=csv', example: 'nvidia-smi --query-gpu=index,driver_version --format=csv', desc: 'Per-GPU fields', out: ({ line }) => queryGpu(gpus, line) },
    { match: './deviceQuery', usage: './deviceQuery', desc: 'CUDA sample: enumerate devices', out: DEVICE_QUERY },
    { match: /^systemctl status (nvidia-)?fabricmanager(\.service)?$/, usage: 'systemctl status nvidia-fabricmanager', example: 'systemctl status nvidia-fabricmanager', desc: 'Fabric Manager service state', out: FM_STATUS },
    { match: /^journalctl -u (nvidia-)?fabricmanager(\.service)?( --no-pager| -b| -n \d+| -xe)*$/, usage: 'journalctl -u nvidia-fabricmanager', example: 'journalctl -u nvidia-fabricmanager --no-pager', desc: 'Full Fabric Manager log', out: '-- Logs begin at Thu 2025-09-04 11:02:17 UTC, end at Wed 2025-10-15 09:21:03 UTC. --\n' + FM_JOURNAL },
    { match: /^dpkg -l$/, usage: 'dpkg -l', desc: 'Installed packages', out: 'Desired=Unknown/Install/Remove/Purge/Hold\n| Status=Not/Inst/Conf-files/Unpacked/halF-conf/Half-inst/trig-aWait/Trig-pend\n|/ Err?=(none)/Reinst-required (Status,Err: uppercase=bad)\n||/ Name                                  Version                         Architecture Description\n+++-=====================================-===============================-============-==============================\n' + DPKG },
    { match: 'apt-mark showhold', usage: 'apt-mark showhold', desc: 'Packages held back from upgrades', out: 'nvidia-fabricmanager-550\nlibnvidia-nscq-550' },
    { match: /^(dmesg|dmesg -T)$/, usage: 'dmesg -T', desc: 'Kernel ring buffer', out: DMESG },
    { match: 'modinfo nvidia', usage: 'modinfo nvidia', hidden: true, out: 'filename:       /lib/modules/5.15.0-1063-nvidia/updates/dkms/nvidia.ko\nversion:        550.90.07\nlicense:        Dual MIT/GPL\nsupported:      external\ndescription:    NVIDIA kernel module\nname:           nvidia' },
  ],
  files: {
    '/proc/driver/nvidia/version': 'NVRM version: NVIDIA UNIX Open Kernel Module for x86_64  550.90.07  Release Build  (dvs-builder@U16-I3-B03-4-3)  Fri May 31 09:35:42 UTC 2024\nGCC version:  gcc version 12.3.0 (Ubuntu 12.3.0-1ubuntu1~22.04)',
    '/var/log/apt/history.log': APT_HISTORY,
  },
  hints: [
    { text: "On an NVSwitch-based system, 'system not yet initialized' almost always points at [[fabric-manager|Fabric Manager]], not at the GPUs.", try: 'systemctl status nvidia-fabricmanager' },
    { text: 'The status output is truncated. Read the full log line.', try: 'journalctl -u nvidia-fabricmanager --no-pager' },
    { text: 'Compare the installed package versions, and ask why apt did not upgrade Fabric Manager along with the driver.', try: 'dpkg -l | grep -E "fabricmanager|nscq|nvidia-utils"' },
  ],
  answer: {
    type: 'text',
    q: 'Which Fabric Manager version must be installed to fix dgx-node21?',
    placeholder: 'version number',
    accept: ['550.90.07', '550.90.07-1', 'nvidia-fabricmanager-550=550.90.07-1', 'nvidia-fabricmanager-550=550.90.07', 'nvidia-fabricmanager-550 550.90.07', 'fabricmanager 550.90.07', 'v550.90.07'],
    solution: '550.90.07',
    evidence: "don't match with driver version 550.90.07",
    wrong: 'Not quite. Fabric Manager must match the running driver exactly, so look at what the kernel module and nvidia-smi report.',
  },
  debrief: {
    trail: [
      "`./deviceQuery` returns error 802, `system not yet initialized`, while `nvidia-smi` shows all GPUs: NVML works, but CUDA cannot use the NVSwitch fabric.",
      '`nvidia-smi -q` shows `Fabric State: In Progress` on every GPU. The fabric was never configured.',
      '`systemctl status nvidia-fabricmanager` shows the service failed at boot. `journalctl` gives the full reason: interface version 550.54.15 does not match driver 550.90.07.',
      '`dpkg -l` shows the driver at 550.90.07 but `nvidia-fabricmanager-550` and `libnvidia-nscq-550` at 550.54.15 with status `hi` (held). `apt-mark showhold` confirms the hold, which is why the upgrade skipped them.',
      'Red herring: the mlx5 link down/up in dmesg is a storage port renegotiating at boot, unrelated to CUDA.',
    ],
    takeaway: "On HGX/DGX systems the [[fabric-manager|Fabric Manager]] (and NSCQ) version must match the driver **exactly**. Upgrade them together: `apt-mark unhold nvidia-fabricmanager-550 libnvidia-nscq-550`, install 550.90.07, then `systemctl restart nvidia-fabricmanager` and check that the fabric state is Completed. Drivers and Fabric Manager are best pinned and upgraded as one unit in the [[software-image|software image]].",
  },
}
