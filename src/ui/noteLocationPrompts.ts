import { Modal, Setting, type App } from 'obsidian'
import {
	CHOICE_TITLE,
	CHOOSE_DAILY,
	CHOOSE_TRACKER,
	choiceMessage,
	switchWarning,
	USE_DAILY_INSTEAD,
	USE_TRACKER_INSTEAD,
	type NoteLocation,
} from 'core/noteLocation'
import type { DailyNotesConfig } from 'core/dailyNotes'
import { confirm } from './ConfirmModal'

/** Asks where tracking goes; null when dismissed. */
export function chooseNoteLocation(
	app: App,
	trackingNotes: DailyNotesConfig
): Promise<NoteLocation | null> {
	return new Promise((resolve) => {
		new NoteLocationModal(app, trackingNotes, resolve).open()
	})
}

class NoteLocationModal extends Modal {
	private chosen: NoteLocation | null = null

	constructor(
		app: App,
		private trackingNotes: DailyNotesConfig,
		private resolve: (location: NoteLocation | null) => void
	) {
		super(app)
	}

	onOpen(): void {
		this.setTitle(CHOICE_TITLE)
		this.contentEl.createEl('p', { text: choiceMessage(this.trackingNotes) })
		new Setting(this.contentEl)
			.addButton((button) =>
				button.setButtonText(CHOOSE_TRACKER).onClick(() => this.pick('tracker'))
			)
			.addButton((button) =>
				button
					.setButtonText(CHOOSE_DAILY)
					.setCta()
					.onClick(() => this.pick('daily'))
			)
	}

	private pick(location: NoteLocation) {
		this.chosen = location
		this.close()
	}

	onClose(): void {
		this.contentEl.empty()
		this.resolve(this.chosen)
	}
}

/** Confirms a switch that leaves the tracking so far where it is. */
export function confirmLocationSwitch(
	app: App,
	from: NoteLocation,
	to: NoteLocation
): Promise<boolean> {
	return confirm(app, {
		title: to === 'tracker' ? USE_TRACKER_INSTEAD : USE_DAILY_INSTEAD,
		message: [switchWarning(from)],
		confirmText: 'Switch',
	})
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null
}

/**
 * Opens Settings on the core plugins list, at Daily notes. `app.setting`
 * is private (verified on 1.15.1: `openTabById('plugins')` returns the
 * Core plugins tab, which has `revealPlugin(id)`); without it, opens
 * nothing.
 */
export function openCorePluginsSettings(app: App): void {
	const { setting } = app as App & { setting?: unknown }
	if (!isRecord(setting)) return
	const { open, openTabById } = setting
	if (typeof open !== 'function' || typeof openTabById !== 'function') return
	open.call(setting)
	const tab: unknown = openTabById.call(setting, 'plugins')
	if (isRecord(tab) && typeof tab.revealPlugin === 'function')
		tab.revealPlugin.call(tab, 'daily-notes')
}
