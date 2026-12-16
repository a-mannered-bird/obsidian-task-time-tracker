import {
	FuzzySuggestModal,
	prepareFuzzySearch,
	type App,
	type FuzzyMatch,
	type SearchResult,
} from 'obsidian'
import type { TagMapping } from 'core/model/types/tags'
import type { Task } from 'core/model/types/tasks'
import {
	groupBreaks,
	selectionAfter,
	suggestionChoice,
	suggestionGroup,
	suggestionLabel,
	suggestionMeta,
	suggestionRunning,
	suggestionTags,
	taskSuggestions,
	VAULT_DISPLAY_LIMIT,
	type GroupBreak,
	type TaskSuggestion,
	type UsualTimes,
	type VaultPickerEntries,
} from 'core/tracking/taskPicker'
import { prepareWordSearch } from 'core/model/wordSearch'
import type { IconLabel } from 'core/model/icons'
import { iconAvailable, prependLabelIcon } from './icon'
import type { TaskChoice } from 'core/tracking/toggle'

/** What the picker shows of one version of the note. */
export type PickerNote = {
	/** The tasks offered. */
	tasks: Task[]
	/**
	 * Every task name of the note, running ones included: neither the create
	 * row nor the vault entries may offer a twin of a task merely left out of
	 * the offered ones.
	 */
	names: string[]
}

type Options = {
	placeholder: string
	/** The note's task listed first and highlighted, until something is typed. */
	first?: string
	tagMappings: TagMapping[]
	note: PickerNote
	/**
	 * Subscribe to newer versions of the note while the picker is open, so
	 * the rows follow a background change (sync, the tracker tab); returns
	 * the unsubscribe function.
	 */
	watch?: (update: (note: PickerNote) => void) => () => void
	/**
	 * Vault-wide suggestions shown below the note's tasks. May resolve after
	 * the modal opened; a loading row is shown until then. Omit for a
	 * note-only picker (which also disables creating tasks from the typed
	 * text).
	 */
	vaultEntries?: Promise<VaultPickerEntries>
	/**
	 * How long each task usually takes, shown on its row once known; left out
	 * of the pickers where it says nothing.
	 */
	usualTimes?: Promise<UsualTimes>
	/** Heading over the note's tasks: `Today`, or the note's day. */
	noteHeading: string
}

type ModalItem = TaskSuggestion<SearchResult>

/**
 * Fuzzy picker over the note's tasks plus the optional vault entries.
 * Resolves with the choice (a vault or created task is not running), or
 * null when the modal is dismissed without one.
 */
export function pickTask(
	app: App,
	options: Options
): Promise<TaskChoice | null> {
	return new Promise((resolve) => {
		new TaskSuggestModal(app, options, resolve).open()
	})
}

class TaskSuggestModal extends FuzzySuggestModal<ModalItem> {
	private chosen = false
	private note: PickerNote
	/** Null while loading. */
	private vaultEntries: VaultPickerEntries | null = null
	private usualTimes: UsualTimes | null = null
	private unwatch: (() => void) | null = null
	/** The heading or separator shown above a row, by row. */
	private breaks = new Map<ModalItem, GroupBreak>()

	constructor(
		app: App,
		private options: Options,
		private resolve: (task: TaskChoice | null) => void
	) {
		super(app)
		this.setPlaceholder(options.placeholder)
		this.note = options.note
		this.limitToNote()
		if (options.vaultEntries) {
			void options.vaultEntries.then((entries) => {
				this.vaultEntries = entries
				this.refreshSuggestions()
			})
		}
		void options.usualTimes?.then((usualTimes) => {
			this.usualTimes = usualTimes
			this.refreshSuggestions()
		})
	}

	onOpen(): void {
		void super.onOpen()
		this.unwatch =
			this.options.watch?.((note) => {
				this.note = note
				this.limitToNote()
				this.refreshSuggestions()
			}) ?? null
	}

	getItems(): ModalItem[] {
		return this.rankedSuggestions('').map((match) => match.item)
	}

	/**
	 * The rows of taskSuggestions, shared with the tracker's bar. The create
	 * row comes last, so Enter keeps selecting the best match and creating a
	 * near-duplicate takes a deliberate arrow-down.
	 */
	getSuggestions(query: string): FuzzyMatch<ModalItem>[] {
		const suggestions = this.rankedSuggestions(query)
		const breaks = groupBreaks(
			suggestions.map((match) => suggestionGroup(match.item)),
			this.options.noteHeading
		)
		this.breaks = new Map()
		for (const [index, entry] of breaks) {
			const item = suggestions[index]?.item
			if (item) this.breaks.set(item, entry)
		}
		return suggestions
	}

	private rankedSuggestions(query: string): FuzzyMatch<ModalItem>[] {
		// Not super.getSuggestions: it matches the query as one string, so
		// words typed in another order than the task name's would not match.
		const rows = taskSuggestions({
			query,
			tasks: this.note.tasks,
			first: this.options.first,
			noteNames: this.note.names,
			vault: this.options.vaultEntries
				? (this.vaultEntries ?? 'loading')
				: null,
			prepareMatch: (words) => prepareWordSearch(words, prepareFuzzySearch),
			otherLimit: VAULT_DISPLAY_LIMIT,
			offersCreate: this.options.vaultEntries !== undefined,
		})
		return rows.map((row) => ({ item: row, match: this.highlight(row) }))
	}

	/** The match on the task name, the label's text; null on a tag-only match. */
	private highlight(row: ModalItem): SearchResult {
		if (row.kind === 'create' || row.kind === 'loading' || !row.match) {
			return NO_MATCH
		}
		return row.match
	}

	getItemText(item: ModalItem): string {
		return this.label(item).text
	}

	private label(item: ModalItem): IconLabel {
		return suggestionLabel(item, this.options.tagMappings, iconAvailable)
	}

	renderSuggestion(match: FuzzyMatch<ModalItem>, el: HTMLElement): void {
		super.renderSuggestion(match, el)
		const { item } = match
		const { icon } = this.label(item)
		if (icon) prependLabelIcon(el, icon)
		if (suggestionRunning(item)) {
			el.addClass('task-time-tracker-running-suggestion')
		}
		if (item.kind === 'vault') {
			el.addClass('task-time-tracker-vault-suggestion')
		} else if (item.kind === 'loading') {
			el.addClass('task-time-tracker-loading-suggestion')
		} else if (item.kind === 'create') {
			el.addClass('task-time-tracker-create-suggestion')
		}
		// Both float right, the first one created outermost.
		const meta = suggestionMeta(item, this.usualTimes)
		if (meta) {
			el.createSpan({ cls: 'task-time-tracker-suggestion-meta', text: meta })
		}
		const tags = suggestionTags(item)
		if (tags) {
			el.createSpan({ cls: 'task-time-tracker-suggestion-tags', text: tags })
		}
		const entry = this.breaks.get(item)
		if (entry) insertBreak(el, entry)
	}

	onChooseItem(item: ModalItem): void {
		const choice = suggestionChoice(item)
		if (!choice) return
		this.chosen = true
		this.resolve(choice)
	}

	onClose(): void {
		super.onClose()
		this.unwatch?.()
		// Obsidian closes the modal before calling onChooseItem, so decide
		// whether this was a dismissal only after the current tick.
		window.setTimeout(() => {
			if (!this.chosen) this.resolve(null)
		})
	}

	/**
	 * taskSuggestions already caps the vault rows; room for every note task,
	 * those rows and the last rows (loading, resurfaced, create).
	 */
	private limitToNote() {
		this.limit = this.note.tasks.length + VAULT_DISPLAY_LIMIT + 3
	}

	/**
	 * Re-run the suggestion query, keeping the highlighted row on the same
	 * task: the rows may reorder under a user about to press Enter.
	 */
	private refreshSuggestions() {
		const chooser = suggestionChooser(this)
		const previous = rowsOf(chooser)
		const selected = chooser?.selectedItem ?? 0
		if (hasUpdateSuggestions(this)) this.updateSuggestions()
		else this.inputEl.dispatchEvent(new Event('input'))
		const index = selectionAfter(previous, selected, rowsOf(chooser))
		if (chooser && index !== null) chooser.setSelectedItem(index, undefined)
	}
}

function rowsOf(chooser: SuggestionChooser | null): ModalItem[] {
	return chooser?.values?.map((match) => match.item) ?? []
}

/**
 * Put a heading or separator above the row, outside it: inside, it would
 * be highlighted and chosen with the row. The rows are in the list when
 * rendered; should one not be yet, the break goes at the row's top.
 */
function insertBreak(el: HTMLElement, entry: GroupBreak) {
	const breakEl = el.doc.createElement('div')
	if ('heading' in entry) {
		breakEl.addClass('task-time-tracker-suggestion-group')
		breakEl.setText(entry.heading)
	} else {
		breakEl.addClass('task-time-tracker-suggestion-separator')
	}
	if (el.parentElement) el.before(breakEl)
	else el.prepend(breakEl)
}

const NO_MATCH: SearchResult = { score: 0, matches: [] }

/** SuggestModal re-queries through this undocumented but stable method. */
function hasUpdateSuggestions(
	value: unknown
): value is { updateSuggestions(): void } {
	return (
		typeof value === 'object' &&
		value !== null &&
		typeof (value as { updateSuggestions?: unknown }).updateSuggestions ===
			'function'
	)
}

/**
 * The rows and highlight of a SuggestModal live in its undocumented
 * `chooser` (see obsidian-typings); null when it is not there, in which case
 * a refresh highlights the first row again.
 */
type SuggestionChooser = {
	values: FuzzyMatch<ModalItem>[] | null
	selectedItem: number
	setSelectedItem(index: number, event: Event | undefined): void
}

function suggestionChooser(modal: object): SuggestionChooser | null {
	if (!('chooser' in modal)) return null
	return isSuggestionChooser(modal.chooser) ? modal.chooser : null
}

function isSuggestionChooser(value: unknown): value is SuggestionChooser {
	return (
		typeof value === 'object' &&
		value !== null &&
		'selectedItem' in value &&
		typeof value.selectedItem === 'number' &&
		'setSelectedItem' in value &&
		typeof value.setSelectedItem === 'function' &&
		'values' in value &&
		(value.values === null || Array.isArray(value.values))
	)
}
