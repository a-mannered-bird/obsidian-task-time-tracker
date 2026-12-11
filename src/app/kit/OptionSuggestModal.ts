import { SuggestModal, type App } from 'obsidian'
import type { ShownIcon } from 'core/model/icons'
import { prependLabelIcon } from './icon'

export type PickerOption<T> = {
	label: string
	/** Drawn before the label. */
	icon?: ShownIcon
	/** Muted text after the label. */
	note?: string
	value: T
}

type Options<T> = {
	placeholder: string
	options: PickerOption<T>[]
	/**
	 * Extra rows built from the typed text (e.g. a new metric), when it names
	 * no option exactly; empty for none.
	 */
	create?: (query: string) => PickerOption<T>[]
	/**
	 * Show the created rows first, and ask for them with nothing typed too
	 * (`create('')`), so creating is always the first choice.
	 */
	createFirst?: boolean
}

/**
 * Pick one of a short list of options, filtered by the typed text. Resolves
 * with the value picked, or null when dismissed.
 */
export function pickOption<T>(
	app: App,
	options: Options<T>
): Promise<T | null> {
	return new Promise((resolve) => {
		new OptionSuggestModal(app, options, resolve).open()
	})
}

class OptionSuggestModal<T> extends SuggestModal<PickerOption<T>> {
	private chosen = false

	constructor(
		app: App,
		private options: Options<T>,
		private resolve: (value: T | null) => void
	) {
		super(app)
		this.setPlaceholder(options.placeholder)
	}

	getSuggestions(query: string): PickerOption<T>[] {
		const needle = query.trim().toLowerCase()
		const matching = this.options.options.filter((option) =>
			option.label.toLowerCase().includes(needle)
		)
		const exact = matching.some(
			(option) => option.label.toLowerCase() === needle
		)
		const { create, createFirst = false } = this.options
		const created =
			(needle || createFirst) && !exact ? (create?.(query.trim()) ?? []) : []
		return createFirst ? [...created, ...matching] : [...matching, ...created]
	}

	renderSuggestion(option: PickerOption<T>, el: HTMLElement): void {
		el.createSpan({ text: option.label })
		if (option.icon) prependLabelIcon(el, option.icon)
		if (option.note) {
			el.createSpan({ cls: 'task-time-tracker-option-note', text: option.note })
		}
	}

	onChooseSuggestion(option: PickerOption<T>): void {
		this.chosen = true
		this.resolve(option.value)
	}

	onClose(): void {
		super.onClose()
		// Obsidian calls onChooseSuggestion after onClose; wait for it.
		window.setTimeout(() => {
			if (!this.chosen) this.resolve(null)
		})
	}
}
