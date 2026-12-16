import {
	DEFAULT_WEEK_START,
	isWeekStart,
	WEEK_START_NAMES,
	WEEK_STARTS,
	type WeekStart,
} from 'core/notes/periods'
import { App, PluginSettingTab, Setting } from 'obsidian'
import type { NoteViews } from 'core/tracking/timeline'
import type { DailyViewTab } from 'core/tracking/dailyViewTabs'
import { ISSUE_KINDS, ISSUE_TITLES, type IssueKind } from 'core/index/issues'
import type TaskTimeTracker from 'main'
import { openTaskManager } from 'app/manage/TaskManagerModal'
import type { TagMapping } from 'core/model/types/tags'
import { NotesSettings } from 'app/notes/notesSettings'
import type { DailyNotesConfig } from 'core/notes/dailyNotes'
import { NO_HINT_DISMISSAL, type HintDismissal } from 'core/notes/noteTemplate'
import {
	DEFAULT_TRACKING_NOTES,
	type NoteLocation,
} from 'core/notes/noteLocation'
import {
	DEFAULT_STAMP_TEXTS,
	DONE_BADGE_CHOICE_NAMES,
	DONE_BADGE_CHOICES,
	isDoneBadgeChoice,
	parseStampTexts,
	usesStamps,
	type DoneBadgeChoice,
	type GoalBadge,
	type GoalBarChoice,
	type MetricSettings,
} from 'core/goals/goalStyle'
import { type GoalSuggestionDismissal } from 'core/goals/goalCards'
import {
	DEFAULT_TYPE_SOUNDS,
	GOAL_SOUND_TYPE_NAMES,
	GOAL_SOUND_TYPES,
	isWarningSound,
	soundChoiceName,
	type CustomSound,
	type GoalOwnSound,
	type GoalSoundType,
	type TypeSounds,
} from 'core/goals/goalSounds'
import { pickTypeSound } from 'app/goals/SoundPickerModal'
import { editTypeWarnings } from 'app/goals/TypeWarningsModal'
import { supportsSystemNotices } from 'app/kit/systemNotice'
import {
	DEFAULT_TYPE_WARNINGS,
	describeThresholds,
	WARNING_KIND_NAMES,
	type GoalOwnWarnings,
	type TypeWarnings,
} from 'core/goals/goalWarnings'
import type { GoalKey } from 'core/goals/goalEdits'
import {
	DEFAULT_GOAL_GROUPINGS,
	type GoalGroupings,
} from 'core/goals/goalCards'

export interface TaskTimeTrackerSettings {
	/** Where tracking goes; null until chosen (see resolveNoteSource). */
	noteLocation: NoteLocation | null
	/** Folder, format and template of the plugin's own tracking notes. */
	trackingNotes: DailyNotesConfig
	/** Where tracking notes were left by folder or format changes, oldest first. */
	oldTrackingNotes: DailyNotesConfig[]
	/**
	 * Custom chart color per task name, edited in the task management panel.
	 * A CSS color: a theme variable for the presets, or a hex string.
	 */
	taskColors: Record<string, string>
	/**
	 * Task names hidden from the pickers' vault suggestions, edited in the
	 * task management panel. Typing a hidden name resurfaces the task.
	 */
	hiddenTasks: string[]
	/** Warning kinds switched off entirely. */
	ignoredIssueKinds: IssueKind[]
	/** Individual warnings dismissed (keys from issueKey). */
	dismissedIssues: string[]
	tagMappings: TagMapping[]
	/** Color, icon and aggregation rule per metric name (see goalStyle). */
	metricSettings: MetricSettings
	/** The badge a goal card gets once done, unless it has its own. */
	doneBadge: DoneBadgeChoice
	/** Goals with a badge of their own, set from their card's menu. */
	goalBadges: GoalBadge[]
	/** The rubber stamp badge's texts, one picked per card and day. */
	stampTexts: string[]
	/** Goals whose streak skips the days without them (see goalStreak). */
	streakSkipsMissingDays: GoalKey[]
	/** Tracker bars hidden or shown against their default. */
	goalBarChoices: GoalBarChoice[]
	/** Goals left out of "All goals reached" (see countedInAllGoals). */
	allGoalsLeftOut: GoalKey[]
	/** Goal suggestions dismissed for a day (see pruneDismissals). */
	dismissedGoalSuggestions: GoalSuggestionDismissal[]
	/** The master switch of the goal sounds, keeping the choices below. */
	playSounds: boolean
	/** The sound of each type, when no goal has its own. */
	typeSounds: TypeSounds
	/** Goals with a sound of their own, set from their card's menu. */
	goalSounds: GoalOwnSound[]
	/** When time goals warn before their limit or target. */
	typeWarnings: TypeWarnings
	/** Goals with warnings of their own, set from their card's menu. */
	goalWarnings: GoalOwnWarnings[]
	/** Goals with a warning sound of their own, set with their warnings. */
	goalWarningSounds: GoalOwnSound[]
	/** Goal notices also as system notifications while Obsidian is in the background. */
	systemNotifications: boolean
	/** Audio files of the vault added to the sounds offered. */
	customSounds: CustomSound[]
	/** From 0 to 1; 1 is the loudness the sounds are made for. */
	soundVolume: number
	/** Confetti, fanfare, notice and header once a day's goals are all reached. */
	celebrateAllGoals: boolean
	/**
	 * End day asks for the goals its ticked tasks have not reached, and for
	 * the notes of those in noteAskingTasks.
	 */
	askOnEndDay: boolean
	/** Tasks whose note is asked for whenever the plugin ticks them. */
	noteAskingTasks: string[]
	/** End day's "Has goals" boxes start ticked, deleting those tasks. */
	deleteGoalTasksOnEndDay: boolean
	/** The day weeks start on, for weekly goals and the stats' weeks. */
	firstDayOfWeek: WeekStart
	/** How the Goals tab groups the tasks' goals, chosen in the tab per device. */
	goalGrouping: GoalGroupings
	/** UI state, not shown in the settings tab. */
	lastDailyViewTab: DailyViewTab
	/**
	 * Timeline zoom and scroll per note (UI state); a note without a zoom
	 * opens fitted to its day.
	 */
	timelineViews: NoteViews
	/**
	 * Until when the day is planned, the last time chosen on the timeline, in
	 * minutes from the day's midnight; null follows the usual end of day.
	 */
	planUntil: number | null
	/** Tips shown while vault-wide runs go, the latest last (see nextTip). */
	seenTips: string[]
	/** The daily view's hint at setting a note template, dismissed (see isHintHidden). */
	templateHint: HintDismissal
}

export const DEFAULT_SETTINGS: TaskTimeTrackerSettings = {
	noteLocation: null,
	trackingNotes: DEFAULT_TRACKING_NOTES,
	oldTrackingNotes: [],
	taskColors: {},
	hiddenTasks: [],
	ignoredIssueKinds: [],
	dismissedIssues: [],
	dismissedGoalSuggestions: [],
	metricSettings: {},
	streakSkipsMissingDays: [],
	goalBarChoices: [],
	allGoalsLeftOut: [],
	doneBadge: 'tick',
	goalBadges: [],
	goalGrouping: DEFAULT_GOAL_GROUPINGS,
	firstDayOfWeek: DEFAULT_WEEK_START,
	askOnEndDay: true,
	noteAskingTasks: [],
	playSounds: true,
	typeSounds: DEFAULT_TYPE_SOUNDS,
	goalSounds: [],
	typeWarnings: DEFAULT_TYPE_WARNINGS,
	goalWarnings: [],
	goalWarningSounds: [],
	systemNotifications: true,
	customSounds: [],
	soundVolume: 1,
	celebrateAllGoals: true,
	deleteGoalTasksOnEndDay: false,
	stampTexts: DEFAULT_STAMP_TEXTS,
	lastDailyViewTab: 'tracker',
	timelineViews: {},
	planUntil: null,
	seenTips: [],
	templateHint: NO_HINT_DISMISSAL,
	tagMappings: [],
}

export class TaskTimeTrackerSettingTab extends PluginSettingTab {
	plugin: TaskTimeTracker

	private notes: NotesSettings

	constructor(app: App, plugin: TaskTimeTracker) {
		super(app, plugin)
		this.plugin = plugin
		this.notes = new NotesSettings(plugin, () => this.display())
	}

	/*
	 * The views read the settings when they mount, so they pick up the changes
	 * once the tab closes: remounting on every change would make them flicker
	 * and show half-typed values. display() also runs on each re-render of
	 * the open tab, hence the snapshot is only taken when none is held.
	 */
	private settingsOnOpen: string | null = null

	override display(): void {
		this.settingsOnOpen ??= JSON.stringify(this.plugin.settings)
		const { containerEl } = this
		containerEl.empty()

		this.displayManagers(containerEl)
		this.notes.display(containerEl)
		this.displayGoalsSection(containerEl)
		this.displayWarningsSection(containerEl)
	}

	override hide(): void {
		super.hide()
		this.notes.reset()
		const changed = this.settingsOnOpen !== JSON.stringify(this.plugin.settings)
		this.settingsOnOpen = null
		if (changed) void this.plugin.refreshViews()
	}

	private displayManagers(containerEl: HTMLElement) {
		new Setting(containerEl)
			.setName('Manage tracking data')
			.setDesc(
				'Rename, merge, color or delete your tasks, tags and goals across all your notes.'
			)
			.addButton((button) =>
				button
					.setButtonText('Manage data')
					.setCta()
					.onClick(() => openTaskManager(this.plugin))
			)
	}

	private displayGoalsSection(containerEl: HTMLElement) {
		const { settings } = this.plugin
		new Setting(containerEl).setName('Goals').setHeading()

		new Setting(containerEl)
			.setName('First day of the week')
			.setDesc(
				'Where weekly goals start counting, and the weeks of the statistics. Changing it regroups the weeks already past.'
			)
			.addDropdown((dropdown) => {
				for (const start of WEEK_STARTS) {
					dropdown.addOption(start, WEEK_START_NAMES[start])
				}
				dropdown.setValue(settings.firstDayOfWeek).onChange(async (value) => {
					if (!isWeekStart(value)) return
					settings.firstDayOfWeek = value
					await this.plugin.saveSettings()
				})
			})

		new Setting(containerEl)
			.setName('Done badge')
			.setDesc(
				"What a goal card shows on its corner once the goal is reached. The streak flame counts the days in a row it was, a random badge changes per goal and day. A goal can have its own in its card's menu."
			)
			.addDropdown((dropdown) => {
				for (const badge of DONE_BADGE_CHOICES) {
					dropdown.addOption(badge, DONE_BADGE_CHOICE_NAMES[badge])
				}
				dropdown.setValue(settings.doneBadge).onChange(async (value) => {
					if (!isDoneBadgeChoice(value)) return
					settings.doneBadge = value
					await this.plugin.saveSettings()
					this.display()
				})
			})

		new Setting(containerEl)
			.setName('Play sounds')
			.setDesc(
				'A sound when a goal is reached, when an "at most" goal goes over its limit, when a time goal comes close to either, and when all goals are reached. When off, nothing plays and your choices are kept.'
			)
			.addToggle((toggle) =>
				toggle.setValue(settings.playSounds).onChange(async (value) => {
					settings.playSounds = value
					await this.plugin.saveSettings()
					this.display()
				})
			)
		if (settings.playSounds) this.displaySoundChoices(containerEl)

		this.displayWarningChoices(containerEl)

		if (supportsSystemNotices()) {
			new Setting(containerEl)
				.setName('Show system notifications')
				.setDesc(
					"While Obsidian is in the background, goal warnings and goals reached or over their limit also show as your system's notifications, so you see them from another app."
				)
				.addToggle((toggle) =>
					toggle
						.setValue(settings.systemNotifications)
						.onChange(async (value) => {
							settings.systemNotifications = value
							await this.plugin.saveSettings()
						})
				)
		}

		new Setting(containerEl)
			.setName('Celebrate when all goals are reached')
			.setDesc(
				'Confetti, a fanfare and a notice when you reach the last goal of the day, and a banner above the goal cards. When off, the last goal is like any other.'
			)
			.addToggle((toggle) =>
				toggle.setValue(settings.celebrateAllGoals).onChange(async (value) => {
					settings.celebrateAllGoals = value
					await this.plugin.saveSettings()
					this.display()
				})
			)

		new Setting(containerEl)
			.setName('Ask for goal results and notes when ending a day')
			.setDesc(
				'End day asks for the result of each goal its ticked tasks have not reached, and for the note of the tasks set to always ask for one. Time goals are never asked: their result comes from the clocks.'
			)
			.addToggle((toggle) =>
				toggle.setValue(settings.askOnEndDay).onChange(async (value) => {
					settings.askOnEndDay = value
					await this.plugin.saveSettings()
				})
			)

		new Setting(containerEl)
			.setName('Always delete unclocked tasks with goals')
			.setDesc(
				"End day's confirmation ticks them for deletion; untick one to keep it."
			)
			.addToggle((toggle) =>
				toggle
					.setValue(settings.deleteGoalTasksOnEndDay)
					.onChange(async (value) => {
						settings.deleteGoalTasksOnEndDay = value
						await this.plugin.saveSettings()
					})
			)

		if (
			usesStamps([
				settings.doneBadge,
				...settings.goalBadges.map((entry) => entry.badge),
			])
		) {
			new Setting(containerEl)
				.setName('Stamp texts')
				.setDesc('One per line; each card gets one of them for the day.')
				.addTextArea((text) =>
					text
						.setValue(settings.stampTexts.join('\n'))
						.onChange(async (value) => {
							settings.stampTexts = parseStampTexts(value)
							await this.plugin.saveSettings()
						})
				)
		}
	}

	private displaySoundChoices(containerEl: HTMLElement) {
		const { settings } = this.plugin
		// The warnings' sounds are set with the warnings.
		const types = GOAL_SOUND_TYPES.filter(
			(type) =>
				!isWarningSound(type) &&
				(type !== 'celebration' || settings.celebrateAllGoals)
		)
		for (const type of types) {
			new Setting(containerEl)
				.setName(GOAL_SOUND_TYPE_NAMES[type])
				.setClass('task-time-tracker-setting-indented')
				.addButton((button) =>
					button.setButtonText(this.typeSoundName(type)).onClick(async () => {
						const choice = await pickTypeSound(this.plugin, type)
						if (choice !== null) {
							settings.typeSounds = { ...settings.typeSounds, [type]: choice }
							await this.plugin.saveSettings()
						}
						// Removing a custom sound in the picker may have reset it.
						button.setButtonText(this.typeSoundName(type))
					})
				)
		}

		new Setting(containerEl)
			.setName('Volume')
			.setDesc('Plays the goal reached sound when changed.')
			.setClass('task-time-tracker-setting-indented')
			.addSlider((slider) =>
				slider
					.setLimits(0, 100, 5)
					.setInstant(false)
					.setDynamicTooltip()
					.setValue(Math.round(settings.soundVolume * 100))
					.onChange(async (value) => {
						settings.soundVolume = value / 100
						await this.plugin.saveSettings()
						const sound = settings.typeSounds.reached
						if (sound !== 'none')
							this.plugin.sounds.listen(sound, { ended: () => {} })
					})
			)
	}

	private displayWarningChoices(containerEl: HTMLElement) {
		const { settings } = this.plugin
		const kinds = [
			{
				kind: 'atMost',
				desc: `While the clock of an "at most" time goal runs, a notice and the limit near sound before it goes over. A goal can have its own in its card's menu.`,
			},
			{
				kind: 'atLeast',
				desc: `While the clock of an "at least" time goal runs, a notice and the almost there sound before it is reached. A goal can have its own in its card's menu.`,
			},
		] as const
		for (const { kind, desc } of kinds) {
			new Setting(containerEl)
				.setName(WARNING_KIND_NAMES[kind])
				.setDesc(desc)
				.addButton((button) =>
					button
						.setButtonText(describeThresholds(settings.typeWarnings[kind]))
						.onClick(async () => {
							if (await editTypeWarnings(this.plugin, kind))
								button.setButtonText(
									describeThresholds(settings.typeWarnings[kind])
								)
						})
				)
		}
	}

	private typeSoundName(type: GoalSoundType): string {
		const { typeSounds, customSounds } = this.plugin.settings
		return soundChoiceName(typeSounds[type], customSounds)
	}

	private displayWarningsSection(containerEl: HTMLElement) {
		const { settings } = this.plugin
		new Setting(containerEl)
			.setName('Warnings')
			.setDesc(
				'Which problems the managers and the daily view flag. Individual warnings can be dismissed from their menu; forget them here to see them again.'
			)
			.setHeading()

		for (const kind of ISSUE_KINDS) {
			new Setting(containerEl).setName(ISSUE_TITLES[kind]).addToggle((toggle) =>
				toggle
					.setValue(!settings.ignoredIssueKinds.includes(kind))
					.onChange(async (shown) => {
						settings.ignoredIssueKinds = shown
							? settings.ignoredIssueKinds.filter((k) => k !== kind)
							: [...settings.ignoredIssueKinds, kind]
						await this.plugin.saveSettings()
						this.plugin.issues.recheck()
					})
			)
		}

		new Setting(containerEl)
			.setName('Dismissed warnings')
			.setDesc(`${settings.dismissedIssues.length} dismissed so far.`)
			.addButton((button) =>
				button
					.setButtonText('Forget them')
					.setDisabled(settings.dismissedIssues.length === 0)
					.onClick(async () => {
						settings.dismissedIssues = []
						await this.plugin.saveSettings()
						this.plugin.issues.recheck()
						this.display()
					})
			)
	}
}
