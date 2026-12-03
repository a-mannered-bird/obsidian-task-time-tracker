import { Modal, Platform } from 'obsidian'
import { mount, unmount } from 'svelte'
import type { NoteFailure } from 'core/manage/bulkEdit'
import { markTipSeen, orderTips } from 'core/manage/tips'
import {
	describeCrash,
	describeFailures,
	remainingDisplay,
	SHOW_AFTER_MS,
	type RunProblem,
} from 'core/manage/vaultRun'
import type TaskTimeTracker from 'main'
import { TipCarousel } from './tipCarousel.svelte'
import VaultRunScreen from './VaultRunScreen.svelte'
import { VaultRunState } from './vaultRunState.svelte'

type OnProgress = (done: number, total: number) => void

/**
 * Run a job over many notes behind a screen that blocks the window until it
 * settles. The job must hold everything the operation writes, the settings
 * that follow the notes included: it is what Obsidian is asked to wait for
 * when the user quits meanwhile. The views refresh once, as the screen ends,
 * not with each note. Resolves once the screen is gone; notes that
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
	const resumeViews = plugin.dailyLogs.viewUpdates.hold()
	const running = job((done, total) => screen.progress(done, total))
	const onQuit = workspace.on('quit', (tasks) =>
		tasks.addPromise(running.catch(() => undefined))
	)
	try {
		const report = await running
		await screen.end(
			describeFailures(report.failures, options.done),
			resumeViews
		)
		return report
	} catch (error) {
		await screen.end(describeCrash(error), resumeViews)
		throw error
	} finally {
		workspace.offref(onQuit)
	}
}

class VaultRunModal extends Modal {
	private run = new VaultRunState()
	private device = {
		isMobile: Platform.isMobile,
		isMacOS: Platform.isMacOS,
	}
	private tips: TipCarousel
	private tipsSeen = false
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
		this.tips = new TipCarousel(
			orderTips(plugin.settings.seenTips, this.device),
			(id) => {
				plugin.settings.seenTips = markTipSeen(plugin.settings.seenTips, id)
				this.tipsSeen = true
			}
		)
	}

	onOpen(): void {
		this.setTitle(this.title)
		this.containerEl.addClass('task-time-tracker-vault-run', 'is-pending')
		// Takes the keyboard from the field or button that had the focus.
		this.modalEl.tabIndex = -1
		this.modalEl.focus()
		// Tab would reach the buttons behind the screen.
		this.scope.register(null, 'Tab', () => (this.closable ? undefined : false))
		this.scope.register([], 'ArrowLeft', () => this.browseTips(-1))
		this.scope.register([], 'ArrowRight', () => this.browseTips(1))
		this.showTimer = window.setTimeout(() => this.show(), SHOW_AFTER_MS)
	}

	/** Escape, the close button and a click outside all end up here. */
	override close(): void {
		if (this.closable) super.close()
	}

	onClose(): void {
		if (this.view) void unmount(this.view)
		this.contentEl.empty()
		if (this.tipsSeen) void this.plugin.saveSettings()
		this.onClosed?.()
	}

	progress(done: number, total: number): void {
		this.run.done = done
		this.run.total = total
	}

	/**
	 * Resolves once closed: by itself, or by the user after a problem.
	 * `resumeViews` waits for the last facets, which a refresh would stall.
	 */
	async end(
		problem: RunProblem | null,
		resumeViews: () => void
	): Promise<void> {
		window.clearTimeout(this.showTimer)
		if (!problem) {
			const shownFor =
				this.shownAt === null ? null : performance.now() - this.shownAt
			await new Promise((resolve) =>
				window.setTimeout(resolve, remainingDisplay(shownFor))
			)
			resumeViews()
			this.closable = true
			this.close()
			return
		}
		resumeViews()
		if (this.shownAt === null) this.show()
		const closed = new Promise<void>((resolve) => (this.onClosed = resolve))
		this.run.problem = problem
		this.closable = true
		this.containerEl.addClass('is-closable')
		await closed
	}

	private browseTips(direction: 1 | -1): void {
		if (this.shownAt !== null && !this.run.problem) this.tips.browse(direction)
	}

	private show(): void {
		this.shownAt = performance.now()
		this.view = mount(VaultRunScreen, {
			target: this.contentEl,
			props: {
				run: this.run,
				title: this.title,
				tips: this.tips,
				device: this.device,
				close: () => this.close(),
			},
		})
		this.containerEl.removeClass('is-pending')
	}
}
