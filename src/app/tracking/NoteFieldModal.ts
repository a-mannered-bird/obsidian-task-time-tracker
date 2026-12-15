import {
	completeLink,
	openLinkQuery,
	rankLinkTargets,
} from 'core/model/noteField'
import { ButtonComponent, Modal, Scope, Setting, type App } from 'obsidian'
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
	alwaysAsk: PromptCheckbox
	/** A second box by the buttons, End day's way out of its round. */
	checkbox?: PromptCheckbox
}

/**
 * Ask for a task's note, several lines, `[[` completing a vault note's link.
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
	private suggestions: string[] = []
	private selected = 0
	/** Escape closed the list: it stays closed until the next key. */
	private dismissed = false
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
		this.field.addEventListener('input', () => this.refreshSuggestions())
		this.field.addEventListener('click', () => this.refreshSuggestions())
		this.field.addEventListener('keydown', (event) => this.onKey(event))
		// Floating over the modal, as Obsidian's own suggestions do: inside
		// it, the list would push the rows below it down.
		this.listEl = this.contentEl.doc.body.createDiv({
			cls: ['suggestion-container', 'task-time-tracker-note-links'],
			attr: { role: 'listbox', 'aria-label': 'Notes to link' },
		})
		this.listEl.hide()
		this.listScope.register([], 'Escape', () => {
			this.dismissed = true
			this.refreshSuggestions()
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
		if (event.key !== 'Escape') this.dismissed = false
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault()
			this.save()
			return
		}
		if (this.suggestions.length === 0) return
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault()
			const step = event.key === 'ArrowDown' ? 1 : -1
			const count = this.suggestions.length
			this.selected = (this.selected + step + count) % count
			this.renderSuggestions()
		} else if (event.key === 'Enter' || event.key === 'Tab') {
			event.preventDefault()
			this.pick(this.suggestions[this.selected]!)
		}
	}

	private linkTargets(): string[] {
		const { vault, metadataCache } = this.app
		return vault
			.getMarkdownFiles()
			.map((file) =>
				metadataCache.fileToLinktext(file, this.options.sourcePath, true)
			)
	}

	private refreshSuggestions(): void {
		const caret = this.field.selectionStart
		const open = this.dismissed ? null : openLinkQuery(this.field.value, caret)
		this.suggestions = open
			? rankLinkTargets(this.linkTargets(), open.query)
			: []
		this.selected = 0
		this.renderSuggestions()
	}

	private renderSuggestions(): void {
		this.listEl.empty()
		this.listEl.toggle(this.suggestions.length > 0)
		this.scopeList(this.suggestions.length > 0)
		this.placeList()
		this.suggestions.forEach((linktext, index) => {
			const row = this.listEl.createDiv({
				cls: [
					'suggestion-item',
					...(index === this.selected ? ['is-selected'] : []),
				],
				text: linktext,
				attr: {
					role: 'option',
					'aria-selected': String(index === this.selected),
				},
			})
			// Before the field loses its focus, so the caret is still known.
			row.addEventListener('mousedown', (event) => {
				event.preventDefault()
				this.pick(linktext)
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

	private pick(linktext: string): void {
		const caret = this.field.selectionStart
		const open = openLinkQuery(this.field.value, caret)
		if (!open) return
		const done = completeLink(this.field.value, caret, open.start, linktext)
		this.field.value = done.text
		this.field.setSelectionRange(done.caret, done.caret)
		this.field.focus()
		this.refreshSuggestions()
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
