import { isWeekStart } from 'core/notes/periods'
import { Plugin, type Command, type WorkspaceLeaf } from 'obsidian'
import './styles.css'
import { registerCompleteJournalCommand } from 'app/tracking/completeJournal'
import { registerDailyViewTabCommands } from 'app/daily-view/dailyViewTabs'
import { registerFrontmatterTimeCommands } from 'app/tracking/frontmatterTime'
import { registerGoalCommands } from 'app/goals/goalActions'
import { registerTagGoalCommands } from 'app/goals/tagGoalActions'
import {
	followNote,
	leaveOtherDay,
	openNoteAtLine,
	registerNoteNavigationCommands,
} from 'app/notes/noteNavigation'
import { registerTrackingCommands } from 'app/tracking/tracking'
import { stopTasks } from 'app/tracking/trackerActions'
import { registerPlanCommand } from 'app/tracking/plan'
import { registerNoteFieldCommands } from 'app/tracking/noteFieldActions'
import { registerHistory } from 'app/history/undo'
import { registerUserEditLog, type UserEdit } from 'app/vault/userEdits'
import {
	onCorePluginChange,
	readCoreDailyNotes,
} from 'core/notes/coreDailyNotes'
import {
	isNoteLocation,
	readOldTrackingNotes,
	readTrackingNotes,
	resolveNoteSource,
	type NoteLocation,
	type NoteSource,
} from 'core/notes/noteLocation'
import { NO_HINT_DISMISSAL, readHintDismissal } from 'core/notes/noteTemplate'
import { DailyLogStore } from 'app/vault/dailyLogStore'
import { UndoHistory } from 'core/history/history'
import { isDailyViewTab, type DailyViewTab } from 'core/tracking/dailyViewTabs'
import { readBarChoice } from 'core/tracking/tracker'
import {
	getDailyNoteDate,
	isDailyNote,
	type DailyNotesConfig,
} from 'core/notes/dailyNotes'
import { readGoalGroupings } from 'core/goals/goalCards'
import { GoalCrossingWatch } from 'core/goals/goalCrossings'
import { locateClock, type ClockPointer } from 'core/tracking/timeline'
import { readNoteViews } from 'core/notes/noteViews'
import { readMetricSettings, readTagMappings } from 'core/goals/goalStyle'
import type { TagReplacement } from 'core/manage/tagOperations'
import { VaultTaskIndex } from 'core/index/vaultTaskIndex'
import {
	DEFAULT_SETTINGS,
	TaskTimeTrackerSettingTab,
	type TaskTimeTrackerSettings,
} from 'app/settings/settings'
import { registerCustomIcons } from 'app/kit/customIcons'
import { registerGoalAlerts } from 'app/goals/goalAlerts'
import { LiveSettings } from 'app/kit/liveSettings'
import { MinuteClock } from 'app/kit/minuteClock'
import { registerSystemNotices } from 'app/kit/systemNotice'
import { IssueWatch } from 'app/manage/issueWatch'
import { GoalCelebration } from 'app/goals/celebration'
import { hideKeptNotices } from 'app/kit/keptNotice'
import { registerEstimateCommand } from 'app/plan/planActions'
import { registerPlanNextDayCommand } from 'app/plan/planAhead'
import { createPlanAlerts } from 'app/plan/planAlerts'
import { SoundPlayer } from 'app/goals/goalSounds'
import {
	readCustomSounds,
	readGoalSounds,
	readTaskSounds,
	readTypeSounds,
} from 'core/goals/goalSounds'
import {
	GoalWarningWatch,
	readGoalWarnings,
	readTypeWarnings,
} from 'core/goals/goalWarnings'
import {
	customSoundSource,
	registerCustomSoundPaths,
} from 'app/goals/customSounds'
import {
	openMetricManager,
	openTagManager,
	openTaskManager,
} from 'app/manage/TaskManagerModal'
import { assignDateTimeType } from 'app/kit/propertyTypes'
import { DAY_END_PROPERTY, DAY_START_PROPERTY } from 'core/model/time'
import {
	readEstimateWarnings,
	readTaskWarnings,
} from 'core/plan/estimateWarnings'
import { isIgnoredSuggestion, isIgnoredWarning } from 'core/plan/ignored'
import { isMissUnit } from 'core/plan/hourglass'
import { isExtendedEnd } from 'core/plan/extendedEnd'
import { isPlannedBound } from 'core/plan/plannedBounds'
import { GONE_NOTICE } from 'core/tracking/trackingRun'
import { showNotice } from 'app/kit/notice'
import { closeSettings } from 'app/kit/settingsTabs'
import { DailyItemView, DAILY_VIEW } from 'app/daily-view/DailyItemView'
import { registerLineIcons } from 'app/notes/lineIcons'
import { registerNoteTags } from 'app/notes/noteTags'
import { registerStatsCodeBlock } from 'app/stats/statsCodeBlock'

type TagReplacementListener = (replacement: TagReplacement) => void

export default class TaskTimeTracker extends Plugin {
	settings: TaskTimeTrackerSettings = DEFAULT_SETTINGS
	dailyLogs: DailyLogStore = new DailyLogStore(
		this.app,
		() => this.getDailyNotesConfig(),
		(path) => this.userEdits.get(path)
	)
	// Field order matters: the index subscribes to dailyLogs on construction.
	vaultTasks: VaultTaskIndex = new VaultTaskIndex({
		listFiles: () => {
			const config = this.getDailyNotesConfig()
			if (!config) return []
			return this.app.vault
				.getMarkdownFiles()
				.filter((file) => isDailyNote(config, file))
		},
		loadFile: (file) => this.dailyLogs.loadFile(file),
		onChange: (listener) => this.dailyLogs.onChange(listener),
	})

	/** The user's last change of each note in an editor, by path. */
	userEdits = new Map<string, UserEdit>()
	/** The user's actions on the notes, for undo and redo; memory only. */
	readonly history = new UndoHistory()
	readonly clock = new MinuteClock()
	/** What the managers flag, for the daily views. */
	readonly issues = new IssueWatch(this)
	/** What the goal alerts last saw, told of the targets typed in cards. */
	readonly goalWatch = new GoalCrossingWatch()
	readonly warningWatch = new GoalWarningWatch()
	/** Goal sounds, silent while the setting is off. */
	readonly sounds = new SoundPlayer(
		() => ({
			enabled: this.settings.playSounds,
			volume: this.settings.soundVolume,
		}),
		customSoundSource(this)
	)
	/** Confetti and notice once a day's goals are all reached. */
	readonly celebration = new GoalCelebration(this)
	/** The settings as components follow them; see LiveSettings. */
	readonly liveSettings = new LiveSettings(() => this.settings)
	/** Command names by id within the plugin, for the shortcut tooltips. */
	readonly commandNames = new Map<string, string>()

	private readonly dismissalListeners = new Set<() => void>()

	/**
	 * Told when goal suggestions are rejected or brought back, which a
	 * command can do while the Goals tab shows them: settings are not
	 * reactive. Returns the unsubscribe.
	 */
	onGoalDismissals(listener: () => void): () => void {
		this.dismissalListeners.add(listener)
		return () => this.dismissalListeners.delete(listener)
	}

	notifyGoalDismissals() {
		for (const listener of this.dismissalListeners) listener()
	}

	private readonly tagListeners = new Set<TagReplacementListener>()

	/**
	 * Told when tags were renamed, merged or deleted across the vault, so
	 * that an editor holding unsaved ones follows. Returns the unsubscribe.
	 */
	onTagsReplaced(listener: TagReplacementListener): () => void {
		this.tagListeners.add(listener)
		return () => this.tagListeners.delete(listener)
	}

	notifyTagsReplaced(replacement: TagReplacement) {
		for (const listener of this.tagListeners) listener(replacement)
	}

	addCommand(command: Command): Command {
		// Before registering: Obsidian prefixes the id with the plugin's.
		this.commandNames.set(command.id, command.name)
		return super.addCommand(command)
	}

	async onload() {
		await this.loadSettings()
		registerCustomIcons()
		this.register(() => this.sounds.close())
		this.register(hideKeptNotices)
		this.register(() => this.celebration.close())
		this.dailyLogs.register(this)
		this.clock.register(this)
		this.issues.register()
		// Before any daily view subscribes: the sound comes with the ring.
		registerSystemNotices(this)
		registerGoalAlerts(
			this,
			(names) => stopTasks(this, names, false),
			createPlanAlerts(this)
		)
		registerCustomSoundPaths(this)
		this.watchNoteSource()
		registerUserEditLog(this)

		this.registerView(DAILY_VIEW, (leaf) => new DailyItemView(leaf, this))

		this.addRibbonIcon('timer', 'Open daily view', () => {
			void this.activateDailyView()
		})

		this.addCommand({
			id: 'open-daily-view',
			name: 'Open daily view',
			icon: 'timer',
			callback: () => {
				void this.activateDailyView()
			},
		})

		registerDailyViewTabCommands(this)

		this.addCommand({
			id: 'manage-tasks',
			name: 'Manage tasks',
			icon: 'list-todo',
			callback: () => openTaskManager(this),
		})

		this.addCommand({
			id: 'manage-tags',
			name: 'Manage tags',
			icon: 'tags',
			callback: () => openTagManager(this),
		})

		this.addCommand({
			id: 'manage-metrics',
			name: 'Manage goals',
			icon: 'gauge',
			callback: () => openMetricManager(this),
		})

		registerTrackingCommands(this)
		registerPlanCommand(this)
		registerEstimateCommand(this)
		registerPlanNextDayCommand(this)
		registerNoteFieldCommands(this)
		registerFrontmatterTimeCommands(this)
		registerCompleteJournalCommand(this)
		registerGoalCommands(this)
		registerTagGoalCommands(this)
		registerNoteNavigationCommands(this)
		registerHistory(this)
		registerStatsCodeBlock(this)
		registerLineIcons(this)
		registerNoteTags(this)

		this.addSettingTab(new TaskTimeTrackerSettingTab(this.app, this))

		this.app.workspace.onLayoutReady(() => {
			void assignDateTimeType(this.app, [DAY_START_PROPERTY, DAY_END_PROPERTY])
		})
	}

	async loadSettings() {
		const data = ((await this.loadData()) ?? {}) as Record<string, unknown>
		// Dropped settings, now inherited from the core Daily notes plugin.
		delete data.dailyNotesFolder
		delete data.dateFormat
		// Dropped setting; the tracking commands no longer ship default hotkeys.
		delete data.defaultToggleHotkey
		// Dropped settings; the start/end of day properties are fixed now.
		delete data.wakeTimeProperty
		delete data.bedTimeProperty
		// Dropped setting; the pickers always offer every daily note's tasks.
		delete data.includeVaultTasks
		// Dropped setting; interruptions always record into "Interruption".
		delete data.unassignedTaskName
		// Dropped settings; zoom and scroll are remembered per note, fitted until chosen.
		delete data.timelineFitOnOpen
		delete data.timelineZoom
		// Dropped setting; joining overlapping clocks always shows its preview.
		delete data.skipOverlapJoinNotice
		// Dropped setting, now with the planned starts of day; it held a day or two.
		delete data.plannedDayEnds
		// Dropped settings; a reached goal shows its streak, no badge to choose.
		delete data.doneBadge
		delete data.goalBadges
		delete data.stampTexts
		// Replaced by skipMissingDaysInStreaks, one setting for every goal.
		delete data.streakSkipsMissingDays
		// Replaced by templateHint, which lets the hint come back.
		delete data.templateHintDismissed
		// Renamed when End day started asking for notes too.
		if (typeof data.askGoalResultsOnEndDay === 'boolean')
			data.askOnEndDay ??= data.askGoalResultsOnEndDay
		delete data.askGoalResultsOnEndDay
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			data as Partial<TaskTimeTrackerSettings>
		)
		const customSounds = readCustomSounds(data.customSounds)
		this.settings.customSounds = customSounds
		this.settings.typeSounds = readTypeSounds(data.typeSounds, customSounds)
		this.settings.goalSounds = readGoalSounds(data.goalSounds, customSounds)
		this.settings.typeWarnings = readTypeWarnings(data.typeWarnings)
		this.settings.goalWarnings = readGoalWarnings(data.goalWarnings)
		this.settings.goalWarningSounds = readGoalSounds(
			data.goalWarningSounds,
			customSounds
		)
		this.settings.estimateWarnings = readEstimateWarnings(data.estimateWarnings)
		this.settings.taskEstimateWarnings = readTaskWarnings(
			data.taskEstimateWarnings
		)
		this.settings.taskEstimateSounds = readTaskSounds(
			data.taskEstimateSounds,
			customSounds
		)
		this.settings.ignoredPlanSuggestions = Array.isArray(
			data.ignoredPlanSuggestions
		)
			? data.ignoredPlanSuggestions.filter(isIgnoredSuggestion)
			: []
		this.settings.ignoredPlanWarnings = Array.isArray(data.ignoredPlanWarnings)
			? data.ignoredPlanWarnings.filter(isIgnoredWarning)
			: []
		this.settings.plannedDayBounds = Array.isArray(data.plannedDayBounds)
			? data.plannedDayBounds.filter(isPlannedBound)
			: []
		this.settings.extendedDayEnd = isExtendedEnd(data.extendedDayEnd)
			? data.extendedDayEnd
			: null
		// The stats tab was dropped; a view last left on it opens the tracker.
		if (!isDailyViewTab(this.settings.lastDailyViewTab))
			this.settings.lastDailyViewTab = DEFAULT_SETTINGS.lastDailyViewTab
		this.settings.trackerBarChoice = readBarChoice(data.trackerBarChoice)
		if (!isMissUnit(this.settings.planMissUnit))
			this.settings.planMissUnit = DEFAULT_SETTINGS.planMissUnit
		if (!isWeekStart(this.settings.firstDayOfWeek))
			this.settings.firstDayOfWeek = DEFAULT_SETTINGS.firstDayOfWeek
		if (!isNoteLocation(this.settings.noteLocation))
			this.settings.noteLocation = null
		this.settings.trackingNotes = readTrackingNotes(this.settings.trackingNotes)
		this.settings.oldTrackingNotes = readOldTrackingNotes(
			this.settings.oldTrackingNotes
		)
		this.settings.goalGrouping = readGoalGroupings(this.settings.goalGrouping)
		this.settings.timelineViews = readNoteViews(this.settings.timelineViews)
		this.settings.planViews = readNoteViews(this.settings.planViews)
		this.settings.tagMappings = readTagMappings(data.tagMappings)
		this.settings.metricSettings = readMetricSettings(data.metricSettings)
		this.settings.templateHint = readHintDismissal(data.templateHint)
	}

	async saveSettings() {
		this.liveSettings.changed()
		await this.saveData(this.settings)
	}

	/*
	 * Obsidian Sync rewrote data.json from another device. Without reloading,
	 * the next save here writes the stale copy back over it: a location
	 * chosen elsewhere reverts to unchosen and the choice card returns.
	 */
	async onExternalSettingsChange() {
		await this.loadSettings()
		this.liveSettings.changed()
		await this.refreshViews()
	}

	/** Read at each use: the core plugin may be turned on or off any time. */
	getNoteSource(): NoteSource {
		return resolveNoteSource(
			this.settings.noteLocation,
			readCoreDailyNotes(this.app),
			this.settings.trackingNotes,
			(notes, upTo) => this.countNotes(notes, upTo)
		)
	}

	/** The notes tracking reads and writes; null until there are some. */
	getDailyNotesConfig(): DailyNotesConfig | null {
		const source = this.getNoteSource()
		return source.status === 'ready' ? source.config : null
	}

	async setNoteLocation(location: NoteLocation) {
		if (location !== this.settings.noteLocation)
			this.settings.templateHint = NO_HINT_DISMISSAL
		this.settings.noteLocation = location
		await this.saveSettings()
		if (this.shownSourceKey() !== this.shownSource) await this.refreshViews()
	}

	/*
	 * How many notes match a folder and format, up to a limit, kept until
	 * the vault gains, loses or renames a file: every read asks for the
	 * source while no location is chosen, and each answer is a walk over the
	 * whole vault.
	 */
	private notesSeen = new Map<string, number>()

	private countNotes(notes: DailyNotesConfig, upTo: number): number {
		const key = JSON.stringify([notes.folder, notes.format, upTo])
		const seen = this.notesSeen.get(key)
		if (seen !== undefined) return seen
		let count = 0
		for (const file of this.app.vault.getMarkdownFiles()) {
			if (isDailyNote(notes, file) && ++count >= upTo) break
		}
		// The vault is still loading its files until the layout is ready, and
		// the file events only update the answer from then on.
		if (this.app.workspace.layoutReady) this.notesSeen.set(key, count)
		return count
	}

	private shownSource = ''

	/** What the views show: whether a location was chosen changes nothing there. */
	private shownSourceKey(): string {
		const source = this.getNoteSource()
		return JSON.stringify(
			source.status === 'ready'
				? [source.status, source.config]
				: [source.status]
		)
	}

	/** Re-mounts the views when the notes to show are no longer the same. */
	private watchNoteSource() {
		this.shownSource = this.shownSourceKey()
		const check = () => {
			this.notesSeen.clear()
			const source = this.shownSourceKey()
			if (source === this.shownSource) return
			this.shownSource = source
			void this.refreshViews()
		}
		this.register(onCorePluginChange(this.app, check))
		this.app.workspace.onLayoutReady(() => {
			// Views restored at startup mounted before the vault was loaded.
			check()
			this.registerEvent(this.app.vault.on('create', check))
			this.registerEvent(this.app.vault.on('delete', check))
			this.registerEvent(this.app.vault.on('rename', check))
		})
	}

	/** Drop cached data and re-mount every open daily view. */
	async refreshViews() {
		this.shownSource = this.shownSourceKey()
		this.dailyLogs.clear()
		const views = this.app.workspace
			.getLeavesOfType(DAILY_VIEW)
			.map((leaf) => leaf.view)
			.filter((view): view is DailyItemView => view instanceof DailyItemView)
		await Promise.all(views.map((view) => view.remount()))
	}

	/** Opens the daily view on one of its tabs. */
	async openDailyViewTab(tab: DailyViewTab) {
		const view = (await this.activateDailyView())?.view
		if (view instanceof DailyItemView) view.selectTab(tab)
	}

	/** The same for today, closing Settings if the way here started there. */
	async openTodayTab(tab: DailyViewTab) {
		closeSettings(this.app)
		await leaveOtherDay(this)
		await this.openDailyViewTab(tab)
	}

	/** The Goals tab on a note, which is opened when the view follows another. */
	async openGoalsOf(path: string) {
		closeSettings(this.app)
		await followNote(this, path)
		await this.openDailyViewTab('goals')
	}

	/**
	 * Shows the clock a warning points at, to be fixed on the Timeline tab:
	 * its day's note is opened at the clock's line, which the daily view
	 * follows. A clock the timeline cannot draw opens in the note only.
	 */
	async revealClock(path: string, pointer: ClockPointer) {
		const config = this.getDailyNotesConfig()
		const day = config && getDailyNoteDate(config, path)
		const file = this.app.vault.getFileByPath(path)
		const log = file && day ? await this.dailyLogs.loadFile(file) : null
		const found = log
			? locateClock(log.date, log.tasks, pointer, new Date())
			: 'off-timeline'
		if (!file || found === 'off-timeline') {
			await openNoteAtLine(this, path, pointer.lineIndex)
			return
		}
		if (found === 'gone') {
			showNotice(GONE_NOTICE)
			return
		}
		await openNoteAtLine(this, path, found.lineIndex)
		const view = (await this.activateDailyView())?.view
		if (view instanceof DailyItemView)
			view.reveal({ path, blockId: found.blockId })
	}

	async activateDailyView(): Promise<WorkspaceLeaf | null> {
		const { workspace } = this.app

		let leaf: WorkspaceLeaf | null = null
		const leaves = workspace.getLeavesOfType(DAILY_VIEW)

		if (leaves.length > 0) {
			leaf = leaves[0]!
		} else {
			leaf = workspace.getRightLeaf(false)
			await leaf?.setViewState({ type: DAILY_VIEW, active: true })
		}

		if (leaf) await workspace.revealLeaf(leaf)
		return leaf
	}
}
