import { Modal, Setting } from 'obsidian'
import { mount, unmount } from 'svelte'
import { metricRuleOf } from 'core/goals/goalStyle'
import { formatBlock, type BlockOptions } from 'core/stats/blockOptions'
import { knownData, type KnownData } from 'core/stats/gallery'
import NotesLoading from 'app/kit/NotesLoading.svelte'
import type TaskTimeTracker from 'main'
import StatsEditor from './StatsEditor.svelte'
import StatsGallery from './StatsGallery.svelte'

type Options = {
	title: string
	/** Null to pick a starting point first. */
	initial: BlockOptions | null
	saveLabel: string
	/** Shown above the buttons: what saving would lose. */
	warning?: string
}

/**
 * Choose what a statistics block shows, from a gallery of starting points or
 * from the block as it is. Resolves with its new source, or null when
 * cancelled: nothing is written meanwhile, as each write redraws the block.
 */
export function editStatsBlock(
	plugin: TaskTimeTracker,
	options: Options
): Promise<string | null> {
	return new Promise((resolve) => {
		new StatsEditorModal(plugin, options, resolve).open()
	})
}

class StatsEditorModal extends Modal {
	private view: ReturnType<typeof mount> | undefined
	private block: BlockOptions | null
	private known: KnownData | null = null
	private saved = false

	constructor(
		private plugin: TaskTimeTracker,
		private options: Options,
		private resolve: (source: string | null) => void
	) {
		super(plugin.app)
		this.block = options.initial
	}

	async onOpen(): Promise<void> {
		this.modalEl.addClass('task-time-tracker-stats-editor')
		this.setTitle(this.options.title)
		this.view = mount(NotesLoading, {
			target: this.contentEl,
			props: { plugin: this.plugin, withTips: false },
		})
		await this.plugin.vaultTasks.ensureBuilt()
		if (!this.view) return
		this.known = knownData(
			this.plugin.vaultTasks.notes(),
			metricRuleOf(this.plugin.settings.metricSettings)
		)
		if (this.block) this.showEditor(this.known, this.block)
		else this.showGallery(this.known)
	}

	onClose(): void {
		this.clear()
		this.view = undefined
		this.resolve(this.saved && this.block ? formatBlock(this.block) : null)
	}

	private clear(): void {
		if (this.view) void unmount(this.view)
		this.contentEl.empty()
	}

	private showGallery(known: KnownData): void {
		this.clear()
		this.view = mount(StatsGallery, {
			target: this.contentEl,
			props: {
				plugin: this.plugin,
				known,
				onpick: (block: BlockOptions) => this.showEditor(known, block),
			},
		})
	}

	private showEditor(known: KnownData, block: BlockOptions): void {
		this.clear()
		this.block = block
		this.view = mount(StatsEditor, {
			target: this.contentEl,
			props: {
				plugin: this.plugin,
				initial: block,
				known,
				onchange: (next: BlockOptions) => (this.block = next),
			},
		})
		const footer = this.contentEl.createDiv({
			cls: 'task-time-tracker-stats-editor-footer',
		})
		if (this.options.warning)
			footer.createEl('p', {
				text: this.options.warning,
				cls: 'task-time-tracker-stats-editor-warning',
			})
		const buttons = new Setting(footer)
		if (this.options.initial === null)
			buttons.addButton((button) =>
				button
					.setButtonText('Back to the gallery')
					.onClick(() => this.showGallery(known))
			)
		buttons
			.addButton((button) =>
				button.setButtonText('Cancel').onClick(() => this.close())
			)
			.addButton((button) =>
				button
					.setButtonText(this.options.saveLabel)
					.setCta()
					.onClick(() => {
						this.saved = true
						this.close()
					})
			)
	}
}
