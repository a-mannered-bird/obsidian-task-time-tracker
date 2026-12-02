import { debounce } from 'obsidian'
import { isSameDay } from 'core/notes/dailyNotes'
import {
	NO_VAULT_ISSUES,
	vaultIssues,
	type VaultIssues,
} from 'core/manage/vaultIssues'
import type TaskTimeTracker from 'main'

/** Comparing every task of the vault waits for the notes to be left alone. */
const SETTLE_MS = 1000

type Listener = (issues: VaultIssues) => void

/**
 * The issues the managers flag, kept current for the daily views. Nothing is
 * checked, nor the vault index built, while no view is open.
 */
export class IssueWatch {
	private listeners = new Set<Listener>()
	private issues = NO_VAULT_ISSUES
	private checkedAt: Date | null = null

	constructor(private plugin: TaskTimeTracker) {}

	/**
	 * Check again soon. Note changes and new days do it by themselves; what
	 * changes the settings the issues depend on has to ask.
	 */
	readonly recheck = debounce(() => void this.check(), SETTLE_MS, true)

	register(): void {
		const { plugin } = this
		plugin.register(plugin.dailyLogs.onChange(() => this.recheck()))
		// A clock left running becomes an issue as its day ends.
		plugin.register(
			plugin.clock.onTick((now) => {
				if (this.checkedAt && !isSameDay(this.checkedAt, now)) this.recheck()
			})
		)
		plugin.register(() => this.recheck.cancel())
	}

	/** Tells the issues known now, then each new check's; returns the unsubscribe. */
	watch(listener: Listener): () => void {
		this.listeners.add(listener)
		listener(this.issues)
		// Before that, the vault is still loading the files to index.
		this.plugin.app.workspace.onLayoutReady(() => this.recheck())
		return () => this.listeners.delete(listener)
	}

	private async check(): Promise<void> {
		const { app, settings, vaultTasks } = this.plugin
		if (this.listeners.size === 0 || !app.workspace.layoutReady) return
		await vaultTasks.ensureBuilt()
		const now = new Date()
		this.checkedAt = now
		this.issues = vaultIssues(vaultTasks, settings, now)
		for (const listener of this.listeners) listener(this.issues)
	}
}
