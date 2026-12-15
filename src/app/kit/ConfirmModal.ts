import { Modal, Setting, type App } from 'obsidian'

type Options = {
	title: string
	/** Paragraphs shown above the list. */
	message: string[]
	/** Items listed as bullets (e.g. what will be deleted). */
	items?: string[]
	/** Shown in warning colors above the buttons, its items as bullets. */
	warning?: { message: string; items: string[] } | null
	confirmText?: string
}

/** A group of checkboxes below the items, every box off. */
type Choices = {
	heading: string
	note: string
	options: { value: string; label: string }[]
	/**
	 * A checkbox under the options, remembered by the caller: the options
	 * start as it is, and follow it when it changes.
	 */
	remember?: {
		label: string
		checked: boolean
		onChange: (checked: boolean) => void
	}
}

/** Resolves true when confirmed, false when cancelled or dismissed. */
export function confirm(app: App, options: Options): Promise<boolean> {
	return new Promise((resolve) => {
		new ConfirmModal(app, options, [], (chosen) =>
			resolve(chosen !== null)
		).open()
	})
}

/**
 * Like confirm, with groups of checkboxes: resolves the values ticked when
 * confirmed, null when cancelled or dismissed.
 */
export function confirmChoosing(
	app: App,
	options: Options & { choices: Choices[] }
): Promise<string[] | null> {
	return new Promise((resolve) => {
		new ConfirmModal(app, options, options.choices, resolve).open()
	})
}

class ConfirmModal extends Modal {
	private confirmed = false
	private chosen = new Set<string>()

	constructor(
		app: App,
		private options: Options,
		private choices: Choices[],
		private resolve: (chosen: string[] | null) => void
	) {
		super(app)
	}

	onOpen(): void {
		this.setTitle(this.options.title)
		for (const paragraph of this.options.message) {
			this.contentEl.createEl('p', { text: paragraph })
		}
		if (this.options.items?.length) {
			const list = this.contentEl.createEl('ul')
			for (const item of this.options.items) {
				list.createEl('li', { text: item })
			}
		}
		for (const group of this.choices) {
			if (group.options.length > 0) this.renderChoices(group)
		}
		const { warning } = this.options
		if (warning) {
			this.contentEl.createEl('p', {
				text: warning.message,
				cls: 'task-time-tracker-warning',
			})
			const list = this.contentEl.createEl('ul')
			for (const item of warning.items) list.createEl('li', { text: item })
		}

		new Setting(this.contentEl)
			.addButton((button) =>
				button.setButtonText('Cancel').onClick(() => this.close())
			)
			.addButton((button) =>
				button
					.setButtonText(this.options.confirmText ?? 'Confirm')
					.setCta()
					.onClick(() => {
						this.confirmed = true
						this.close()
					})
			)
	}

	private renderChoices(choices: Choices): void {
		const group = this.contentEl.createEl('fieldset', {
			cls: 'task-time-tracker-confirm-choices',
		})
		group.createEl('legend', { text: choices.heading })
		group.createEl('p', { text: choices.note })
		const boxes = choices.options.map((option) => {
			const label = group.createEl('label')
			const box = label.createEl('input', { type: 'checkbox' })
			const update = () => {
				if (box.checked) this.chosen.add(option.value)
				else this.chosen.delete(option.value)
			}
			box.addEventListener('change', update)
			box.checked = choices.remember?.checked ?? false
			update()
			label.appendText(option.label)
			return { box, update }
		})
		const { remember } = choices
		if (remember) {
			const label = group.createEl('label', { cls: 'mod-remember' })
			const box = label.createEl('input', { type: 'checkbox' })
			box.checked = remember.checked
			box.addEventListener('change', () => {
				for (const option of boxes) {
					option.box.checked = box.checked
					option.update()
				}
				remember.onChange(box.checked)
			})
			label.appendText(remember.label)
		}
	}

	onClose(): void {
		this.contentEl.empty()
		this.resolve(this.confirmed ? [...this.chosen] : null)
	}
}
