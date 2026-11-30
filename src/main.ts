import { Plugin, type Command, type WorkspaceLeaf } from 'obsidian'
import './styles.css'
import { registerCompleteJournalCommand } from './commands/completeJournal'
import { registerDailyViewTabCommands } from './commands/dailyViewTabs'
import { registerFrontmatterTimeCommands } from './commands/frontmatterTime'
import { registerGoalCommands } from './commands/goalActions'
import { registerTagGoalCommands } from './commands/tagGoalActions'
import { registerTrackingCommands } from './commands/tracking'
import { registerPlanCommand } from './commands/plan'
import { registerUserEditLog, type UserEdit } from './commands/userEdits'
import { DEFAULT_DAILY_NOTES, readCoreDailyNotes } from './core/coreDailyNotes'
import {
	isNoteLocation,
	readTrackingNotes,
	resolveNoteSource,
	type NoteSource,
} from './core/noteLocation'
import { DailyLogStore } from './core/dailyLogs'
import { isDailyViewTab, type DailyViewTab } from './core/dailyViewTabs'
import { isDailyNote, type DailyNotesConfig } from './core/dailyNotes'
import { readGoalGroupings } from './core/goalCards'
import { readNoteViews } from './core/timeline'
import { isDoneBadgeChoice } from './core/goalStyle'
import { VaultTaskIndex } from './core/vaultTaskIndex'
import {
	DEFAULT_SETTINGS,
	TaskTimeTrackerSettingTab,
	type TaskTimeTrackerSettings,
} from './settings'
import { registerCustomIcons } from './ui/customIcons'
import { hideCrossingNotices } from './ui/goalNotices'
import { SoundPlayer } from './ui/goalSounds'
import {
	openMetricManager,
	openTagManager,
	openTaskManager,
} from './ui/TaskManagerModal'
import { assignDateTimeType } from './ui/propertyTypes'
import { DAY_END_PROPERTY, DAY_START_PROPERTY } from './core/time'
import { DailyItemView, DAILY_VIEW } from './views/DailyItemView'
import { registerStatsCodeBlock } from './views/statsCodeBlock'

export default class TaskTimeTracker extends Plugin {
	settings: TaskTimeTrackerSettings = DEFAULT_SETTINGS
	dailyLogs: DailyLogStore = new DailyLogStore(this.app, () =>
		this.getDailyNotesConfig()
	)
	// Field order matters: the index subscribes to dailyLogs on construction.
	vaultTasks: VaultTaskIndex = new VaultTaskIndex({
		listFiles: () =>
			this.app.vault
				.getMarkdownFiles()
				.filter((file) => isDailyNote(this.getDailyNotesConfig(), file)),
		loadFile: (file) => this.dailyLogs.loadFile(file),
		onChange: (listener) => this.dailyLogs.onChange(listener),
	})

	/** The user's last change of each note in an editor, by path. */
	userEdits = new Map<string, UserEdit>()
	/** Goal sounds, silent while the setting is off. */
	readonly sounds = new SoundPlayer(() => this.settings.playSounds)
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

	addCommand(command: Command): Command {
		// Before registering: Obsidian prefixes the id with the plugin's.
		this.commandNames.set(command.id, command.name)
		return super.addCommand(command)
	}

	async onload() {
		await this.loadSettings()
		registerCustomIcons()
		this.register(() => this.sounds.close())
		this.register(hideCrossingNotices)
		this.dailyLogs.register(this)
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
		registerFrontmatterTimeCommands(this)
		registerCompleteJournalCommand(this)
		registerGoalCommands(this)
		registerTagGoalCommands(this)
		registerStatsCodeBlock(this)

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
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			data as Partial<TaskTimeTrackerSettings>
		)
		// The stats tab was dropped; a view last left on it opens the tracker.
		if (!isDailyViewTab(this.settings.lastDailyViewTab))
			this.settings.lastDailyViewTab = DEFAULT_SETTINGS.lastDailyViewTab
		if (!isDoneBadgeChoice(this.settings.doneBadge))
			this.settings.doneBadge = DEFAULT_SETTINGS.doneBadge
		if (!isNoteLocation(this.settings.noteLocation))
			this.settings.noteLocation = null
		this.settings.trackingNotes = readTrackingNotes(this.settings.trackingNotes)
		this.settings.goalGrouping = readGoalGroupings(this.settings.goalGrouping)
		this.settings.timelineViews = readNoteViews(this.settings.timelineViews)
		// Drops the bold / italic / underline flags of older mappings.
		this.settings.tagMappings = this.settings.tagMappings.map(
			({ tag, emoji, color }) =>
				color ? { tag, emoji, color } : { tag, emoji }
		)
	}

	async saveSettings() {
		await this.saveData(this.settings)
	}

	/** Read at each use: the core plugin may be turned on or off any time. */
	getNoteSource(): NoteSource {
		return resolveNoteSource(
			this.settings.noteLocation,
			readCoreDailyNotes(this.app),
			this.settings.trackingNotes,
			(daily) =>
				this.app.vault
					.getMarkdownFiles()
					.some((file) => isDailyNote(daily, file))
		)
	}

	getDailyNotesConfig(): DailyNotesConfig {
		const source = this.getNoteSource()
		if (source.status === 'ready') return source.config
		// Interim until the choice and blocked cards land (Phase 19): an
		// unchosen location acts as daily notes, a blocked one as the core
		// plugin's defaults, as before.
		const core = readCoreDailyNotes(this.app)
		return core.enabled ? core.config : DEFAULT_DAILY_NOTES
	}

	/** Drop cached data and re-mount every open daily view. */
	async refreshViews() {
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
