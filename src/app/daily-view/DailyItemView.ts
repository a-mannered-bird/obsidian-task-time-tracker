import { ItemView, Scope, WorkspaceLeaf, type Modifier } from 'obsidian'
import { mount, unmount } from 'svelte'
import DailyView from './DailyView.svelte'
import NoteLocationCard from 'app/notes/NoteLocationCard.svelte'
import { redoLatest, undoLatest } from 'app/vault/editHistory'
import type { DailyViewTab } from 'core/tracking/dailyViewTabs'
import type { TimelineReveal } from 'core/tracking/timeline'
import type TaskTimeTracker from 'main'

export const DAILY_VIEW = 'task-time-tracker-daily-view'

type TabSelector = {
	select(tab: DailyViewTab): void
	reveal(target: TimelineReveal): void
}

/** The component's exports are untyped outside Svelte files. */
function canSelectTab(
	exports: Record<string, unknown>
): exports is TabSelector {
	return (
		typeof exports.select === 'function' && typeof exports.reveal === 'function'
	)
}

function isTextField(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		((target instanceof HTMLInputElement && target.type !== 'checkbox') ||
			target instanceof HTMLTextAreaElement ||
			target.isContentEditable)
	)
}

export class DailyItemView extends ItemView {
	private plugin: TaskTimeTracker
	private dailyView: ReturnType<typeof mount> | undefined

	constructor(leaf: WorkspaceLeaf, plugin: TaskTimeTracker) {
		super(leaf)
		this.plugin = plugin
		this.scope = this.historyKeys()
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
		this.mountView()
	}

	async onClose() {
		await this.unmountView()
	}

	/**
	 * ⌘Z / ⌘⇧Z act on the history while this view is the active one, outside
	 * a text field, which keeps its native undo; the editor keeps its own.
	 * Not tied to the DOM focus: an action often removes the very button that
	 * had it, and a click beside the controls gives it to none.
	 */
	private historyKeys(): Scope {
		const scope = new Scope(this.app.scope)
		const bind = (modifiers: Modifier[], run: () => Promise<void>) =>
			scope.register(modifiers, 'z', (event) => {
				if (isTextField(event.target)) return true
				void run()
				return false
			})
		bind(['Mod'], () => undoLatest(this.plugin))
		bind(['Mod', 'Shift'], () => redoLatest(this.plugin))
		return scope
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

	/** Shows a block of the Timeline tab, once its note is loaded. */
	reveal(target: TimelineReveal) {
		if (this.dailyView && canSelectTab(this.dailyView))
			this.dailyView.reveal(target)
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
