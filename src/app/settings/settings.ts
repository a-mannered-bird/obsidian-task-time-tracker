import { App, PluginSettingTab, Setting } from 'obsidian'
import type { NoteViews } from 'core/tracking/timeline'
import type { DailyViewTab } from 'core/tracking/dailyViewTabs'
import { ISSUE_KINDS, ISSUE_TITLES, type IssueKind } from 'core/index/issues'
import type TaskTimeTracker from 'main'
import {
	openMetricManager,
	openTagManager,
	openTaskManager,
} from 'app/manage/TaskManagerModal'
import type { TagMapping } from 'core/model/types/tags'
import { NotesSettings } from 'app/notes/notesSettings'
import type { DailyNotesConfig } from 'core/notes/dailyNotes'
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
	type MetricSettings,
} from 'core/goals/goalStyle'
import { type GoalSuggestionDismissal } from 'core/goals/goalCards'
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
	/** The explanation before joining overlapping clocks was dismissed for good. */
	skipOverlapJoinNotice: boolean
	/** Warning kinds switched off entirely. */
	ignoredIssueKinds: IssueKind[]
	/** Individual warnings dismissed (keys from issueKey). */
	dismissedIssues: string[]
	tagMappings: TagMapping[]
	/** Color, emoji and aggregation rule per metric name (see goalStyle). */
	metricSettings: MetricSettings
	/** The badge a goal card gets once done, unless it has its own. */
	doneBadge: DoneBadgeChoice
	/** Goals with a badge of their own, set from their card's menu. */
	goalBadges: GoalBadge[]
	/** The rubber stamp badge's texts, one picked per card and day. */
	stampTexts: string[]
	/** Goals whose streak skips the days without them (see goalStreak). */
	streakSkipsMissingDays: GoalKey[]
	/** Goals whose bar is hidden under their tracker row. */
	hiddenGoalBars: GoalKey[]
	/** Goal suggestions dismissed for a day (see pruneDismissals). */
	dismissedGoalSuggestions: GoalSuggestionDismissal[]
	/** A sound when a goal is reached, another when an "at most" one goes over. */
	playSounds: boolean
	/** End day asks for the goals its ticked tasks have not reached. */
	askGoalResultsOnEndDay: boolean
	/** End day's "Has goals" boxes start ticked, deleting those tasks. */
	deleteGoalTasksOnEndDay: boolean
	/** How the Goals tab groups the tasks' goals, chosen in the tab per device. */
	goalGrouping: GoalGroupings
	/** UI state, not shown in the settings tab. */
	lastDailyViewTab: DailyViewTab
	/**
	 * Timeline zoom and scroll per note (UI state); a note without a zoom
	 * opens fitted to its day.
	 */
	timelineViews: NoteViews
	/** Tips shown while vault-wide runs go, the latest last (see nextTip). */
	seenTips: string[]
}

export const DEFAULT_SETTINGS: TaskTimeTrackerSettings = {
	noteLocation: null,
	trackingNotes: DEFAULT_TRACKING_NOTES,
	oldTrackingNotes: [],
	taskColors: {},
	hiddenTasks: [],
	skipOverlapJoinNotice: false,
	ignoredIssueKinds: [],
	dismissedIssues: [],
	dismissedGoalSuggestions: [],
	metricSettings: {},
	streakSkipsMissingDays: [],
	hiddenGoalBars: [],
	doneBadge: 'tick',
	goalBadges: [],
	goalGrouping: DEFAULT_GOAL_GROUPINGS,
	askGoalResultsOnEndDay: true,
	playSounds: true,
	deleteGoalTasksOnEndDay: false,
	stampTexts: DEFAULT_STAMP_TEXTS,
	lastDailyViewTab: 'tracker',
	timelineViews: {},
	seenTips: [],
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

		this.notes.display(containerEl)
		this.displayGoalsSection(containerEl)
		this.displayTaskManagementSection(containerEl)
		this.displayWarningsSection(containerEl)
	}

	override hide(): void {
		super.hide()
		this.notes.reset()
		const changed = this.settingsOnOpen !== JSON.stringify(this.plugin.settings)
		this.settingsOnOpen = null
		if (changed) void this.plugin.refreshViews()
	}

	private displayGoalsSection(containerEl: HTMLElement) {
		const { settings } = this.plugin
		new Setting(containerEl).setName('Goals').setHeading()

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
				'A chime when a goal is reached, a warning when an "at most" goal goes over its limit, while the daily view is open.'
			)
			.addToggle((toggle) =>
				toggle.setValue(settings.playSounds).onChange(async (value) => {
					settings.playSounds = value
					await this.plugin.saveSettings()
				})
			)

		new Setting(containerEl)
			.setName('Ask for goal results when ending a day')
			.setDesc(
				'End day asks for the result of each goal its ticked tasks have not reached. Time goals are never asked: their result comes from the clocks.'
			)
			.addToggle((toggle) =>
				toggle
					.setValue(settings.askGoalResultsOnEndDay)
					.onChange(async (value) => {
						settings.askGoalResultsOnEndDay = value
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

		new Setting(containerEl)
			.setName('Manage goals')
			.setDesc(
				'Color and emoji of each goal in the goal cards and the tracker bars, and how its results become one number in totals, statistics and merges. Rename, merge, delete goals and change their unit there too; also available as a command.'
			)
			.addButton((button) =>
				button
					.setButtonText('Open')
					.onClick(() => openMetricManager(this.plugin))
			)
	}

	private displayTaskManagementSection(containerEl: HTMLElement) {
		new Setting(containerEl).setName('Task management').setHeading()

		new Setting(containerEl)
			.setName('Preview before joining overlapping clocks')
			.setDesc(
				'Show the task lines before and after the "overlapping clocks" fix before running it. Turned off by the "do not show this preview again" toggle of that preview.'
			)
			.addToggle((toggle) =>
				toggle
					.setValue(!this.plugin.settings.skipOverlapJoinNotice)
					.onChange(async (value) => {
						this.plugin.settings.skipOverlapJoinNotice = !value
						await this.plugin.saveSettings()
					})
			)

		new Setting(containerEl)
			.setName('Manage tasks')
			.setDesc(
				'Browse every tracked task; also available as a command and from the tracker tab.'
			)
			.addButton((button) =>
				button.setButtonText('Open').onClick(() => openTaskManager(this.plugin))
			)

		new Setting(containerEl)
			.setName('Manage tags')
			.setDesc(
				'Each tag can have an emoji, shown in the task pickers, on the tracker and on its tag goals, and a color for its tag goals; a task without a color of its own takes the color of its first tag that has one. Rename, merge and delete tags there too; also available as a command.'
			)
			.addButton((button) =>
				button.setButtonText('Open').onClick(() => openTagManager(this.plugin))
			)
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
