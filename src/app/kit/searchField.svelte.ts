import { SearchComponent } from 'obsidian'

/**
 * Svelte action mounting Obsidian's search field (for its clear button),
 * kept in sync both ways with a query that may also change from elsewhere.
 */
export function searchField(
	container: HTMLElement,
	options: {
		placeholder: string
		label: string
		get: () => string
		set: (query: string) => void
		disabled?: () => boolean
	}
) {
	const search = new SearchComponent(container)
		.setPlaceholder(options.placeholder)
		.onChange(options.set)
	search.inputEl.setAttribute('aria-label', options.label)
	// Obsidian leaves its clear button unnamed.
	search.clearButtonEl.setAttribute('aria-label', 'Clear filter')
	$effect(() => {
		const query = options.get()
		if (search.getValue() === query) return
		search.setValue(query)
		// Shows or hides the clear button for the new value.
		search.onChanged()
	})
	$effect(() => {
		search.setDisabled(options.disabled?.() ?? false)
	})
}
