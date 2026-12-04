import { Modal, Setting, type App, type ButtonComponent } from 'obsidian'
import { flushSync, mount, unmount } from 'svelte'
import {
	diffTags,
	tagChangeApplies,
	type TagChange,
} from 'core/manage/taskEdits'
import type { TagMapping } from 'core/model/types/tags'
import TagChips from 'app/kit/TagChips.svelte'

type Options = {
	names: string[]
	/** Tags of every line of the tasks, one entry per line. */
	lineTags: string[][]
	/** Every tag of the vault, for the autocomplete. */
	knownTags: string[]
	/** Where the chips get their emojis and colors. */
	mappings: TagMapping[]
}

/**
 * Edit the tags of a task as chips: remove any with their cross, add
 * existing or new ones by typing, drag them into another order. Applying
 * gives every line exactly the chips' tags, which is how tag drift gets
 * settled; a chip missing on some lines shows its coverage. Resolves with
 * the change, or null when dismissed.
 */
export function promptRetag(
	app: App,
	options: Options
): Promise<TagChange | null> {
	return new Promise((resolve) => {
		new RetagModal(app, options, resolve).open()
	})
}

class RetagModal extends Modal {
	/** Union of the lines' tags, in order of first appearance. */
	private readonly currentTags: string[]
	private tags: string[]
	private applied = false
	private chips: ReturnType<typeof mount> | undefined
	private applyButton: ButtonComponent | null = null

	constructor(
		app: App,
		private options: Options,
		private resolve: (change: TagChange | null) => void
	) {
		super(app)
		this.currentTags = [...new Set(options.lineTags.flat())]
		this.tags = this.currentTags
	}

	onOpen(): void {
		const { names, knownTags, mappings } = this.options
		this.setTitle(
			names.length === 1
				? `Tags of "${names[0]}"`
				: `Tags of ${names.length} tasks`
		)
		this.contentEl.createEl('p', {
			text: `Remove tags with their cross, type to add existing or new ones, drag them to reorder. Once applied, every line of ${names.length === 1 ? 'the task' : 'these tasks'} in every note carries exactly these tags, in this order.`,
		})

		this.chips = mount(TagChips, {
			target: this.contentEl,
			props: {
				app: this.app,
				initial: this.currentTags,
				mappings,
				suggestions: () => knownTags,
				coverage: (tag: string) => this.coverage(tag),
				onchange: (tags: string[]) => {
					this.tags = tags
					this.updateApply()
				},
			},
		})

		new Setting(this.contentEl)
			.addButton((button) =>
				button.setButtonText('Cancel').onClick(() => this.close())
			)
			.addButton((button) => {
				this.applyButton = button
				button
					.setButtonText('Apply')
					.setCta()
					.onClick(() => this.apply())
			})
		this.updateApply()
		// The field focuses as it mounts, which has to happen within the tap
		// that opened the modal (see focusInput).
		flushSync()
	}

	onClose(): void {
		if (this.chips) void unmount(this.chips)
		this.contentEl.empty()
		this.resolve(this.applied ? this.change() : null)
	}

	private change(): TagChange {
		return diffTags(this.currentTags, this.tags)
	}

	/** Whether applying would alter at least one line. */
	private hasEffect(): boolean {
		const change = this.change()
		return this.options.lineTags.some((tags) => tagChangeApplies(tags, change))
	}

	/**
	 * `7/12` for a tag some lines lack; nothing for a tag on every line or
	 * a newly added one (a `0/485` would read like a problem to fix).
	 */
	private coverage(tag: string): string | null {
		const total = this.options.lineTags.length
		const count = this.options.lineTags.filter((tags) =>
			tags.includes(tag)
		).length
		return count > 0 && count < total ? `${count}/${total}` : null
	}

	private updateApply(): void {
		this.applyButton?.setDisabled(!this.hasEffect())
	}

	private apply(): void {
		if (!this.hasEffect()) return
		this.applied = true
		this.close()
	}
}
