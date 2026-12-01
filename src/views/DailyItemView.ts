import { ItemView, Scope, WorkspaceLeaf, type Modifier } from 'obsidian'
import { mount, unmount } from 'svelte'
import DailyView from '../components/DailyView.svelte'
import NoteLocationCard from '../components/NoteLocationCard.svelte'
import { redoLatest, undoLatest } from '../commands/editHistory'
import type { DailyViewTab } from '../core/dailyViewTabs'
import type TaskTimeTracker from '../main'

export const DAILY_VIEW = 'task-time-tracker-daily-view'

type TabSelector = { select(tab: DailyViewTab): void }

/** The component's exports are untyped outside Svelte files. */
function canSelectTab(
	exports: Record<string, unknown>
): exports is TabSelector {
	return typeof exports.select === 'function'
}

function isTextField(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target instanceof HTMLInputElement ||
			target instanceof HTMLTextAreaElement ||
			target.isContentEditable)
	)
}

export class DailyItemView extends ItemView {
	private plugin: TaskTimeTracker
	private dailyView: ReturnType<typeof mount> | undefined
	private readonly historyKeys = new Scope(this.app.scope)
	private keysActive = false

	constructor(leaf: WorkspaceLeaf, plugin: TaskTimeTracker) {
		super(leaf)
		this.plugin = plugin
	}

	getViewType() {
		return DAILY_VIEW
	}

	getDisplayText() {
		return 'Daily view'
	}

	getIcon() {
		return 'timer'
	}

	async onOpen() {
		this.registerHistoryKeys()
		this.mountView()
	}

	async onClose() {
		this.app.keymap.popScope(this.historyKeys)
		await this.unmountView()
	}

	/**
	 * ⌘Z / ⌘⇧Z act on the history while the focus is in this view, outside a
	 * text field, which keeps its native undo; the editor keeps its own.
	 * Pushed by hand: Obsidian does not make a sidebar view's own `scope`
	 * the active one when it gets the focus (seen on 1.15.1).
	 */
	private registerHistoryKeys() {
		const bind = (modifiers: Modifier[], run: () => Promise<void>) =>
			this.historyKeys.register(modifiers, 'z', (event) => {
				if (isTextField(event.target)) return true
				void run()
				return false
			})
		bind(['Mod'], () => undoLatest(this.plugin))
		bind(['Mod', 'Shift'], () => redoLatest(this.plugin))
		this.registerDomEvent(this.containerEl, 'focusin', () => {
			if (this.keysActive) return
			this.app.keymap.pushScope(this.historyKeys)
			this.keysActive = true
		})
		this.registerDomEvent(this.containerEl, 'focusout', (event) => {
			const next = event.relatedTarget
			if (next instanceof Node && this.containerEl.contains(next)) return
			this.app.keymap.popScope(this.historyKeys)
			this.keysActive = false
		})
	}

	/** Re-create the Svelte component so it picks up new settings. */
	async remount() {
		await this.unmountView()
		this.mountView()
	}

	selectTab(tab: DailyViewTab) {
		if (this.dailyView && canSelectTab(this.dailyView))
			this.dailyView.select(tab)
	}

	/** The view, or a card while there are no notes to track in. */
	private mountView() {
		const source = this.plugin.getNoteSource()
		this.dailyView =
			source.status === 'ready'
				? mount(DailyView, {
						target: this.contentEl,
						props: {
							app: this.app,
							plugin: this.plugin,
							notes: source.config,
							leaf: this.leaf,
						},
					})
				: mount(NoteLocationCard, {
						target: this.contentEl,
						props: { plugin: this.plugin, status: source.status },
					})
	}

	private async unmountView() {
		if (this.dailyView) {
			await unmount(this.dailyView)
			this.dailyView = undefined
		}
	}
}
