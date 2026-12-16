import {
	completeLink,
	openLinkQuery,
	rankLinkTargets,
	type Suggestion,
} from 'core/model/noteField'
import {
	completeLine,
	openLine,
	rankNoteLines,
} from 'core/model/noteLineSuggest'
import {
	ButtonComponent,
	Modal,
	renderMatches,
	Scope,
	Setting,
	type App,
} from 'obsidian'
import { focusInput } from 'app/kit/focusInput'
import { addCheckboxRow, type PromptCheckbox } from 'app/kit/TextPromptModal'

export type NoteFieldAnswer =
	| { kind: 'save'; text: string }
	| { kind: 'delete' }

type Options = {
	taskName: string
	/** The note as it reads now, null for a task without one. */
	text: string | null
	/** Where links typed in the note are resolved from. */
	sourcePath: string
	/** Lines of the task's other notes, offered for the one being typed. */
	otherLines: Promise<string[]>
	alwaysAsk: PromptCheckbox
	/** A second box by the buttons, End day's way out of its round. */
	checkbox?: PromptCheckbox
}

/** Keys moving the caret away from what the list completes. */
const CARET_KEYS = [
	'ArrowLeft',
	'ArrowRight',
	'Home',
	'End',
	'PageUp',
	'PageDown',
]

/**
 * Ask for a task's note, several lines, `[[` completing a vault note's link
 * and each line completed from the task's other notes.
 * Resolves with the text to save, a deletion, or null when dismissed.
 */
export function promptNoteField(
	app: App,
	options: Options
): Promise<NoteFieldAnswer | null> {
	return new Promise((resolve) => {
		new NoteFieldModal(app, options, resolve).open()
	})
}

class NoteFieldModal extends Modal {
	private answered = false
	private field!: HTMLTextAreaElement
	private listEl!: HTMLElement
	private suggestions: Suggestion[] = []
	private kind: 'link' | 'line' = 'link'
	/**
	 * Null while no line is chosen: a list of lines opens by itself, so it
	 * must not take the Enter of someone writing something else.
	 */
	private selected: number | null = null
	private otherLines: string[] = []
	/**
	 * On top of the modal's while the list shows, so that Escape closes the
	 * list rather than the modal, as in Obsidian's own suggestions.
	 */
	private listScope = new Scope(this.scope)
	private listScoped = false

	constructor(
		app: App,
		private options: Options,
		private resolve: (answer: NoteFieldAnswer | null) => void
	) {
		super(app)
	}

	onOpen(): void {
		const { taskName, text, alwaysAsk, checkbox } = this.options
		this.modalEl.addClass('task-time-tracker-note-field')
		this.setTitle(`Note on ${taskName}`)

		this.field = this.contentEl.createEl('textarea', {
			cls: 'task-time-tracker-note-input',
			attr: {
				'aria-label': `Note on ${taskName}`,
				placeholder: 'How did it go? Type [[ to link a note.',
				rows: '5',
			},
		})
		this.field.value = text ?? ''
		this.field.addEventListener('input', () =>
			this.refreshSuggestions({ typing: true })
		)
		this.field.addEventListener('click', () =>
			this.refreshSuggestions({ typing: false })
		)
		this.field.addEventListener('blur', () => this.closeList())
		void this.options.otherLines.then((lines) => (this.otherLines = lines))
		this.field.addEventListener('keydown', (event) => this.onKey(event))
		// Floating over the modal, as Obsidian's own suggestions do: inside
		// it, the list would push the rows below it down.
		this.listEl = this.contentEl.doc.body.createDiv({
			cls: ['suggestion-container', 'task-time-tracker-note-links'],
			attr: { role: 'listbox' },
		})
		this.listEl.hide()
		this.listScope.register([], 'Escape', () => {
			this.closeList()
			return false
		})
		focusInput(this.field, { select: false })

		new Setting(this.contentEl)
			.setName('Always ask when completing this task')
			.setDesc('Ticking it opens this note.')
			.addToggle((toggle) =>
				toggle.setValue(alwaysAsk.checked).onChange(alwaysAsk.onChange)
			)

		if (checkbox) addCheckboxRow(this.contentEl, checkbox)
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' })
		if (text !== null) {
			new ButtonComponent(buttons)
				.setButtonText('Delete')
				.setWarning()
				.onClick(() => this.answer({ kind: 'delete' }))
		}
		new ButtonComponent(buttons)
			.setButtonText('Cancel')
			.onClick(() => this.close())
		new ButtonComponent(buttons)
			.setButtonText('Save')
			.setCta()
			.onClick(() => this.save())
	}

	onClose(): void {
		this.scopeList(false)
		this.listEl.remove()
		this.contentEl.empty()
		if (!this.answered) this.resolve(null)
	}

	private onKey(event: KeyboardEvent): void {
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault()
			this.save()
			return
		}
		if (this.suggestions.length === 0) return
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			if (event.key === 'ArrowUp' && this.selected === null) {
				this.closeList()
				return
			}
			event.preventDefault()
			this.moveSelection(event.key === 'ArrowDown' ? 1 : -1)
		} else if (event.key === 'Enter' || event.key === 'Tab') {
			// With no line chosen, Enter breaks the line as usual.
			if (event.key === 'Enter' && this.selected === null) return
			event.preventDefault()
			this.pick(this.suggestions[this.selected ?? 0]!)
		} else if (CARET_KEYS.includes(event.key)) {
			this.closeList()
		}
	}

	private moveSelection(step: 1 | -1): void {
		const count = this.suggestions.length
		if (this.selected === null) this.selected = 0
		else if (this.kind === 'line' && this.selected + step < 0)
			this.selected = null
		else this.selected = (this.selected + step + count) % count
		this.renderSuggestions()
	}

	private linkTargets(): string[] {
		const { vault, metadataCache } = this.app
		return vault
			.getMarkdownFiles()
			.map((file) =>
				metadataCache.fileToLinktext(file, this.options.sourcePath, true)
			)
	}

	/**
	 * Offer links inside a `[[`, else, while typing, the lines of the task's
	 * other notes.
	 */
	private refreshSuggestions({ typing }: { typing: boolean }): void {
		const { value, selectionStart: caret } = this.field
		const link = openLinkQuery(value, caret)
		const line = typing && !link ? openLine(value, caret) : null
		if (link) {
			this.kind = 'link'
			this.suggestions = rankLinkTargets(this.linkTargets(), link.query)
			this.selected = 0
		} else {
			this.kind = 'line'
			this.suggestions = line
				? rankNoteLines(this.otherLines, line.query, value)
				: []
			this.selected = null
		}
		this.renderSuggestions()
	}

	private closeList(): void {
		if (this.suggestions.length === 0) return
		this.suggestions = []
		this.renderSuggestions()
	}

	private renderSuggestions(): void {
		this.listEl.empty()
		this.listEl.setAttr(
			'aria-label',
			this.kind === 'link' ? 'Notes to link' : 'Lines of other notes'
		)
		this.listEl.toggle(this.suggestions.length > 0)
		this.scopeList(this.suggestions.length > 0)
		this.placeList()
		this.suggestions.forEach((suggestion, index) => {
			const row = this.listEl.createDiv({
				cls: [
					'suggestion-item',
					...(index === this.selected ? ['is-selected'] : []),
				],
				attr: {
					role: 'option',
					'aria-selected': String(index === this.selected),
				},
			})
			renderMatches(row, suggestion.text, suggestion.matches)
			// Before the field loses its focus, so the caret is still known.
			row.addEventListener('mousedown', (event) => {
				event.preventDefault()
				this.pick(suggestion)
			})
		})
	}

	private scopeList(shown: boolean): void {
		if (shown === this.listScoped) return
		this.listScoped = shown
		if (shown) this.app.keymap.pushScope(this.listScope)
		else this.app.keymap.popScope(this.listScope)
	}

	/** Under the field, over whatever of the modal is below it. */
	private placeList(): void {
		const field = this.field.getBoundingClientRect()
		this.listEl.setCssStyles({
			top: `${field.bottom + 4}px`,
			left: `${field.left}px`,
			width: `${field.width}px`,
			maxHeight: `${Math.max(120, window.innerHeight - field.bottom - 16)}px`,
		})
	}

	private pick({ text }: Suggestion): void {
		const { value, selectionStart: caret } = this.field
		const isLink = this.kind === 'link'
		const open = isLink ? openLinkQuery(value, caret) : openLine(value, caret)
		if (!open) return
		const complete = isLink ? completeLink : completeLine
		const done = complete(value, caret, open.start, text)
		this.field.value = done.text
		this.field.setSelectionRange(done.caret, done.caret)
		this.field.focus()
		this.closeList()
	}

	private save(): void {
		this.answer({ kind: 'save', text: this.field.value })
	}

	private answer(answer: NoteFieldAnswer): void {
		this.answered = true
		this.resolve(answer)
		this.close()
	}
}
