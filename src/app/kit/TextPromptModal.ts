import {
	ButtonComponent,
	Modal,
	Setting,
	TextComponent,
	type App,
} from 'obsidian'
import { focusInput } from './focusInput'
import { selectOnFocus } from './selectOnFocus'
import { createStepper } from './stepper'

export type PromptCheckbox = {
	label: string
	checked: boolean
	onChange: (checked: boolean) => void
}

/**
 * The checkbox on a row of its own above the buttons: beside them, a
 * long label left the buttons' row cramped.
 */
export function addCheckboxRow(parent: HTMLElement, checkbox: PromptCheckbox) {
	const row = parent.createDiv({ cls: 'task-time-tracker-prompt-checkbox' })
	const label = row.createEl('label', { cls: 'mod-checkbox' })
	const box = label.createEl('input', { type: 'checkbox' })
	box.checked = checkbox.checked
	box.addEventListener('change', () => checkbox.onChange(box.checked))
	label.appendText(checkbox.label)
}

export type PromptField = {
	label: string
	/** How to fill the input, under its label. */
	hint?: string
	initialValue?: string
	placeholder?: string
	/**
	 * A number field opens the numeric keyboard and selects its value on
	 * focus; it stays a text input so that `+2`, `<` and `,` can be typed.
	 */
	inputType?: 'text' | 'number'
	/**
	 * For a number input: the value one − / + step away from the one typed,
	 * shown as buttons on either side of the input.
	 */
	step?: (value: string, direction: 1 | -1) => string
	/** Error shown under the input for an unacceptable value; null = fine. */
	validate?: (value: string) => string | null
	/** What the value means, shown under the input as it is typed. */
	preview?: (value: string) => string | null
}

/** A dropdown under the fields, reported as soon as it changes. */
export type PromptDropdown = {
	label: string
	/** What the choice means, under its label. */
	hint?: string
	options: { value: string; label: string }[]
	value: string
	onChange: (value: string) => void
}

type PromptOptions = {
	title: string
	description?: string
	confirmText?: string
	/** A checkbox by the buttons, applied as soon as it changes. */
	checkbox?: PromptCheckbox
	dropdown?: PromptDropdown
}

type Options = PromptOptions & PromptField

/**
 * Ask for one line of text. Resolves with the trimmed value, or null when
 * dismissed. A value the validator rejects keeps the prompt open.
 */
export async function promptText(
	app: App,
	options: Options
): Promise<string | null> {
	const { title, description, confirmText, checkbox, dropdown, ...field } =
		options
	const values = await promptFields(app, {
		title,
		description,
		confirmText,
		checkbox,
		dropdown,
		fields: [field],
	})
	return values?.[0] ?? null
}

/**
 * Ask for several lines of text at once, the first one focused. Resolves
 * with the trimmed values in field order, or null when dismissed. Enter in
 * any field submits; a value a validator rejects keeps the prompt open.
 */
export function promptFields(
	app: App,
	options: PromptOptions & { fields: PromptField[] }
): Promise<string[] | null> {
	return new Promise((resolve) => {
		new TextPromptModal(app, options, resolve).open()
	})
}

type FieldState = {
	field: PromptField
	value: string
	/** The line under the input: the preview, or the error after a submit. */
	statusEl: HTMLElement
}

class TextPromptModal extends Modal {
	private submitted = false
	private states: FieldState[] = []

	constructor(
		app: App,
		private options: PromptOptions & { fields: PromptField[] },
		private resolve: (values: string[] | null) => void
	) {
		super(app)
	}

	onOpen(): void {
		this.modalEl.addClass('task-time-tracker-text-prompt')
		this.setTitle(this.options.title)
		if (this.options.description) {
			this.contentEl.createEl('p', { text: this.options.description })
		}

		this.options.fields.forEach((field, index) => {
			const input = this.addField(field)
			if (index === 0) focusInput(input, { select: true })
		})
		const { dropdown } = this.options
		if (dropdown) {
			const setting = new Setting(this.contentEl).setName(dropdown.label)
			if (dropdown.hint) setting.setDesc(dropdown.hint)
			setting.addDropdown((menu) =>
				menu
					.addOptions(
						Object.fromEntries(
							dropdown.options.map(({ value, label }) => [value, label])
						)
					)
					.setValue(dropdown.value)
					.onChange(dropdown.onChange)
			)
		}

		const { checkbox } = this.options
		if (checkbox) addCheckboxRow(this.contentEl, checkbox)
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' })
		new ButtonComponent(buttons)
			.setButtonText('Cancel')
			.onClick(() => this.close())
		new ButtonComponent(buttons)
			.setButtonText(this.options.confirmText ?? 'OK')
			.setCta()
			.onClick(() => this.submit())
	}

	onClose(): void {
		this.contentEl.empty()
		if (!this.submitted) this.resolve(null)
	}

	private addField(field: PromptField): HTMLInputElement {
		const { label, hint, inputType, step, placeholder } = field
		const setting = new Setting(this.contentEl).setName(label)
		if (hint) setting.setDesc(hint)
		const control = setting.controlEl
		const input =
			inputType === 'number' && step
				? createStepper(control, {
						label,
						lessLabel: `Decrease ${label}`,
						moreLabel: `Increase ${label}`,
						onStep: (direction) => {
							input.value = step(input.value, direction)
							this.typed(state, input.value)
						},
					})
				: new TextComponent(control).inputEl
		if (inputType === 'number') {
			input.type = 'text'
			input.inputMode = 'decimal'
			selectOnFocus(input)
		}
		input.placeholder = placeholder ?? ''
		input.value = field.initialValue ?? ''
		input.addEventListener('input', () => this.typed(state, input.value))
		input.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') {
				event.preventDefault()
				this.submit()
			}
		})

		const state: FieldState = {
			field,
			value: input.value,
			statusEl: this.contentEl.createEl('p', {
				cls: [
					'task-time-tracker-prompt-status',
					...(field.preview ? [] : ['mod-errors-only']),
				],
			}),
		}
		this.states.push(state)
		this.showPreview(state)
		return input
	}

	private typed(state: FieldState, value: string): void {
		state.value = value
		this.showPreview(state)
	}

	private showPreview({ field, value, statusEl }: FieldState): void {
		statusEl.removeClass('is-error')
		statusEl.setText(field.preview?.(value.trim()) ?? '')
	}

	private submit(): void {
		const values = this.states.map((state) => state.value.trim())
		let valid = true
		this.states.forEach((state, index) => {
			const error = state.field.validate?.(values[index]!) ?? null
			if (!error) return
			valid = false
			state.statusEl.addClass('is-error')
			state.statusEl.setText(error)
		})
		if (!valid) return
		this.submitted = true
		this.resolve(values)
		this.close()
	}
}
