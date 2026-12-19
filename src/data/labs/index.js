/**
 * Hands-on troubleshooting labs. Each lab is a scripted terminal scenario
 * (see lib/terminal.js for the command format) tied to one module.
 * Order here is the order shown on the Labs page within each module.
 */
import pcieWidth from './pcie-width.js'
import psuSel from './psu-sel.js'
import migBusy from './mig-busy.js'
import fmMismatch from './fm-mismatch.js'
import slurmMissingGpu from './slurm-missing-gpu.js'
import ncclSlowNode from './nccl-slow-node.js'
import ibSymbolErrors from './ib-symbol-errors.js'
import xid79 from './xid79.js'
import rowRemap from './row-remap.js'

export const labs = [pcieWidth, psuSel, migBusy, fmMismatch, slurmMissingGpu, ncclSlowNode, ibSymbolErrors, xid79, rowRemap]
export const labById = Object.fromEntries(labs.map((l) => [l.id, l]))
export const labsForModule = (moduleId) => labs.filter((l) => l.moduleId === moduleId)
export const DIFFICULTY_ORDER = ['Easy', 'Medium', 'Hard']
