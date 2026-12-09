import type { RunProblem } from 'core/manage/vaultRun'

/** Where a vault-wide run stands, written by its modal and read by its screen. */
export class VaultRunState {
	// Runes in the constructor, fields only declared: see RowSelection.
	declare done: number
	declare total: number
	declare problem: RunProblem | null
	declare finished: boolean

	constructor() {
		this.done = $state(0)
		this.total = $state(0)
		this.problem = $state(null)
		this.finished = $state(false)
	}
}
