<script lang="ts">
	import {
		Menu,
		TFile,
		moment,
		type App,
		type TAbstractFile,
		type WorkspaceLeaf,
	} from 'obsidian'
	import {
		DAY_END_COMMAND,
		runTimeCommand,
		DAY_START_COMMAND,
		promptMissingDayMarks,
	} from 'app/tracking/frontmatterTime'
	import type { DayIssue } from 'core/index/issues'
	import { formatFullDay } from 'core/tracking/typedTime'
	import { onMount } from 'svelte'
	import {
		controlHint,
		setShortcutLine,
		titleWithShortcut,
	} from 'app/kit/shortcuts'
	import { todayNote } from 'app/notes/noteNavigation'
	import {
		currentDayTarget,
		noteDay,
		resolveCurrentTarget,
	} from 'app/vault/target'
	import { redoLatest, undoLatest } from 'app/vault/editHistory'
	import { showsTracker } from 'app/vault/trackerInView'
	import {
		addDays,
		getAdjacentDailyNoteFile,
		getDailyNoteFile,
		isDailyNote,
		isDayAhead,
		isSameDay,
		startOfDay,
		type DailyNotesConfig,
		type DailyTarget,
	} from 'core/notes/dailyNotes'
	import { isPastDay, type DailyLog } from 'core/notes/dailyLogs'
	import {
		describeOtherNote,
		entryPaths,
		historyTooltip,
		type HistoryEntry,
	} from 'core/history/history'
	import { plainLine } from 'core/model/richText'
	import {
		dayWithDate,
		describeDay,
		NOT_BEFORE_ITS_DAY,
	} from 'core/notes/dayNames'
	import {
		findOvernightClocks,
		type OvernightNote,
	} from 'core/tracking/overnight'
	import {
		DAILY_VIEW_TABS,
		type DailyViewTab,
	} from 'core/tracking/dailyViewTabs'
	import { formatTimeOfDay, type TimelineReveal } from 'core/tracking/timeline'
	import {
		describeDayIssue,
		describeDayIssues,
		describeVaultIssues,
		managerTitle,
		NO_VAULT_ISSUES,
	} from 'core/manage/vaultIssues'
	import { icon } from 'app/kit/icon'
	import { sidebarOf } from 'app/kit/sidebar'
	import NotesLoading from 'app/kit/NotesLoading.svelte'
	import { openPluginSettings } from 'app/kit/settingsTabs'
	import { instantTooltip } from 'app/kit/tooltip'
	import {
		openManagerIssues,
		openMetricManager,
		openTagManager,
		openTaskManager,
	} from 'app/manage/TaskManagerModal'
	import GoalsTab from 'app/goals/GoalsTab.svelte'
	import PlanTab from 'app/plan/PlanTab.svelte'
	import { noteToPlan } from 'app/plan/planAhead'
	import { dayPlanOf } from 'app/plan/planData'
	import TimelineTab from 'app/timeline/TimelineTab.svelte'
	import TrackerTab from 'app/tracking/TrackerTab.svelte'
	import TemplateOffer from 'app/notes/TemplateOffer.svelte'
	import { isBlankNote } from 'core/notes/noteTemplate'
	import type TaskTimeTracker from 'main'

	type Props = {
		app: App
		plugin: TaskTimeTracker
		/** The notes when the view mounted, which only mounts while there are some. */
		notes: DailyNotesConfig
		/** The leaf showing this view. */
		leaf: WorkspaceLeaf
	}

	const { app, plugin, notes, leaf }: Props = $props()

	// svelte-ignore state_referenced_locally -- deliberately only the initial value
	let active = $state<DailyViewTab>(plugin.settings.lastDailyViewTab)
	let target = $state<DailyTarget | null>(null)
	let log = $state<DailyLog | null>(null)
	let overnight = $state<OvernightNote | null>(null)
	let loading = $state(true)
	let todayExists = $state(true)
	/** The day going on, today or yesterday past midnight (see currentDayTarget). */
	let currentDay = $state.raw(startOfDay(new Date()))
	let currentDayExists = $state(false)
	/** The note of the day after the one shown, which may end it. */
	let nextDay = $state.raw<DailyLog | null>(null)
	/** The target is today's note and it is missing or blank. */
	let todayBlank = $state(false)
	// svelte-ignore state_referenced_locally -- the history tells its changes
	let nextUndo = $state<HistoryEntry | null>(plugin.history.nextUndo)
	// svelte-ignore state_referenced_locally -- the history tells its changes
	let nextRedo = $state<HistoryEntry | null>(plugin.history.nextRedo)

	let issues = $state.raw(NO_VAULT_ISSUES)
	const issuesSummary = $derived(describeVaultIssues(issues))
	const issuesSummaryId = $props.id()

	let trackerTab = $state<TrackerTab | null>(null)

	/** A goal picked from a tracker bar, focused once the Goals tab shows it. */
	let goalToEdit = $state<string | null>(null)

	function editGoal(goalId: string) {
		goalToEdit = goalId
		select('goals')
	}

	/** A task picked in the Plan tab, until the Tracker tab shows its row. */
	let taskToShow = $state<string | null>(null)

	function showTask(name: string) {
		taskToShow = name
		select('tracker')
	}

	/** A block asked for from elsewhere, until the Timeline tab shows it. */
	let revealing = $state.raw<TimelineReveal | null>(null)

	export function reveal(next: TimelineReveal) {
		select('timeline')
		revealing = next
		// Opening the note in the leaf already active changes no leaf.
		void reload()
	}

	export function select(tab: DailyViewTab) {
		if (tab !== active) trackerTab?.leave()
		if (tab !== 'timeline') revealing = null
		active = tab
		plugin.settings.lastDailyViewTab = tab
		void plugin.saveSettings()
	}

	/**
	 * Read on every use, not once: the Daily notes settings can change while
	 * the view stays open, and nothing reactive tracks them. The view is
	 * mounted again when the notes go away, until then the last ones hold.
	 */
	const dailyNotes = () => plugin.getDailyNotesConfig() ?? notes
	const previousFile = $derived(
		target ? getAdjacentDailyNoteFile(app, dailyNotes(), target.date, -1) : null
	)
	const nextFile = $derived(
		target ? getAdjacentDailyNoteFile(app, dailyNotes(), target.date, 1) : null
	)
	/** Set while the note shown is not today's, which actions then write to. */
	const otherDay = $derived(
		target && !isSameDay(target.date, new Date())
			? describeDay(target.date, new Date())
			: null
	)

	/*
	 * One clock for the view and its tabs, following the plugin's (see
	 * MinuteClock). Read again on every note change: a clock started after
	 * the last tick would look negative.
	 */
	let now = $state(new Date())
	$effect(() => {
		void log
		now = new Date()
	})

	/** The note shown is of a day still to come: it is there to be planned. */
	const ahead = $derived(target !== null && isDayAhead(target.date, now))
	/** The strip offers to create the note of the day going on. */
	const backCreates = $derived(!todayExists && (!ahead || !currentDayExists))
	/** Tracking does not go to today's note by itself: it must be opened. */
	const todayWaits = $derived(
		backCreates || (!ahead && !isSameDay(currentDay, now))
	)

	/** Bumped when any note changes: the plan's warnings read the others. */
	let notesVersion = $state(0)
	/**
	 * The Plan tab's warnings, for the dot on its button: none until the
	 * vault index is built, which the Plan and Goals tabs do.
	 */
	const planWarnings = $derived.by(() => {
		void notesVersion
		void plugin.liveSettings.current.ignoredPlanSuggestions
		void plugin.liveSettings.current.ignoredPlanWarnings
		void plugin.liveSettings.current.plannedDayBounds
		if (!log || past) return 0
		return dayPlanOf(plugin, log, now, false)?.warnings.length ?? 0
	})

	/** Over: the tracker only sets clocks there, nothing starts or stops. */
	const past = $derived(target ? isPastDay(target.date, nextDay, now) : false)

	// Before the tab's own effects, which ask whether it is in view.
	const trackerPath = $derived(
		active === 'tracker' && !loading ? (target?.path ?? null) : null
	)
	$effect.pre(() =>
		trackerPath === null
			? undefined
			: showsTracker({ app, leaf, path: trackerPath })
	)

	let latestReload = 0

	async function reload() {
		// Reloads overlap (note changes, leaf changes); an older one finishing
		// last would show the note that was active when it started.
		const reloadId = ++latestReload
		const now = new Date()
		const next = await resolveCurrentTarget(plugin, dailyNotes(), now)
		const nextLog = next.file
			? await plugin.dailyLogs.loadFile(next.file)
			: null
		const isToday = isSameDay(next.date, now)
		const nextOvernight = isToday ? await findOvernight(next.date, now) : null
		const nextDayLog = await plugin.dailyLogs.loadByDate(addDays(next.date, 1))
		const current = await currentDayTarget(plugin, dailyNotes(), now)
		const nextBlank =
			isToday &&
			(!next.file || isBlankNote(await app.vault.cachedRead(next.file)))
		if (reloadId !== latestReload) return
		todayExists = getDailyNoteFile(app, dailyNotes(), now) !== null
		currentDay = current.date
		currentDayExists = current.file !== null
		nextDay = nextDayLog
		todayBlank = nextBlank
		overnight = nextOvernight
		target = next
		log = nextLog
		loading = false
	}

	/** Clocks still running in the note before today's. */
	async function findOvernight(
		today: Date,
		now: Date
	): Promise<OvernightNote | null> {
		const file = getAdjacentDailyNoteFile(app, dailyNotes(), today, -1)
		const earlier = file ? await plugin.dailyLogs.loadFile(file) : null
		if (!earlier) return null
		const clocks = findOvernightClocks(earlier.tasks, earlier.dayEnd, now)
		return clocks.length > 0 ? { log: earlier, clocks } : null
	}

	/**
	 * Opens the note in the workspace so the view and commands follow it. The
	 * view stays the active one: its keys keep working while paging through
	 * days, instead of going to the editor.
	 */
	async function openNote(file: TFile | null) {
		if (!file) return
		await app.workspace.getLeaf(false).openFile(file)
		keepSidebarOpen()
		app.workspace.setActiveLeaf(leaf, { focus: true })
		await reload()
	}

	/**
	 * On mobile, opening a note folds the drawer holding the view, so paging
	 * through days would close it on every step. Opening without the focus
	 * does not help: Obsidian activates the note's leaf anyway.
	 */
	function keepSidebarOpen() {
		const sidebar = sidebarOf(app, leaf)
		if (sidebar?.collapsed) sidebar.expand()
	}

	const MANAGERS = [
		{
			tab: 'tasks',
			title: 'Manage tasks',
			icon: 'list-todo',
			control: 'manageTasks',
			open: openTaskManager,
		},
		{
			tab: 'tags',
			title: 'Manage tags',
			icon: 'tags',
			control: 'manageTags',
			open: openTagManager,
		},
		{
			tab: 'metrics',
			title: 'Manage goals',
			icon: 'gauge',
			control: 'manageMetrics',
			open: openMetricManager,
		},
	] as const

	/** The managers open on their rows with issues, as their entries announce. */
	function openViewMenu(event: MouseEvent) {
		const menu = new Menu()
		for (const { tab, title, icon, control, open } of MANAGERS) {
			const flagged = issues[tab]
			menu.addItem((item) =>
				item
					.setTitle(
						titleWithShortcut(plugin, managerTitle(title, flagged), control)
					)
					.setIcon(icon)
					.onClick(() =>
						flagged.size > 0 ? openManagerIssues(plugin, tab) : open(plugin)
					)
			)
		}
		const days = describeDayIssues(issues.days)
		if (days) {
			const at = { x: event.clientX, y: event.clientY }
			menu.addItem((item) =>
				item
					.setTitle(days)
					.setIcon('calendar-clock')
					.onClick(() => openDayIssuesMenu(at))
			)
		}
		menu.addSeparator()
		menu.addItem((item) =>
			item
				.setTitle('Open settings')
				.setIcon('settings')
				.onClick(() => openPluginSettings(app, plugin.manifest.id))
		)
		menu.showAtMouseEvent(event)
	}

	/**
	 * The days without a start or end of day, where the gear menu was:
	 * Obsidian offers no submenu to plugins.
	 */
	function openDayIssuesMenu(at: { x: number; y: number }) {
		const menu = new Menu()
		const today = new Date()
		for (const issue of issues.days) {
			menu.addItem((item) =>
				item
					.setTitle(describeDayIssue(issue, formatFullDay(issue.date, today)))
					.onClick(() => void fixDay(issue))
			)
		}
		menu.showAtPosition(at)
	}

	async function fixDay({ path, date, missing }: DayIssue) {
		const file = app.vault.getFileByPath(path)
		if (!file) return
		await openNote(file)
		await promptMissingDayMarks(plugin, { date, path, file }, missing, (mark) =>
			reveal({ path, edge: mark })
		)
	}

	async function planDay(date: Date) {
		await openNote(await noteToPlan(plugin, date))
	}

	/** From a day ahead, back to the one going on, yesterday's past midnight. */
	async function openToday() {
		if (ahead) {
			const { file } = await currentDayTarget(plugin, dailyNotes())
			if (file) return openNote(file)
		}
		await openNote(await todayNote(plugin, dailyNotes()))
	}

	/** The label of the undo or redo button, which its tooltip shows. */
	function historyLabel(verb: 'Undo' | 'Redo', entry: HistoryEntry | null) {
		return entry ? plainLine(historyTooltip(verb, entry)) : verb
	}

	/** The undo or redo button's tooltip, naming the note when not this one. */
	function historyHint(
		verb: 'Undo' | 'Redo',
		entry: HistoryEntry | null,
		control: 'undo' | 'redo'
	) {
		if (!entry) return [controlHint(plugin, control)]
		const today = new Date()
		const elsewhere = entryPaths(entry).flatMap((path) => {
			const day = path === target?.path ? null : noteDay(plugin, path)
			return day ? [{ aside: describeOtherNote(day, today) }] : []
		})
		return [
			historyTooltip(verb, entry),
			...elsewhere,
			controlHint(plugin, control),
		]
	}

	onMount(() => {
		const stopHistory = plugin.history.onChange(() => {
			nextUndo = plugin.history.nextUndo
			nextRedo = plugin.history.nextRedo
		})
		const stopClock = plugin.clock.onTick((tick) => {
			const newDay = !isSameDay(tick, now)
			now = tick
			if (newDay) void reload()
		})
		const stopIssues = plugin.issues.watch((next) => (issues = next))
		const unsubscribe = plugin.dailyLogs.viewUpdates.onChange(() => {
			notesVersion++
			void reload()
		})
		const leafRef = app.workspace.on('active-leaf-change', () => void reload())
		// The log store only reports notes it parsed, so a note created or
		// deleted elsewhere would leave the banner and the arrows stale.
		const onDailyNoteFile = (file: TAbstractFile) => {
			if (file instanceof TFile && isDailyNote(dailyNotes(), file))
				void reload()
		}
		const createRef = app.vault.on('create', onDailyNoteFile)
		const deleteRef = app.vault.on('delete', onDailyNoteFile)
		// Restored at startup, the view mounts before the note leaves: the
		// active file is not known yet and would resolve to today's note.
		app.workspace.onLayoutReady(() => void reload())
		return () => {
			stopHistory()
			stopClock()
			stopIssues()
			unsubscribe()
			app.workspace.offref(leafRef)
			app.vault.offref(createRef)
			app.vault.offref(deleteRef)
		}
	})
</script>

<div class="daily-view">
	<div class="note-nav">
		<button
			class="icon-button"
			aria-label="Previous note"
			use:instantTooltip={() => [controlHint(plugin, 'previousNote')]}
			use:icon={'chevron-left'}
			disabled={!previousFile}
			onclick={() => void openNote(previousFile)}
		></button>
		<span class="note-date">
			{target ? moment(target.date).format('MM-DD') : ''}
		</span>
		<button
			class="icon-button"
			aria-label="Next note"
			use:instantTooltip={() => [controlHint(plugin, 'nextNote')]}
			use:icon={'chevron-right'}
			disabled={!nextFile}
			onclick={() => void openNote(nextFile)}
		></button>
		{#if target}
			<div class="day-status">
				<button
					class="day-time"
					class:is-reminder={!log?.dayStart && !otherDay}
					disabled={ahead}
					use:instantTooltip={() => [
						ahead ? NOT_BEFORE_ITS_DAY : controlHint(plugin, 'dayStart'),
					]}
					aria-label={log?.dayStart
						? `Start of day ${formatTimeOfDay(log.dayStart)}, change`
						: 'Set start of day'}
					onclick={() => void runTimeCommand(plugin, DAY_START_COMMAND)}
				>
					<span use:icon={'sunrise'}></span>
					{log?.dayStart ? formatTimeOfDay(log.dayStart) : 'Set start'}
				</button>
				<span aria-hidden="true">·</span>
				<button
					class="day-time"
					disabled={ahead}
					use:instantTooltip={() => [
						ahead ? NOT_BEFORE_ITS_DAY : controlHint(plugin, 'dayEnd'),
					]}
					aria-label={log?.dayEnd
						? `End of day ${formatTimeOfDay(log.dayEnd)}, change`
						: 'Set end of day'}
					onclick={() => void runTimeCommand(plugin, DAY_END_COMMAND)}
				>
					<span use:icon={'sunset'}></span>
					{log?.dayEnd ? formatTimeOfDay(log.dayEnd) : 'Set end'}
				</button>
			</div>
		{/if}
		<div class="history-buttons">
			<button
				class="icon-button"
				aria-label={historyLabel('Undo', nextUndo)}
				use:instantTooltip={() => historyHint('Undo', nextUndo, 'undo')}
				use:icon={'undo-2'}
				disabled={!nextUndo}
				onclick={() => void undoLatest(plugin)}
			></button>
			<button
				class="icon-button"
				aria-label={historyLabel('Redo', nextRedo)}
				use:instantTooltip={() => historyHint('Redo', nextRedo, 'redo')}
				use:icon={'redo-2'}
				disabled={!nextRedo}
				onclick={() => void redoLatest(plugin)}
			></button>
		</div>
		<button
			class="icon-button"
			class:has-issues={issuesSummary !== null}
			aria-label="Settings and managers"
			aria-describedby={issuesSummary === null ? undefined : issuesSummaryId}
			use:instantTooltip={() => [issuesSummary && { warning: issuesSummary }]}
			use:icon={'settings'}
			onclick={openViewMenu}
		></button>
		<span id={issuesSummaryId} hidden>{issuesSummary}</span>
	</div>

	{#if otherDay}
		<div class="other-day" class:is-today-waiting={todayWaits} role="status">
			<span>
				{#if todayWaits}
					<span class="other-day-icon" use:icon={'calendar-x'}></span>
				{/if}
				<span
					>{ahead && target
						? `Planning ${dayWithDate(target.date, currentDay)}`
						: `You're viewing ${otherDay}`}</span
				>
			</span>
			<button
				class="back-to-today"
				class:mod-cta={todayWaits}
				onclick={() => void openToday()}
			>
				{backCreates ? "Create today's note" : 'Back to today'}
			</button>
		</div>
	{/if}

	{#if target && todayBlank}
		<TemplateOffer
			{plugin}
			{target}
			oncreated={(file) => void openNote(file)}
		/>
	{/if}

	<div class="task-time-tracker-tabs" role="tablist">
		{#each DAILY_VIEW_TABS as tab (tab.id)}
			<button
				type="button"
				role="tab"
				use:instantTooltip={() => [setShortcutLine(plugin, tab.command.id)]}
				aria-selected={active === tab.id}
				class:active={active === tab.id}
				onclick={() => select(tab.id)}
			>
				{tab.label}
				{#if tab.id === 'plan' && planWarnings > 0}
					<span
						class="tab-warning-dot"
						role="img"
						aria-label="{planWarnings} plan warnings"
					></span>
				{/if}
			</button>
		{/each}
	</div>

	<div
		class="tab-panel"
		class:fills={active === 'plan'}
		class:sheet={active === 'timeline'}
		role="tabpanel"
		aria-busy={loading}
	>
		<!-- The Plan tab has a loader of its own, which goes on while it reads every note. -->
		{#if loading && active !== 'plan'}
			<NotesLoading {plugin} />
		{:else if active === 'tracker'}
			<TrackerTab
				bind:this={trackerTab}
				{plugin}
				{log}
				{overnight}
				{otherDay}
				{past}
				{ahead}
				issues={issues.tasks}
				{now}
				oneditgoal={editGoal}
				focusTask={taskToShow}
				onfocused={() => (taskToShow = null)}
			/>
		{:else if active === 'goals'}
			<GoalsTab
				{plugin}
				{log}
				issues={issues.metrics}
				{now}
				focusGoal={goalToEdit}
				onfocused={() => (goalToEdit = null)}
			/>
		{:else if active === 'plan'}
			<PlanTab
				{plugin}
				{log}
				{loading}
				{now}
				{past}
				{currentDay}
				onplanday={(date) => void planDay(date)}
				onready={() => notesVersion++}
				onshowtask={showTask}
			/>
		{:else}
			<TimelineTab
				{plugin}
				{log}
				issues={issues.tasks}
				{now}
				reveal={revealing}
				onrevealed={() => (revealing = null)}
			/>
		{/if}
	</div>
</div>

<style>
	/* The tab content scrolls under the note navigation and the tabs. */
	.daily-view {
		display: flex;
		flex-direction: column;
		height: 100%;
	}

	/*
	 * Obsidian's scrollbars overlay the content instead of taking width, so
	 * the panel reaches into the view's right padding: its scrollbar lands
	 * there, as the view's own did, rather than over the timeline toolbar.
	 * It reaches into the left padding too, as scrolling clips what
	 * overflows: the running rows' background extends past the column.
	 * The view's bottom padding moves in here too (see styles.css), so the
	 * content scrolls down to the view's edge and the padding only shows
	 * at the end of the list, as in a view that scrolls as a whole.
	 * It reaches up into the tabs' margin as well, or the focus ring of a
	 * control at the top (the goals' Group by, taller on mobile) is clipped.
	 */
	.tab-panel {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		margin-inline: calc(-1 * var(--size-4-3));
		padding-inline: var(--size-4-3);
		margin-top: calc(-1 * var(--size-4-2));
		padding-top: var(--size-4-2);
		padding-bottom: max(var(--safe-area-inset-bottom), var(--size-4-8));
		/* On mobile, Obsidian fades the bottom of a drawer's view with a layer
		   that has no z-index: a tab's own would be painted over it. */
		isolation: isolate;
	}

	/* A drawer has its view switcher below, clear of the safe area: nothing
	   overlays the view there but the fade. */
	:global(.workspace-drawer) .tab-panel.sheet {
		padding-bottom: var(--size-4-6);
	}

	/* This tab fills the panel and does not scroll as a whole: its buttons
	   stay at the bottom, over the fade. */
	:global(.workspace-drawer) .tab-panel.fills {
		position: relative;
		z-index: 1;
		padding-bottom: var(--size-4-2);
	}

	.note-nav {
		display: flex;
		align-items: center;
		gap: 0.2em;
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
	}

	/* Same-width digits, so the arrows stay put while browsing days. */
	.note-date {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.icon-button {
		all: unset;
		flex: none;
		cursor: pointer;
		display: inline-flex;
		color: var(--text-muted);
	}

	.icon-button.has-issues {
		position: relative;
	}

	.icon-button.has-issues::after {
		content: '';
		position: absolute;
		top: -2px;
		right: -2px;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--color-orange);
	}

	.icon-button:hover:enabled {
		color: var(--text-normal);
	}

	.icon-button:disabled {
		color: var(--text-faint);
		cursor: default;
	}

	.icon-button:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	/* Pushed to the right, before undo / redo and the menu button, which
	   stay right-aligned when there is no note. */
	.day-status,
	.history-buttons {
		margin-left: auto;
	}

	.day-status + .history-buttons {
		margin-left: 0;
	}

	.history-buttons {
		display: flex;
		align-items: center;
		gap: 0.2em;
	}

	/* Gives way in a narrow sidebar, rather than pushing the gear out of it. */
	.day-status {
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 0.1em;
		color: var(--text-faint);
	}

	.day-time {
		all: unset;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		gap: 0.3em;
		padding: 0.1em 0.25em;
		border-radius: var(--radius-s);
		color: var(--text-muted);
		white-space: nowrap;
		min-width: 0;
		overflow: hidden;
	}

	.day-time:disabled {
		cursor: not-allowed;
		color: var(--text-faint);
	}

	.day-time:hover:not(:disabled) {
		background: var(--background-modifier-hover);
		color: var(--text-normal);
	}

	.day-time:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	.day-time.is-reminder {
		color: var(--text-accent);
	}

	.day-time > span {
		flex: none;
	}

	.day-time :global(svg) {
		width: var(--icon-xs);
		height: var(--icon-xs);
	}

	.other-day {
		display: flex;
		align-items: center;
		gap: 0.5em;
		margin-top: 0.5em;
		padding: 0.4em 0.6em;
		border-radius: var(--radius-s);
		background: var(--background-modifier-hover);
		font-size: var(--font-ui-smaller);
	}

	/* Tracking from here would land on a past day: make it hard to miss. */
	.other-day.is-today-waiting {
		padding: 0.6em 0.75em;
		border: 1px solid rgba(var(--color-orange-rgb), 0.5);
		background: rgba(var(--color-orange-rgb), 0.15);
		color: var(--text-normal);
		font-size: var(--font-ui-small);
		font-weight: var(--font-semibold);
	}

	/*
	 * Centered on the capitals rather than on the line box, which sits the
	 * icon low with some fonts: its bottom is lifted to half the cap height
	 * minus half its own. The first value approximates it (cap ≈ 0.7em) where
	 * the cap unit is unsupported.
	 */
	.other-day-icon {
		--icon-height: 1.25em;
		display: inline-block;
		margin-right: 0.4em;
		color: var(--color-orange);
		vertical-align: calc(0.35em - var(--icon-height) / 2);
		vertical-align: calc(0.5cap - var(--icon-height) / 2);
	}

	.other-day-icon :global(svg) {
		display: block;
		width: var(--icon-height);
		height: var(--icon-height);
	}

	.back-to-today:not(.mod-cta) {
		all: unset;
		cursor: pointer;
		margin-left: auto;
		color: var(--text-accent);
		font-weight: var(--font-semibold);
	}

	.back-to-today.mod-cta {
		margin-left: auto;
		flex-shrink: 0;
	}

	.back-to-today:not(.mod-cta):hover {
		text-decoration: underline;
	}

	.back-to-today:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}
</style>
