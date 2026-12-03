import { Setting, setIcon, type App } from 'obsidian'
import { moveTrackingNotes, planTrackingNoteMoves } from './moveTrackingNotes'
import { readCoreDailyNotes } from 'core/notes/coreDailyNotes'
import type { DailyNotesConfig } from 'core/notes/dailyNotes'
import {
	CORE_OFF_LINE,
	DAILY_NOTES_LINE,
	isNoteLocation,
	OPEN_CORE_PLUGINS,
	oldLocationLine,
	trackingNotePreview,
	trackingNotesError,
} from 'core/notes/noteLocation'
import type TaskTimeTracker from 'main'
import { confirmLocationSwitch } from 'app/vault/noteLocationPrompts'
import { openCorePluginsSettings, openSettingsTab } from 'app/kit/settingsTabs'
import { PathSuggest } from 'app/kit/pathSuggest'

const MOMENT_FORMAT_DOCS = 'https://momentjs.com/docs/#/displaying/format/'

/** The fields of the tracking notes that change where the notes are. */
type PathField = 'folder' | 'format'

/**
 * The settings' Notes section: where tracking goes and, for the plugin's
 * own tracking notes, their folder, date format and template. Holds what
 * must survive the tab's re-renders while it stays open: the locations
 * notes may be left in after folder or format changes, and a value refused.
 */
export class NotesSettings {
	private oldLocations: DailyNotesConfig[] = []
	private refused: { field: PathField; value: string; error: string } | null =
		null

	constructor(
		private plugin: TaskTimeTracker,
		private rerender: () => void
	) {}

	/** Forgets the old locations and refused values once the tab closes. */
	reset() {
		this.oldLocations = []
		this.refused = null
	}

	display(containerEl: HTMLElement) {
		new Setting(containerEl).setName('Notes').setHeading()
		this.displayLocation(containerEl)
		const location = this.plugin.settings.noteLocation
		if (location === 'daily') this.displayDailyNotes(containerEl)
		if (location === 'tracker') this.displayTrackingNotes(containerEl)
	}

	private get app(): App {
		return this.plugin.app
	}

	private displayLocation(containerEl: HTMLElement) {
		const current = this.plugin.settings.noteLocation
		new Setting(containerEl)
			.setName('Where tracking goes')
			.setDesc(
				'Your daily notes, or notes of their own that only hold your tracking.'
			)
			.addDropdown((dropdown) => {
				if (!current) dropdown.addOption('', 'Choose where tracking goes')
				dropdown
					.addOption('daily', 'Daily notes')
					.addOption('tracker', 'Separate notes')
					.setValue(current ?? '')
					.onChange(async (value) => {
						if (!isNoteLocation(value)) return
						if (
							current &&
							!(await confirmLocationSwitch(this.app, current, value))
						) {
							this.rerender()
							return
						}
						await this.plugin.setNoteLocation(value)
						this.rerender()
					})
			})
	}

	private displayDailyNotes(containerEl: HTMLElement) {
		if (readCoreDailyNotes(this.app).enabled)
			new Setting(containerEl)
				.setDesc(DAILY_NOTES_LINE)
				.addButton((button) =>
					button
						.setButtonText('Open settings')
						.onClick(() => openSettingsTab(this.app, 'daily-notes'))
				)
		else
			warningSetting(containerEl, CORE_OFF_LINE).addButton((button) =>
				button
					.setButtonText(OPEN_CORE_PLUGINS)
					.setCta()
					.onClick(() => openCorePluginsSettings(this.app))
			)
	}

	private displayTrackingNotes(containerEl: HTMLElement) {
		const { settings } = this.plugin
		this.pathSetting(containerEl, 'folder', 'Folder', (setting) => {
			setting.setDesc('Where the tracking notes are created.')
		})
		this.displayOldLocations(containerEl)
		let previewEl: HTMLElement | null = null
		const preview = (format: string) =>
			trackingNotePreview({ ...settings.trackingNotes, format }, new Date())
		this.pathSetting(containerEl, 'format', 'Date format', (setting) => {
			const desc = new DocumentFragment()
			desc.appendText('Names each note after its day. ')
			desc.createEl('a', { text: 'Format reference', href: MOMENT_FORMAT_DOCS })
			desc.createEl('br')
			previewEl = desc.createSpan({
				cls: 'u-pop',
				text: preview(settings.trackingNotes.format),
			})
			setting.setDesc(desc)
			return (typed) => previewEl?.setText(preview(typed))
		})

		new Setting(containerEl)
			.setName('Template')
			.setDesc('The note each new tracking note starts from.')
			.addSearch((search) => {
				search
					.setPlaceholder('No template')
					.setValue(settings.trackingNotes.template)
					.onChange(async (value) => {
						settings.trackingNotes = {
							...settings.trackingNotes,
							template: value.trim(),
						}
						await this.plugin.saveSettings()
					})
				new PathSuggest(this.app, search.inputEl, 'note', () =>
					search.onChanged()
				)
			})
	}

	/**
	 * A folder or format field, saved when it loses the focus: saving per
	 * keystroke would point the notes at every half-typed path. A refused
	 * value stays in the field with its error under it.
	 */
	private pathSetting(
		containerEl: HTMLElement,
		field: PathField,
		name: string,
		/** Describes the setting; may return what to update as the user types. */
		describe: (setting: Setting) => ((typed: string) => void) | void
	) {
		const { settings } = this.plugin
		const refused = this.refused?.field === field ? this.refused : null
		const setting = new Setting(containerEl).setName(name)
		const onInput = describe(setting)
		if (refused)
			setting.descEl.createDiv({ cls: 'mod-warning', text: refused.error })
		setting.addText((text) => {
			text.setValue(refused?.value ?? settings.trackingNotes[field])
			if (onInput) text.onChange((typed) => onInput(typed.trim()))
			text.inputEl.addEventListener(
				'change',
				() => void this.apply(field, text.getValue().trim())
			)
			if (field === 'folder')
				new PathSuggest(
					this.app,
					text.inputEl,
					'folder',
					(path) => void this.apply(field, path)
				)
		})
	}

	private async apply(field: PathField, value: string) {
		const { settings } = this.plugin
		const previous = settings.trackingNotes
		if (previous[field] === value && this.refused?.field !== field) return
		const next = { ...previous, [field]: value }
		const error = trackingNotesError(
			next,
			readCoreDailyNotes(this.app),
			new Date()
		)
		if (error) {
			this.refused = { field, value, error }
			this.rerender()
			return
		}
		this.refused = null
		settings.trackingNotes = next
		this.oldLocations.push(previous)
		await this.plugin.saveSettings()
		this.rerender()
	}

	private displayOldLocations(containerEl: HTMLElement) {
		const plan = planTrackingNoteMoves(this.plugin, this.oldLocations)
		const count = plan.moves.length + plan.conflicts.length
		if (count === 0) return
		warningSetting(containerEl, oldLocationLine(count)).addButton((button) =>
			button
				.setButtonText('Move them')
				.setCta()
				.onClick(async () => {
					const left = await moveTrackingNotes(this.plugin, this.oldLocations)
					if (left === null) return
					if (left === 0) this.oldLocations = []
					this.rerender()
				})
		)
	}
}

/** A settings row that warns: something needs doing before tracking works as set. */
function warningSetting(containerEl: HTMLElement, text: string): Setting {
	const setting = new Setting(containerEl)
	setting.settingEl.addClass('task-time-tracker-setting-warning')
	setting.settingEl.setAttribute('role', 'alert')
	setIcon(
		setting.descEl.createSpan({ cls: 'setting-warning-icon' }),
		'alert-triangle'
	)
	setting.descEl.appendText(text)
	return setting
}
