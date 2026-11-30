import { AbstractInputSuggest, type App } from 'obsidian'

/**
 * Autocomplete over vault paths: the folders, or the notes without their
 * `.md` (as the core plugins store a template). A picked path fills the
 * input, then `onPick` runs.
 */
export class PathSuggest extends AbstractInputSuggest<string> {
	constructor(
		app: App,
		inputEl: HTMLInputElement,
		private kind: 'folder' | 'note',
		onPick: (path: string) => void
	) {
		super(app, inputEl)
		this.onSelect((path) => {
			this.setValue(path)
			this.close()
			onPick(path)
		})
	}

	protected getSuggestions(query: string): string[] {
		const needle = query.trim().toLowerCase()
		const { vault } = this.app
		const paths =
			this.kind === 'folder'
				? vault.getAllFolders(false).map((folder) => folder.path)
				: vault.getMarkdownFiles().map((file) => file.path.slice(0, -3))
		return paths
			.filter((path) => path.toLowerCase().includes(needle))
			.sort((a, b) => a.localeCompare(b))
			.slice(0, 50)
	}

	renderSuggestion(path: string, el: HTMLElement): void {
		el.setText(path)
	}
}
