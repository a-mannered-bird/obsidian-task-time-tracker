import { Modal, Platform } from 'obsidian'
import { mount, unmount } from 'svelte'
import type { NoteFailure } from 'core/manage/bulkEdit'
import { markTipSeen } from 'core/manage/tips'
import {
	describeCrash,
	describeFailures,
	remainingDisplay,
	SHOW_AFTER_MS,
	type RunProblem,
} from 'core/manage/vaultRun'
import type TaskTimeTracker from 'main'
import VaultRunScreen from './VaultRunScreen.svelte'
import { VaultRunState } from './vaultRunState.svelte'

type OnProgress = (done: number, total: number) => void

/**
 * Run a job over many notes behind a screen that blocks the window until it
 * settles. The job must hold everything the operation writes, the settings
 * that follow the notes included: it is what Obsidian is asked to wait for
 * when the user quits meanwhile. Resolves once the screen is gone; notes that
 * failed, or a crash (then thrown again), keep it open until closed.
 */
export async function runBehindScreen<
	Report extends { failures: NoteFailure[] },
>(
	plugin: TaskTimeTracker,
	options: { title: string; done: 'updated' | 'moved' },
	job: (onProgress: OnProgress) => Promise<Report>
): Promise<Report> {
	const { workspace } = plugin.app
	const screen = new VaultRunModal(plugin, options.title)
	screen.open()
	const running = job((done, total) => screen.progress(done, total))
	const onQuit = workspace.on('quit', (tasks) =>
		tasks.addPromise(running.catch(() => undefined))
	)
	try {
		const report = await running
		await screen.end(describeFailures(report.failures, options.done))
		return report
	} catch (error) {
		await screen.end(describeCrash(error))
		throw error
	} finally {
		workspace.offref(onQuit)
	}
}

class VaultRunModal extends Modal {
	private run = new VaultRunState()
	private view: ReturnType<typeof mount> | undefined
	private shownAt: number | null = null
	private showTimer: number | undefined
	private closable = false
	private onClosed: (() => void) | undefined

	constructor(
		private plugin: TaskTimeTracker,
		private title: string
	) {
		super(plugin.app)
	}

	onOpen(): void {
		this.setTitle(this.title)
		this.containerEl.addClass('task-time-tracker-vault-run', 'is-pending')
		// Takes the keyboard from the field or button that had the focus.
		this.modalEl.tabIndex = -1
		this.modalEl.focus()
		// Tab would reach the buttons behind the screen.
		this.scope.register(null, 'Tab', () => (this.closable ? undefined : false))
		this.showTimer = window.setTimeout(() => this.show(), SHOW_AFTER_MS)
	}

	/** Escape, the close button and a click outside all end up here. */
	override close(): void {
		if (this.closable) super.close()
	}

	onClose(): void {
		if (this.view) void unmount(this.view)
		this.contentEl.empty()
		this.onClosed?.()
	}

	progress(done: number, total: number): void {
		this.run.done = done
		this.run.total = total
	}

	/** Resolves once closed: by itself, or by the user after a problem. */
	async end(problem: RunProblem | null): Promise<void> {
		window.clearTimeout(this.showTimer)
		if (!problem) {
			const shownFor =
				this.shownAt === null ? null : performance.now() - this.shownAt
			await new Promise((resolve) =>
				window.setTimeout(resolve, remainingDisplay(shownFor))
			)
			this.closable = true
			this.close()
			return
		}
		if (this.shownAt === null) this.show()
		const closed = new Promise<void>((resolve) => (this.onClosed = resolve))
		this.run.problem = problem
		this.closable = true
		this.containerEl.addClass('is-closable')
		await closed
	}

	private show(): void {
		this.shownAt = performance.now()
		const { plugin } = this
		this.view = mount(VaultRunScreen, {
			target: this.contentEl,
			props: {
				run: this.run,
				title: this.title,
				device: {
					isMobile: Platform.isMobile,
					isMacOS: Platform.isMacOS,
				},
				seenTips: () => plugin.settings.seenTips,
				onTipSeen: (id: string) => {
					plugin.settings.seenTips = markTipSeen(plugin.settings.seenTips, id)
					void plugin.saveSettings()
				},
				close: () => this.close(),
			},
		})
		this.containerEl.removeClass('is-pending')
	}
}
