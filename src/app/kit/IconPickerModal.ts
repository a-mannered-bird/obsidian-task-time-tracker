import {
	DropdownComponent,
	Modal,
	prepareFuzzySearch,
	setIcon,
	type App,
} from 'obsidian'
import { hiddenIcons, lucideMetadata } from 'core/model/iconMetadata'
import { iconName, type ShownIcon } from 'core/model/icons'
import {
	iconSections,
	moveInGrid,
	sectionInView,
	type GridMove,
	type IconCell,
	type IconSection,
} from 'core/model/iconPicker'
import { focusInput } from './focusInput'
import { lucideIcons } from './icon'

export type IconPickerOptions = {
	title: string
	description?: string
	/** The icon set, null for none; kept and flagged if this device lacks it. */
	current: string | null
	/** The icons of the other tags and metrics, in their colors. */
	used: ShownIcon[]
	/** The color of what is edited, previewed on the icons offered. */
	color?: string
	/** What None leaves: no icon, or a metric's default. */
	none: { label: string; icon?: string }
}

/** The icon picked, null for None; null itself when dismissed. */
export function pickIcon(
	app: App,
	options: IconPickerOptions
): Promise<{ icon: string | null } | null> {
	return new Promise((resolve) => {
		new IconPickerModal(app, options, resolve).open()
	})
}

/** The icons draw in batches as the grid scrolls: 2,500 at once is slow on phones. */
const BATCH = 240

const ARROWS: Record<string, GridMove> = {
	ArrowLeft: 'left',
	ArrowRight: 'right',
	ArrowUp: 'up',
	ArrowDown: 'down',
}

type Shown = { cell: IconCell; section: number }

class IconPickerModal extends Modal {
	private picked = false
	private shown: Shown[] = []
	private sections: IconSection[] = []
	private cellEls: HTMLElement[] = []
	private gridEls: HTMLElement[] = []
	private active = 0
	private query = ''
	private resultsEl!: HTMLElement
	private nameEl!: HTMLElement
	private jumpMenu!: DropdownComponent

	constructor(
		app: App,
		private options: IconPickerOptions,
		private resolve: (choice: { icon: string | null } | null) => void
	) {
		super(app)
	}

	onOpen(): void {
		const { title, description, color } = this.options
		this.modalEl.addClass('task-time-tracker-icon-picker')
		this.setTitle(title)
		if (description) this.contentEl.createEl('p', { text: description })
		const controls = this.contentEl.createDiv({
			cls: 'task-time-tracker-icon-controls',
		})
		const input = controls.createEl('input', {
			type: 'search',
			cls: 'task-time-tracker-icon-search',
			attr: { placeholder: 'Search icons', 'aria-label': 'Search icons' },
		})
		this.jumpMenu = new DropdownComponent(controls).onChange((value) =>
			this.jumpTo(Number(value))
		)
		this.jumpMenu.selectEl.setAttribute('aria-label', 'Jump to category')
		this.resultsEl = this.contentEl.createDiv({
			cls: 'task-time-tracker-icon-results',
		})
		if (color) this.resultsEl.style.setProperty('--icon-color', color)
		this.nameEl = this.contentEl.createDiv({
			cls: 'task-time-tracker-icon-name',
			attr: { 'aria-live': 'polite' },
		})
		input.addEventListener('input', () => {
			this.query = input.value
			this.show()
		})
		input.addEventListener('keydown', (event) => this.keydown(event))
		this.resultsEl.addEventListener('scroll', () => {
			this.renderNearEnd()
			this.followScroll()
		})
		this.show()
		// The sections without a search, the same until the picker closes.
		this.sections.forEach(({ title, cells }, index) => {
			if (!title) return
			const label = index === 0 ? title : `${title} (${cells.length})`
			this.jumpMenu.addOption(String(index), label)
		})
		focusInput(input, { select: false })
	}

	onClose(): void {
		this.contentEl.empty()
		if (!this.picked) this.resolve(null)
	}

	private show(): void {
		const { current, used } = this.options
		const metadata = lucideMetadata()
		const hidden = hiddenIcons()
		this.sections = iconSections({
			ids: lucideIcons(),
			current,
			used,
			hidden: (id) => hidden.has(id),
			metadata: (id) => metadata.get(id),
			query: this.query,
			prepareWord: prepareFuzzySearch,
		})
		this.shown = this.sections.flatMap((section, index) =>
			section.cells.map((cell) => ({ cell, section: index }))
		)
		this.resultsEl.empty()
		this.resultsEl.scrollTop = 0
		this.cellEls = []
		this.gridEls = []
		const searching = this.query.trim() !== ''
		this.active = Math.min(searching ? 1 : 0, this.shown.length - 1)
		// Matches are one list: there is nothing to jump to.
		this.jumpMenu.setDisabled(searching).setValue('0')
		this.renderUpTo(BATCH)
		this.highlight()
	}

	/** Scrolls a section's title to the top, the arrows on its first icon. */
	private jumpTo(section: number): void {
		const first = this.shown.findIndex((shown) => shown.section === section)
		if (first < 0) return
		this.renderUpTo(first + BATCH)
		this.active = first
		this.highlight()
		this.resultsEl.scrollTop = this.gridEls[section]!.parentElement!.offsetTop
	}

	private followScroll(): void {
		if (this.jumpMenu.selectEl.disabled) return
		const { scrollTop, clientHeight, scrollHeight } = this.resultsEl
		const spans = this.gridEls.map((grid) => {
			const group = grid.parentElement!
			return {
				top: group.offsetTop,
				bottom: group.offsetTop + group.offsetHeight,
			}
		})
		const section = sectionInView(
			spans,
			{
				top: scrollTop,
				height: clientHeight,
				atEnd: scrollTop + clientHeight >= scrollHeight - 1,
			},
			Number(this.jumpMenu.getValue())
		)
		this.jumpMenu.setValue(String(section))
	}

	/**
	 * Draws the cells up to `count`, past those already drawn. A section is
	 * created with its first cell: empty headers waiting below the drawn
	 * cells would keep the scroll from reaching the end that draws more.
	 */
	private renderUpTo(count: number): void {
		const end = Math.min(count, this.shown.length)
		for (let index = this.cellEls.length; index < end; index++) {
			const { cell, section } = this.shown[index]!
			const grid = (this.gridEls[section] ??= this.renderSection(
				this.sections[section]!
			))
			this.cellEls.push(this.renderCell(grid, cell, index))
		}
	}

	/** A section's title, its grid, returned, and the unavailable icon's note. */
	private renderSection(section: IconSection): HTMLElement {
		const group = this.resultsEl.createDiv({
			cls: 'task-time-tracker-icon-section',
		})
		if (section.title) {
			group.createDiv({
				cls: 'task-time-tracker-icon-section-title',
				text: section.title,
			})
		}
		const grid = group.createDiv({
			cls: 'task-time-tracker-icon-grid',
			attr: { role: 'group', 'aria-label': section.title ?? 'Matches' },
		})
		const unavailable = section.cells.find(
			(cell) => cell.kind === 'icon' && !cell.available
		)
		if (unavailable?.kind === 'icon') {
			group.createDiv({
				cls: 'task-time-tracker-icon-unavailable',
				text: `${iconName(unavailable.id)}: not available on this device`,
			})
		}
		return grid
	}

	private renderNearEnd(): void {
		const { scrollTop, clientHeight, scrollHeight } = this.resultsEl
		if (scrollTop + clientHeight > scrollHeight - clientHeight) {
			this.renderUpTo(this.cellEls.length + BATCH)
		}
	}

	private renderCell(
		grid: HTMLElement,
		cell: IconCell,
		index: number
	): HTMLElement {
		const name = this.cellName(cell)
		const button = grid.createEl('button', {
			cls: 'task-time-tracker-icon-cell clickable-icon',
			attr: { 'aria-label': name, 'aria-pressed': String(cell.current) },
		})
		if (cell.kind === 'none') {
			button.addClass('is-none')
			setIcon(button, this.options.none.icon ?? 'lucide-ban')
		} else {
			if (cell.color) button.style.setProperty('--icon-color', cell.color)
			if (cell.available) setIcon(button, cell.id)
			else button.addClass('is-unavailable')
		}
		if (cell.current) button.addClass('is-current')
		button.addEventListener('click', () => this.pick(cell))
		button.addEventListener('pointerenter', () => this.nameEl.setText(name))
		button.addEventListener('pointerleave', () => this.showActiveName())
		button.addEventListener('focus', () => {
			this.active = index
			this.highlight()
		})
		return button
	}

	private cellName(cell: IconCell): string {
		if (cell.kind === 'none') return this.options.none.label
		return cell.available
			? iconName(cell.id)
			: `${iconName(cell.id)} (not available on this device)`
	}

	private keydown(event: KeyboardEvent): void {
		const move = ARROWS[event.key]
		// Left and right move the caret while there is text to move it in.
		const typing =
			(move === 'left' || move === 'right') &&
			event.target instanceof HTMLInputElement &&
			event.target.value !== ''
		if (move && !typing) {
			event.preventDefault()
			this.active = moveInGrid(
				this.sections.map((section) => section.cells.length),
				this.columns(),
				this.active,
				move
			)
			this.renderUpTo(this.active + BATCH)
			this.highlight()
		} else if (event.key === 'Enter') {
			event.preventDefault()
			const shown = this.shown[this.active]
			if (shown) this.pick(shown.cell)
		}
	}

	private columns(): number {
		const grid = this.gridEls[0]
		if (!grid) return 1
		const template = getComputedStyle(grid).gridTemplateColumns
		return Math.max(1, template.split(' ').filter(Boolean).length)
	}

	private highlight(): void {
		this.cellEls.forEach((el, index) =>
			el.toggleClass('is-selected', index === this.active)
		)
		this.cellEls[this.active]?.scrollIntoView({ block: 'nearest' })
		this.showActiveName()
	}

	private showActiveName(): void {
		const shown = this.shown[this.active]
		this.nameEl.setText(shown ? this.cellName(shown.cell) : '')
	}

	private pick(cell: IconCell): void {
		this.picked = true
		this.resolve({ icon: cell.kind === 'none' ? null : cell.id })
		this.close()
	}
}
