import {
	DEFAULT_WEEK_START,
	isWeekStart,
	WEEK_START_NAMES,
	WEEK_STARTS,
	type WeekStart,
} from 'core/notes/periods'
import { App, ButtonComponent, PluginSettingTab, Setting } from 'obsidian'
import type { NoteViews } from 'core/notes/noteViews'
import type { DailyViewTab } from 'core/tracking/dailyViewTabs'
import { DEFAULT_BAR_CHOICE, type BarChoice } from 'core/tracking/tracker'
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
import { type GoalBarChoice, type MetricSettings } from 'core/goals/goalStyle'
import { type GoalSuggestionDismissal } from 'core/goals/goalCards'
import {
	DEFAULT_ESTIMATE_WARNINGS,
	ESTIMATE_WARNINGS_NAME,
	type TaskOwnWarnings,
} from 'core/plan/estimateWarnings'
import type { IgnoredSuggestion, IgnoredWarning } from 'core/plan/ignored'
import type { MissUnit } from 'core/plan/hourglass'
import type { ExtendedEnd } from 'core/plan/extendedEnd'
import type { PlannedBound } from 'core/plan/plannedBounds'
import {
	DEFAULT_TYPE_SOUNDS,
	GOAL_SOUND_TYPE_NAMES,
	GOAL_SOUND_TYPES,
	isWarningSound,
	soundChoiceName,
	type CustomSound,
	type GoalOwnSound,
	type GoalSoundType,
	type TaskOwnSound,
	type TypeSounds,
} from 'core/goals/goalSounds'
import { pickTypeSound } from 'app/goals/SoundPickerModal'
import {
	editEstimateWarnings,
	editTypeWarnings,
} from 'app/goals/TypeWarningsModal'
import { supportsSystemNotices } from 'app/kit/systemNotice'
import {
	DEFAULT_TYPE_WARNINGS,
	WARNING_KIND_NAMES,
	type GoalOwnWarnings,
	type TypeWarnings,
} from 'core/goals/goalWarnings'
import {
	describeThresholds,
	type WarningThreshold,
} from 'core/goals/warningThresholds'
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
	/** Goal streaks skip the days, or periods, without the goal (see goalStreak). */
	skipMissingDaysInStreaks: boolean
	/** Tracker bars hidden or shown against their default. */
	goalBarChoices: GoalBarChoice[]
	/** Goals left out of "All goals reached" (see countedInAllGoals). */
	allGoalsLeftOut: GoalKey[]
	/** Goal suggestions dismissed for a day (see pruneDismissals). */
	dismissedGoalSuggestions: GoalSuggestionDismissal[]
	/** Plan tab suggestions ignored, today's or always (see ignoreSuggestion). */
	ignoredPlanSuggestions: IgnoredSuggestion[]
	/** Plan tab warnings ignored, today's or always (see ignoreWarning). */
	ignoredPlanWarnings: IgnoredWarning[]
	/** Starts and ends of day set in the Plan tab, for days not done (see withPlannedBound). */
	plannedDayBounds: PlannedBound[]
	/** The end of the last day the Plan tab found past the default one (see endToExtend). */
	extendedDayEnd: ExtendedEnd | null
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
	/** When a running task's estimate warns before it is used up. */
	estimateWarnings: WarningThreshold[]
	/** Tasks with estimate warnings of their own, set in the Plan tab. */
	taskEstimateWarnings: TaskOwnWarnings[]
	/** Tasks with an estimate warning sound of their own. */
	taskEstimateSounds: TaskOwnSound[]
	/** A notice once the estimates no longer fit in the time left. */
	warnDayShort: boolean
	/** Goal and plan notices also as system notifications while Obsidian is in the background. */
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
	/** The tracker bar's button pressed last (UI state). */
	trackerBarChoice: BarChoice
	/** What the Plan tab tells the misses of estimates in (UI state). */
	planMissUnit: MissUnit
	/** The Plan tab compresses the time gone, left and free (UI state). */
	planCompressed: boolean
	/**
	 * Timeline zoom and scroll per note (UI state); a note without a zoom
	 * opens fitted to its day.
	 */
	timelineViews: NoteViews
	/**
	 * Plan tab zoom and scroll per note (UI state), the scroll as an offset
	 * in the hourglass at a fixed size (see savedOffset).
	 */
	planViews: NoteViews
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
	ignoredPlanSuggestions: [],
	ignoredPlanWarnings: [],
	plannedDayBounds: [],
	extendedDayEnd: null,
	metricSettings: {},
	skipMissingDaysInStreaks: true,
	goalBarChoices: [],
	allGoalsLeftOut: [],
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
	estimateWarnings: DEFAULT_ESTIMATE_WARNINGS,
	taskEstimateWarnings: [],
	taskEstimateSounds: [],
	warnDayShort: true,
	systemNotifications: true,
	customSounds: [],
	soundVolume: 1,
	celebrateAllGoals: true,
	deleteGoalTasksOnEndDay: false,
	lastDailyViewTab: 'tracker',
	trackerBarChoice: DEFAULT_BAR_CHOICE,
	planMissUnit: 'minutes',
	planCompressed: false,
	timelineViews: {},
	planViews: {},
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
		this.displayPlanSection(containerEl)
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
			.setName('Skip days without goal in streaks')
			.setDesc(
				'A day a goal is not set does not end its streak, nor does a week, month or year without a longer goal. When off, it does.'
			)
			.addToggle((toggle) =>
				toggle
					.setValue(settings.skipMissingDaysInStreaks)
					.onChange(async (value) => {
						settings.skipMissingDaysInStreaks = value
						await this.plugin.saveSettings()
					})
			)

		new Setting(containerEl)
			.setName('Play sounds')
			.setDesc(
				'A sound when a goal is reached, when an "at most" goal goes over its limit, when a time goal comes close to either, when all goals are reached, and for the warnings of your plan. When off, nothing plays and your choices are kept.'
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
					"While Obsidian is in the background, goal and plan warnings and goals reached or over their limit also show as your system's notifications, so you see them from another app."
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
				.addButton((button) => this.typeSoundButton(button, type))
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

	/** Names the type's sound and opens its picker. */
	private typeSoundButton(button: ButtonComponent, type: GoalSoundType) {
		const { settings } = this.plugin
		button.setButtonText(this.typeSoundName(type)).onClick(async () => {
			const choice = await pickTypeSound(this.plugin, type)
			if (choice !== null) {
				settings.typeSounds = { ...settings.typeSounds, [type]: choice }
				await this.plugin.saveSettings()
			}
			// Removing a custom sound in the picker may have reset it.
			button.setButtonText(this.typeSoundName(type))
		})
	}

	private displayPlanSection(containerEl: HTMLElement) {
		const { settings } = this.plugin
		new Setting(containerEl).setName('Plan').setHeading()

		new Setting(containerEl)
			.setName('Warn when the day gets too short')
			.setDesc(
				'A notice that stays, and a sound, once the time left in the day is less than what is left of your estimates.'
			)
			.addToggle((toggle) =>
				toggle.setValue(settings.warnDayShort).onChange(async (value) => {
					settings.warnDayShort = value
					await this.plugin.saveSettings()
					this.display()
				})
			)
		if (settings.warnDayShort && settings.playSounds) {
			new Setting(containerEl)
				.setName(GOAL_SOUND_TYPE_NAMES['day-short'])
				.setClass('task-time-tracker-setting-indented')
				.addButton((button) => this.typeSoundButton(button, 'day-short'))
		}

		new Setting(containerEl)
			.setName(ESTIMATE_WARNINGS_NAME)
			.setDesc(
				'While the clock of a task with an estimate runs, a notice and a sound before the estimate is used up. A task can have its own in its menu on the hourglass.'
			)
			.addButton((button) =>
				button
					.setButtonText(describeThresholds(settings.estimateWarnings))
					.onClick(async () => {
						if (await editEstimateWarnings(this.plugin))
							button.setButtonText(
								describeThresholds(settings.estimateWarnings)
							)
					})
			)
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
