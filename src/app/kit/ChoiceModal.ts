import { ButtonComponent, Modal, setIcon, type App } from 'obsidian'
import type { PromptCheckbox } from './TextPromptModal'

export type Choice<T> = {
	label: string
	/** A Lucide icon shown before the label. */
	icon?: string
	value: T
}

type Options<T> = {
	title: string
	description?: string
	choices: Choice<T>[]
	/** The choice Enter takes, focused and highlighted; the first by default. */
	preselected?: number
	/** A checkbox under the buttons, applied as soon as it changes. */
	checkbox?: PromptCheckbox
}

/**
 * Ask for one of a few choices, each a button. Resolves with the value of
 * the button clicked, or null when dismissed.
 */
export function promptChoice<T>(
	app: App,
	options: Options<T>
): Promise<T | null> {
	return new Promise((resolve) => {
		new ChoiceModal(app, options, resolve).open()
	})
}

class ChoiceModal<T> extends Modal {
	private chosen: { value: T } | null = null

	constructor(
		app: App,
		private options: Options<T>,
		private resolve: (value: T | null) => void
	) {
		super(app)
	}

	onOpen(): void {
		const {
			title,
			description,
			choices,
			preselected = 0,
			checkbox,
		} = this.options
		this.setTitle(title)
		if (description) this.contentEl.createEl('p', { text: description })
		// Obsidian's own layout for a "don't ask again" box: on the left of
		// the buttons' row.
		const row = this.contentEl.createDiv({ cls: 'modal-button-container' })
		if (checkbox) {
			const label = row.createEl('label', { cls: 'mod-checkbox' })
			const box = label.createEl('input', { type: 'checkbox' })
			box.checked = checkbox.checked
			box.addEventListener('change', () => checkbox.onChange(box.checked))
			label.appendText(checkbox.label)
		}
		const buttons = choices.map((choice, index) => {
			const button = new ButtonComponent(row).onClick(() => {
				this.chosen = { value: choice.value }
				this.close()
			})
			const { buttonEl } = button
			buttonEl.addClass('task-time-tracker-choice')
			if (choice.icon) setIcon(buttonEl.createSpan(), choice.icon)
			buttonEl.createSpan({ text: choice.label })
			if (index === preselected) button.setCta()
			return button
		})
		// Focused, so Enter takes it and Tab reaches the others.
		window.setTimeout(() => buttons[preselected]?.buttonEl.focus(), 0)
	}

	onClose(): void {
		this.contentEl.empty()
		this.resolve(this.chosen ? this.chosen.value : null)
	}
}
