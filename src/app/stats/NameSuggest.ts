import { AbstractInputSuggest, type App } from 'obsidian'

const SHOWN = 60

/**
 * What a series can follow, offered as soon as the field is focused: the
 * names come from the notes, so nobody has to remember how they are spelled.
 */
export class NameSuggest extends AbstractInputSuggest<string> {
	constructor(
		app: App,
		input: HTMLInputElement,
		private readonly names: () => string[],
		onPick: (name: string) => void
	) {
		super(app, input)
		this.limit = SHOWN
		this.onSelect((name) => {
			this.setValue('')
			this.close()
			onPick(name)
		})
	}

	protected getSuggestions(query: string): string[] {
		const words = query.trim().toLowerCase().split(/\s+/)
		return this.names().filter((name) =>
			words.every((word) => name.toLowerCase().includes(word))
		)
	}

	renderSuggestion(name: string, el: HTMLElement): void {
		el.setText(name)
	}
}
