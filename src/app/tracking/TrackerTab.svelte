<script lang="ts">
	import { periodRules } from 'app/kit/periodNotes'
	import { Menu } from 'obsidian'
	import { onMount } from 'svelte'
	import { endDay } from './completeJournal'
	import { recordGoalResult } from 'app/goals/goalActions'
	import { promptOvernightStop, stopOvernightClock } from './overnight'
	import { controlHint, titleWithShortcut } from 'app/kit/shortcuts'
	import { openNoteAtLine } from 'app/notes/noteNavigation'
	import { deleteClockLine } from 'app/timeline/timelineEdits'
	import {
		changeStart,
		deleteTaskFromNote,
		endInterruption,
		migrateClock,
		moveTask,
		setDuration,
		setInterruptionDuration,
		setClock,
		setInterruptionStop,
		setStop,
		startInterruption,
		startTask,
		startTaskAt,
		stopFromLastEnd,
		stopTasks,
		type StartMode,
	} from './trackerActions'
	import { setTaskTicked } from './tracking'
	import type { DailyLog } from 'core/notes/dailyLogs'
	import { taskMinutes } from 'core/model/aggregate'
	import { describeDay, noteDayHeading } from 'core/notes/dayNames'
	import type { OvernightNote } from 'core/tracking/overnight'
	import { goalCards, hasPeriodGoals, isDayOver } from 'core/goals/goalCards'
	import { taskIssuesInNote, type IssuesByName } from 'core/manage/vaultIssues'
	import { tagSlot } from 'core/tracking/rowTags'
	import type { ViewControl } from 'core/tracking/shortcuts'
	import { formatTimeOfDay } from 'core/tracking/timeline'
	import { formatHoursMinutes } from 'core/model/time'
	import { INTERRUPTION_TASK, isRunning } from 'core/model/note'
	import { taskChoice } from 'core/tracking/toggle'
	import {
		describeClockStart,
		describeElapsed,
		dropMove,
		INITIAL_BAR_MODE,
		dayButtons,
		dropSlot,
		pausedByInterruption,
		rowActions,
		rowStart,
		lastTaskEnd,
		startActions,
		startIcon,
		trackerLayout,
		describeDuplicateTask,
		findDuplicateTask,
		type BarChoice,
		type BarMode,
		type RowAction,
		type RowStart,
		type TaskMove,
	} from 'core/tracking/tracker'
	import type { Task } from 'core/model/types/tasks'
	import {
		NOTE_FIELD_ICON,
		noteFieldText,
		noteTooltipLines,
	} from 'core/model/noteField'
	import { editTaskNote } from './noteFieldActions'
	import {
		SET_CLOCK_ICON,
		START_AT_ICON,
		STOP_AT_ICON,
	} from 'app/kit/customIcons'
	import { icon, iconAvailable } from 'app/kit/icon'
	import { LONG_PRESS_MS, SCROLL_SLOP_PX } from 'app/kit/longPress'
	import IssueButton from 'app/manage/IssueButton.svelte'
	import MarkerButton from 'app/kit/MarkerButton.svelte'
	import { openTaskManager } from 'app/manage/TaskManagerModal'
	import { rowMotion } from 'app/kit/rowMotion'
	import { instantTooltip } from 'app/kit/tooltip'
	import { showActionNotice } from 'app/kit/undoNotice'
	import type TaskTimeTracker from 'main'
	import GoalBars from 'app/goals/GoalBars.svelte'
	import TagEditor from './TagEditor.svelte'
	import TaskBar from './TaskBar.svelte'

	type Props = {
		plugin: TaskTimeTracker
		/** Null until the note's first write creates it. */
		log: DailyLog | null
		overnight: OvernightNote | null
		/** How the note's day is called when it is not today, else null. */
		otherDay: string | null
		/** The note's day is over: clocks are set there, never started or stopped. */
		past: boolean
		/**
		 * Set while the note is of a day ahead, there to be planned: the note of
		 * the day going on, where clocks start and stop.
		 */
		tracked: { log: DailyLog | null } | null
		/** What the task manager flags, by task. */
		issues: IssuesByName
		/** The view's clock, ticking each minute. */
		now: Date
		/** Edit a goal (by id) in the Goals tab, from its bar. */
		oneditgoal: (goalId: string) => void
		/** A task whose row to bring in sight and highlight, by name. */
		focusTask: string | null
		onfocused: () => void
	}

	const {
		plugin,
		log,
		overnight,
		otherDay,
		past,
		tracked,
		issues,
		now,
		oneditgoal,
		focusTask,
		onfocused,
	}: Props = $props()

	const motion = rowMotion()
	$effect.pre(() => {
		motion.show(log?.file.path ?? null)
	})

	/**
	 * Call before switching to another tab: the rows' transitions are global
	 * (they must play when a section opens or closes), so removing the tab
	 * would otherwise play them too and keep it on screen meanwhile.
	 */
	export function leave() {
		motion.stop()
	}

	const tagMappings = $derived(plugin.liveSettings.current.tagMappings)
	const metricSettings = $derived(plugin.liveSettings.current.metricSettings)
	const weekStart = $derived(plugin.liveSettings.current.firstDayOfWeek)
	/** Bumped when any note changes, or the index is built: bars of period goals read the other notes. */
	let notesVersion = $state(0)
	const periods = $derived.by(() => {
		void notesVersion
		return {
			...periodRules({ firstDayOfWeek: weekStart, metricSettings }),
			notes: plugin.vaultTasks.isReady ? plugin.vaultTasks.notes() : [],
		}
	})
	$effect(() => {
		if (log && hasPeriodGoals(log) && !plugin.vaultTasks.isReady) {
			void plugin.vaultTasks.ensureBuilt().then(() => notesVersion++)
		}
	})
	const goalBarChoices = $derived(plugin.liveSettings.current.goalBarChoices)

	const tasks = $derived(log?.tasks ?? [])
	const duplicate = $derived(findDuplicateTask(tasks))
	const layout = $derived(trackerLayout(tasks, past, log?.date ?? null))
	const trackedLog = $derived(tracked ? tracked.log : log)
	const trackedTasks = $derived(trackedLog?.tasks ?? [])
	const trackedRunning = $derived(
		tracked ? trackedTasks.filter(isRunning) : layout.running
	)
	/** Told where a clock can start from a note it does not go to. */
	const startsElsewhere = $derived(tracked ? "Runs in today's note" : null)
	// svelte-ignore state_referenced_locally -- deliberately only the initial value
	let barMode = $state<BarMode>({
		...INITIAL_BAR_MODE,
		...plugin.settings.trackerBarChoice,
	})
	function rememberBarChoice(choice: BarChoice) {
		plugin.settings.trackerBarChoice = choice
		void plugin.saveSettings()
	}
	const rowStarts = $derived(
		rowStart(barMode, startActions(trackedRunning, lastTaskEnd(trackedTasks)))
	)
	const paused = $derived(pausedByInterruption(tasks))
	const interruptionActive = $derived(
		trackedRunning.some((task) => task.name === INTERRUPTION_TASK)
	)
	const unavailable = $derived(
		dayButtons(trackedTasks, trackedLog?.dayStart ?? null, past)
	)
	function interruptionHint() {
		if (unavailable.interruption) return [unavailable.interruption]
		return [
			interruptionActive
				? 'End it: say what interrupted you, its time goes there, and the paused tasks resume'
				: 'Say when it started: the running tasks pause there, and the time counts until you say what interrupted you',
			controlHint(plugin, 'interruption'),
		]
	}
	function endDayHint() {
		if (unavailable.endDay) return [unavailable.endDay]
		return [
			'Set the end of day, stop the running clocks at it, tick the tasks with time and remove the ones without',
			controlHint(plugin, 'endDay'),
		]
	}

	// Every note change reloads the log: warn once per duplicate line, not
	// on each keystroke while the user is fixing it.
	let warnedDuplicate: string | null = null
	$effect(() => {
		const key =
			duplicate && log
				? `${log.file.path}:${duplicate.lineIndex}:${duplicate.name}`
				: null
		if (key === warnedDuplicate) return
		warnedDuplicate = key
		if (!duplicate) return
		const task = duplicate
		showActionNotice(describeDuplicateTask(task.name), [
			{ label: 'Go to task', run: () => reveal(task) },
		])
	})

	function runningClockStart(task: Task): Date | null {
		return task.clocks.find((clock) => clock.end === null)?.start ?? null
	}

	function editStart(task: Task, start: Date) {
		if (log) void changeStart(plugin, log.file, task.name, start)
	}

	function stopAt(task: Task, tick = false) {
		const start = runningClockStart(task)
		if (log && start) void setStop(plugin, log, task.name, start, past, tick)
	}

	/** The task whose tag editor is open, if any: one at a time. */
	let editingTags = $state<string | null>(null)
	const notePath = $derived(log?.file.path ?? null)
	$effect.pre(() => {
		void notePath
		editingTags = null
	})

	function toggleTagEditor(name: string) {
		editingTags = editingTags === name ? null : name
	}

	const tagSlots = new Map<string, HTMLElement>()
	function registerTagSlot(node: HTMLElement, name: string) {
		tagSlots.set(name, node)
		return {
			update(next: string) {
				tagSlots.delete(name)
				name = next
				tagSlots.set(name, node)
			},
			destroy() {
				if (tagSlots.get(name) === node) tagSlots.delete(name)
			},
		}
	}

	/** Closed from inside the editor: the focus goes back to its slot. */
	function closeTagEditor() {
		const name = editingTags
		editingTags = null
		if (name) tagSlots.get(name)?.focus()
	}

	/** The task shown from another tab, marked until the next press. */
	let highlighted = $state<string | null>(null)
	const rowElements = new Map<string, HTMLElement>()
	function registerRow(node: HTMLElement, name: string) {
		rowElements.set(name, node)
		return {
			destroy() {
				// Moving to another list, the task's new row is there already.
				if (rowElements.get(name) === node) rowElements.delete(name)
			},
		}
	}

	$effect(() => {
		if (focusTask === null) return
		const row = rowElements.get(focusTask)
		if (row) {
			highlighted = focusTask
			row.scrollIntoView({ block: 'center' })
		}
		onfocused()
	})

	function start(task: Task, mode: StartMode) {
		void startTask(plugin, taskChoice(task), mode)
	}

	const START_LABELS: Record<RowStart, (name: string) => string> = {
		start: (name) => `Start ${name}`,
		switch: (name) => `Switch to ${name}`,
		alongside: (name) => `Start ${name} alongside`,
		fromLastEnd: (name) => `Start ${name} from last task end`,
	}

	/** Starting at a typed time leaves the last task end out: the time says when. */
	const rowStartsAt = $derived(
		rowStarts === 'fromLastEnd' ? 'start' : rowStarts
	)

	function stop(names: string[], done: boolean) {
		void stopTasks(plugin, names, done)
	}

	function reveal(task: Task) {
		if (log) void openNoteAtLine(plugin, log.file.path, task.lineIndex)
	}

	// ----- reordering by dragging a name -----

	/** Movement before a press becomes a drag, so a click stays a click. */
	const DRAG_THRESHOLD_PX = 4

	type RowPress = {
		name: string
		/** The names of the dragged row's section, in order. */
		names: string[]
		list: HTMLElement
		row: HTMLElement
		/** The copy of the row following the pointer, once the drag is on. */
		ghost: HTMLElement | null
		/** Where in the row it was grabbed, so the ghost keeps that hold. */
		grabOffset: number
		pointerId: number
		x0: number
		y0: number
		touch: boolean
		/** Movement now drags: a mouse, or a finger after the long press. */
		armed: boolean
		timer: number
	}
	let rowPress: RowPress | null = null
	/** The row being dragged and where it would land, while a drag is on. */
	let rowDrag = $state<{ name: string; move: TaskMove | null } | null>(null)

	function onNamePointerDown(
		event: PointerEvent,
		name: string,
		names: string[]
	) {
		if (event.button !== 0 || !log) return
		editingTags = null
		const target = event.currentTarget
		const row = target instanceof HTMLElement ? target.closest('li') : null
		const list = row?.closest('ul')
		if (!row || !list) return
		const touch = event.pointerType === 'touch'
		const press: RowPress = {
			name,
			names,
			list,
			row,
			ghost: null,
			grabOffset: event.clientY - row.getBoundingClientRect().top,
			pointerId: event.pointerId,
			x0: event.clientX,
			y0: event.clientY,
			touch,
			armed: !touch,
			timer: 0,
		}
		if (touch) {
			press.timer = window.setTimeout(() => {
				press.armed = true
				rowDrag = { name, move: null }
				showGhost(press, press.y0)
				navigator.vibrate?.(15)
			}, LONG_PRESS_MS)
		}
		rowPress = press
	}

	function onRowPointerMove(event: PointerEvent) {
		const press = rowPress
		if (!press || event.pointerId !== press.pointerId) return
		if (!rowDrag) {
			const distance = Math.hypot(
				event.clientX - press.x0,
				event.clientY - press.y0
			)
			if (!press.armed) {
				if (distance > SCROLL_SLOP_PX) endRowPress()
				return
			}
			if (distance < DRAG_THRESHOLD_PX) return
		}
		showGhost(press, event.clientY)
		const middles = Array.from(press.list.children).map((row) => {
			const rect = row.getBoundingClientRect()
			return rect.top + rect.height / 2
		})
		rowDrag = {
			name: press.name,
			move: dropMove(press.names, press.name, dropSlot(middles, event.clientY)),
		}
	}

	function onRowPointerUp(event: PointerEvent) {
		const press = rowPress
		if (!press || event.pointerId !== press.pointerId) return
		const move = rowDrag?.move
		endRowPress()
		if (move && log) void moveTask(plugin, log.file, press.name, move)
	}

	function endRowPress() {
		if (rowPress) {
			window.clearTimeout(rowPress.timer)
			rowPress.ghost?.remove()
		}
		rowPress = null
		rowDrag = null
	}

	/**
	 * A copy of the row, made on the drag's first move, that follows the
	 * pointer up and down while the row itself stays in place, faded.
	 */
	function showGhost(press: RowPress, y: number) {
		if (!press.ghost) {
			const ghost = press.row.cloneNode(true)
			if (!(ghost instanceof HTMLElement)) return
			const rect = press.row.getBoundingClientRect()
			ghost.classList.remove('is-dragged', 'drop-before', 'drop-after')
			ghost.classList.add('task-time-tracker-drag-ghost')
			ghost.inert = true
			ghost.setAttribute('aria-hidden', 'true')
			ghost.setCssStyles({ left: `${rect.left}px`, width: `${rect.width}px` })
			press.row.ownerDocument.body.appendChild(ghost)
			press.ghost = ghost
		}
		press.ghost.setCssStyles({ top: `${y - press.grabOffset}px` })
	}

	function onRowTouchMove(event: TouchEvent) {
		// Once a finger holds a name, its moves drag instead of scrolling.
		if (rowPress?.touch && rowPress.armed && event.cancelable) {
			event.preventDefault()
		}
	}

	/** A held finger would otherwise also open the system's long-press menu. */
	function onRowContextMenu(event: MouseEvent) {
		if (rowPress?.touch) event.preventDefault()
	}

	function onRowKeyUp(event: KeyboardEvent) {
		if (event.key === 'Escape' && rowDrag) endRowPress()
	}

	function dropSide(task: Task): 'before' | 'after' | null {
		const move = rowDrag?.move
		return move && typeof move === 'object' && move.next === task.name
			? move.side
			: null
	}

	// ----- row menu -----

	type MenuGroup = 'track' | 'move' | 'task'

	const ROW_ITEMS: Record<
		RowAction,
		{ title: string; icon: string; group: MenuGroup; control?: ViewControl }
	> = {
		'switch-to': {
			title: 'Switch to this task',
			icon: startIcon('switch'),
			group: 'track',
			control: 'switch',
		},
		'start-alongside': {
			title: 'Start alongside',
			icon: startIcon('alongside'),
			group: 'track',
			control: 'alongside',
		},
		'start-now': {
			title: 'Start now',
			icon: startIcon('start'),
			group: 'track',
			control: 'start',
		},
		'stop-from-last-end': {
			title: 'Stop task at last task end',
			icon: 'step-forward',
			group: 'track',
			control: 'fromLastEnd',
		},
		'change-start': {
			title: 'Change clock start time',
			icon: START_AT_ICON,
			group: 'track',
		},
		'migrate-clock': {
			title: 'Migrate clock to another task',
			icon: 'move',
			group: 'track',
			control: 'migrateClock',
		},
		'start-from-last-end': {
			title: 'Start from last task end',
			icon: 'step-forward',
			group: 'track',
			control: 'fromLastEnd',
		},
		'move-up': { title: 'Move up', icon: 'arrow-up', group: 'move' },
		'move-down': { title: 'Move down', icon: 'arrow-down', group: 'move' },
		'move-to-bottom': {
			title: 'Move to the bottom',
			icon: 'arrow-down-to-line',
			group: 'move',
		},
		'move-to-top': {
			title: 'Move to the top',
			icon: 'arrow-up-to-line',
			group: 'move',
		},
		'add-note': {
			title: 'Add note',
			icon: NOTE_FIELD_ICON,
			group: 'task',
		},
		'edit-note': {
			title: 'Edit note',
			icon: NOTE_FIELD_ICON,
			group: 'task',
		},
		'show-task': {
			title: 'Show task in note',
			icon: 'file-text',
			group: 'task',
		},
		'show-in-manager': {
			title: 'Show in task manager',
			icon: 'list-todo',
			group: 'task',
		},
		'delete-clock': {
			title: 'Delete clock',
			icon: 'trash-2',
			group: 'task',
		},
		'delete-task': {
			title: 'Delete task',
			icon: 'trash-2',
			group: 'task',
		},
	}

	function openRowMenu(event: MouseEvent, task: Task) {
		const menu = new Menu()
		let group: MenuGroup | null = null
		// Like a past day, a clock left running is only stopped at a time of day.
		const starts = past || layout.ongoing.includes(task) ? null : rowStarts
		for (const action of rowActions(task, tasks, starts)) {
			const item = ROW_ITEMS[action]
			if (group && item.group !== group) menu.addSeparator()
			group = item.group
			menu.addItem((menuItem) =>
				menuItem
					.setTitle(titleWithShortcut(plugin, item.title, item.control))
					.setIcon(item.icon)
					.setWarning(action.startsWith('delete-'))
					.onClick(() => runRowAction(action, task))
			)
		}
		// Under the button, whether opened by a click or the keyboard.
		const rect =
			event.currentTarget instanceof HTMLElement
				? event.currentTarget.getBoundingClientRect()
				: { left: event.clientX, bottom: event.clientY }
		menu.showAtPosition({ x: rect.left, y: rect.bottom })
	}

	function runRowAction(action: RowAction, task: Task) {
		if (!log) return
		const { file } = log
		const name = task.name
		const clockStart = runningClockStart(task)
		switch (action) {
			case 'switch-to':
				return start(task, 'switch')
			case 'start-alongside':
				return start(task, 'alongside')
			case 'start-now':
				return start(task, 'start')
			case 'stop-from-last-end':
				return void stopFromLastEnd(plugin, name)
			case 'change-start':
				if (clockStart) editStart(task, clockStart)
				return
			case 'migrate-clock':
				return void migrateClock(plugin, name)
			case 'start-from-last-end':
				return start(task, 'fromLastEnd')
			case 'move-up':
				return void moveTask(plugin, file, name, 'up')
			case 'move-down':
				return void moveTask(plugin, file, name, 'down')
			case 'move-to-bottom':
				return void moveTask(plugin, file, name, 'bottom')
			case 'move-to-top':
				return void moveTask(plugin, file, name, 'top')
			case 'add-note':
			case 'edit-note':
				return void editTaskNote(plugin, file, name, { notice: false })
			case 'show-task':
				return reveal(task)
			case 'delete-clock':
				if (clockStart) {
					const key = { taskName: name, start: clockStart, end: null }
					void deleteClockLine(plugin, file, key)
				}
				return
			case 'show-in-manager':
				return openTaskManager(plugin, name)
			case 'delete-task':
				return void deleteTaskFromNote(plugin, file, name)
		}
	}

	const unhighlight = () => (highlighted = null)

	onMount(() => {
		window.addEventListener('pointerdown', unhighlight)
		window.addEventListener('pointermove', onRowPointerMove)
		window.addEventListener('pointerup', onRowPointerUp)
		window.addEventListener('pointercancel', endRowPress)
		window.addEventListener('keyup', onRowKeyUp)
		window.addEventListener('contextmenu', onRowContextMenu)
		// Not through Svelte attributes: those make touchmove passive.
		window.addEventListener('touchmove', onRowTouchMove, { passive: false })
		const stopNotes = plugin.dailyLogs.viewUpdates.onChange(
			() => notesVersion++
		)
		return () => {
			stopNotes()
			window.removeEventListener('pointerdown', unhighlight)
			window.removeEventListener('pointermove', onRowPointerMove)
			window.removeEventListener('pointerup', onRowPointerUp)
			window.removeEventListener('pointercancel', endRowPress)
			window.removeEventListener('keyup', onRowKeyUp)
			window.removeEventListener('contextmenu', onRowContextMenu)
			window.removeEventListener('touchmove', onRowTouchMove)
			endRowPress()
		}
	})
</script>

{#snippet taskName(task: Task, section?: Task[])}
	<span
		class="task-name"
		class:is-draggable={section !== undefined}
		onpointerdown={section
			? (event) =>
					onNamePointerDown(
						event,
						task.name,
						section.map((other) => other.name)
					)
			: undefined}
	>
		{task.name}
	</span>
{/snippet}

{#snippet issueButton(task: Task)}
	{#if log}
		<IssueButton
			name={task.name}
			issues={taskIssuesInNote(issues, task.name, log.file.path)}
			opens="the task manager"
			onclick={() => openTaskManager(plugin, task.name)}
		/>
	{/if}
{/snippet}

{#snippet noteButton(task: Task)}
	{@const text = noteFieldText(task)}
	{#if log && text !== null}
		{@const file = log.file}
		{@const label = `Edit note on ${task.name}`}
		<MarkerButton
			iconId={NOTE_FIELD_ICON}
			{label}
			color="var(--text-accent)"
			hint={() => [
				[{ text: label, accent: true }],
				...noteTooltipLines(text).map((line) => [
					{ text: line, italic: true, clamp: true },
				]),
			]}
			onclick={() =>
				void editTaskNote(plugin, file, task.name, { notice: false })}
		/>
	{/if}
{/snippet}

{#snippet tags(task: Task)}
	{@const slot = tagSlot(task.tags, tagMappings, iconAvailable)}
	{@const open = editingTags === task.name}
	<button
		class="tag-slot"
		class:is-untagged={!slot.tagged}
		class:is-open={open}
		style:--tag-color={slot.color}
		use:instantTooltip
		aria-label={slot.label}
		aria-expanded={open}
		use:registerTagSlot={task.name}
		onclick={() => toggleTagEditor(task.name)}
	>
		{#if slot.icon === null}
			<span class="tag-hash" aria-hidden="true" use:icon={'hash'}></span>
		{:else}
			<span class="tag-icon">
				<span class="tag-glyph" aria-hidden="true" use:icon={slot.icon}></span>
				{#if slot.badge > 0}
					<span class="tag-badge" aria-hidden="true">+{slot.badge}</span>
				{/if}
			</span>
		{/if}
	</button>
{/snippet}

{#snippet bars(task: Task)}
	{#if task.goals.length > 0 && log}
		{@const context = { ...periods, date: log.date }}
		<GoalBars
			cards={goalCards([task], now, isDayOver(log, now), context)}
			{tasks}
			periods={context}
			{now}
			{metricSettings}
			choices={goalBarChoices}
			onrecord={(taskName, goal) =>
				void recordGoalResult(plugin, log.file, taskName, goal, {
					notice: false,
				})}
			onedit={oneditgoal}
		/>
	{/if}
{/snippet}

{#snippet tagEditor(task: Task)}
	{#if log && editingTags === task.name}
		<TagEditor
			{plugin}
			file={log.file}
			{task}
			noteTasks={tasks}
			onclose={closeTagEditor}
		/>
	{/if}
{/snippet}

{#snippet elapsedTime(task: Task)}
	{@const start = runningClockStart(task)}
	{#if start}
		{@const interruption = task.name === INTERRUPTION_TASK}
		<button
			class="elapsed"
			use:instantTooltip={() => [
				`${describeClockStart(start, now)} · ${formatHoursMinutes(taskMinutes(task, now))} today`,
				interruption
					? 'Click to set how long the interruption lasted'
					: 'Click to set how long the clock lasted',
				interruption ? null : controlHint(plugin, 'setDuration'),
			]}
			aria-label={interruption
				? 'Set duration of the interruption'
				: `Set clock duration of ${task.name}`}
			onclick={() =>
				void (interruption
					? setInterruptionDuration(plugin)
					: setDuration(plugin, task.name))}
		>
			{describeElapsed(start, now)}
		</button>
	{/if}
{/snippet}

{#snippet moreButton(task: Task)}
	<button
		class="row-button"
		use:instantTooltip
		aria-label={`More actions for ${task.name}`}
		use:icon={'more-horizontal'}
		onclick={(event) => openRowMenu(event, task)}
	></button>
{/snippet}

{#snippet idleActions(task: Task)}
	<span class="row-actions">
		{#if past}
			<button
				class="row-button"
				use:instantTooltip={() => ['Set its start and end times']}
				aria-label={`Add a clock to ${task.name}`}
				use:icon={SET_CLOCK_ICON}
				onclick={() => {
					if (log) void setClock(plugin, log, task)
				}}
			></button>
			{@render moreButton(task)}
		{:else}
			<button
				class="row-button"
				use:instantTooltip={() => [
					startsElsewhere,
					controlHint(plugin, rowStarts),
				]}
				aria-label={START_LABELS[rowStarts](task.name)}
				use:icon={startIcon(rowStarts)}
				onclick={() => start(task, rowStarts)}
			></button>
			<button
				class="row-button"
				use:instantTooltip={() => [
					startsElsewhere,
					controlHint(
						plugin,
						rowStartsAt === 'switch' ? 'switchAt' : 'startAt'
					),
				]}
				aria-label={`${START_LABELS[rowStartsAt](task.name)} at…`}
				use:icon={START_AT_ICON}
				onclick={() => void startTaskAt(plugin, taskChoice(task), rowStartsAt)}
			></button>
			{@render moreButton(task)}
		{/if}
	</span>
{/snippet}

<!--
	A running task's checkbox stops it as it ticks it (Done); one left running
	asks for the time of day first, as its stop button does. Unticking a task
	that is still running only unticks it: its clock keeps running.
-->
{#snippet checkbox(task: Task, kind: 'idle' | 'running' | 'ongoing' = 'idle')}
	{@const finishes = kind !== 'idle' && !task.ticked}
	{@const stopsNow = kind === 'running' && finishes}
	<input
		type="checkbox"
		class="task-list-item-checkbox"
		use:instantTooltip={stopsNow
			? () => [controlHint(plugin, 'done')]
			: kind === 'ongoing' && finishes
				? () => ['Stop it at a time of day and tick it']
				: undefined}
		aria-label={stopsNow
			? `Done: stop and tick ${task.name}`
			: finishes
				? `Done: stop ${task.name} at… and tick it`
				: task.ticked
					? `Mark ${task.name} not done`
					: `Mark ${task.name} done`}
		checked={task.ticked}
		onchange={(event) => {
			if (stopsNow) return stop([task.name], true)
			if (!finishes) return void setTaskTicked(plugin, task.name, !task.ticked)
			// Ticked only once the stop is written: dismissing the prompt keeps it unticked.
			event.currentTarget.checked = false
			stopAt(task, true)
		}}
	/>
{/snippet}

{#if overnight}
	{@const earlier = overnight.log}
	<section class="overnight" aria-labelledby="overnight-title">
		<h2 id="overnight-title" class="overnight-title">
			Still running from {describeDay(earlier.date, now)}
		</h2>
		<ul class="overnight-clocks">
			{#each overnight.clocks as clock (`${clock.taskName} ${clock.start.valueOf()}`)}
				<li class="overnight-clock">
					<span class="overnight-what">
						<span class="overnight-name">{clock.taskName}</span>
						<span class="muted">since {formatTimeOfDay(clock.start)}</span>
					</span>
					<span class="overnight-actions">
						{#if clock.dayEnd}
							{@const dayEnd = clock.dayEnd}
							<button
								class="mod-cta"
								onclick={() =>
									void stopOvernightClock(plugin, earlier, clock, dayEnd)}
							>
								Stop at {formatTimeOfDay(dayEnd)}
							</button>
						{/if}
						<button
							onclick={() => void promptOvernightStop(plugin, earlier, clock)}
						>
							Stop at…
						</button>
					</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<div class="doing">
	<TaskBar
		{plugin}
		{tasks}
		bind:mode={barMode}
		onchoose={rememberBarChoice}
		planOnly={past}
		onplan={past && log
			? (choice) => void setClock(plugin, log, choice)
			: undefined}
		placeholders={tracked
			? {
					start: 'Start a task today…',
					switch: 'Switch today to…',
					alongside: 'Start alongside today…',
					fromLastEnd: 'Start from last task end today…',
					plan: `Plan a task for ${otherDay}`,
				}
			: otherDay
				? {
						start: `Add a task to ${otherDay}`,
						switch: `Add a task to ${otherDay}`,
						alongside: `Add a task running alongside to ${otherDay}`,
						fromLastEnd: `Add a task to ${otherDay}`,
						// A day that is over is not planned: a task added there
						// comes with its clock.
						plan: past
							? `Add a task to ${otherDay}`
							: `Plan a task for ${otherDay}`,
					}
				: {
						start: 'Start a task…',
						switch: 'Switch to…',
						alongside: 'Start alongside…',
						fromLastEnd: 'Start from last task end…',
						plan: 'Plan a task…',
					}}
		noteHeading={noteDayHeading(log?.date ?? now, now)}
	/>
	<div class="buttons">
		{#if !past}
			<button
				class="interruption-button"
				class:is-active={interruptionActive}
				disabled={unavailable.interruption !== null}
				use:instantTooltip={interruptionHint}
				onclick={() =>
					void (interruptionActive
						? endInterruption(plugin)
						: startInterruption(plugin))}
			>
				<span class="button-content">
					<span class="button-icon" use:icon={'pause'}></span>
					{interruptionActive ? 'End interruption' : 'I got interrupted'}
				</span>
			</button>
		{/if}
		<button
			disabled={unavailable.endDay !== null}
			use:instantTooltip={endDayHint}
			onclick={() => void endDay(plugin, { fromTab: true })}
		>
			<span class="button-content">
				<span class="button-icon" use:icon={'sunset'}></span>
				End day
			</span>
		</button>
	</div>
</div>

{#if duplicate}
	{@const task = duplicate}
	<div class="duplicate" role="alert">
		<p>
			<strong>{task.name}</strong> is listed twice in this note. Merge the two lines
			or rename one to track it again.
		</p>
		<button class="mod-cta" onclick={() => reveal(task)}>Go to task</button>
	</div>
{:else if layout.running.length > 0}
	{@const several = layout.running.length > 1}
	<section
		class="section"
		aria-labelledby="now-title"
		transition:motion.section|global
	>
		<h2 id="now-title" class="section-title">
			Now
			{#if several}
				<span class="muted">· {layout.running.length} running</span>
				<button
					class="link-button"
					onclick={() =>
						stop(
							layout.running.map((task) => task.name),
							false
						)}
				>
					Stop all
				</button>
			{/if}
		</h2>
		<ul class="rows">
			{#each layout.running as task (task.name)}
				<li
					class="row running"
					class:has-tag-editor={editingTags === task.name}
					class:is-highlighted={highlighted === task.name}
					aria-current={highlighted === task.name ? 'true' : undefined}
					use:registerRow={task.name}
					class:interruption={task.name === INTERRUPTION_TASK}
					in:motion.receive|global={{ key: task.name }}
					out:motion.send|global={{ key: task.name }}
					animate:motion.slide
				>
					{#if task.name === INTERRUPTION_TASK}
						<span class="row-icon" use:icon={'pause'}></span>
						<span
							class="task-name interruption-name"
							use:instantTooltip={() => [
								paused.length > 0
									? `Paused: ${paused.map((task) => task.name).join(', ')}. They resume when you end the interruption.`
									: null,
							]}
						>
							Interruption
						</span>
						{@render issueButton(task)}
						{@render elapsedTime(task)}
						<span class="row-actions">
							<button
								class="row-button"
								aria-label="End interruption"
								use:instantTooltip={() => [controlHint(plugin, 'interruption')]}
								use:icon={'square'}
								onclick={() => void endInterruption(plugin)}
							></button>
							<button
								class="row-button"
								aria-label="End interruption at…"
								use:instantTooltip
								use:icon={STOP_AT_ICON}
								onclick={() => void setInterruptionStop(plugin)}
							></button>
							{@render moreButton(task)}
						</span>
					{:else}
						{@render checkbox(task, 'running')}
						{@render tags(task)}
						{@render taskName(task)}
						{@render issueButton(task)}
						{@render noteButton(task)}
						{@render elapsedTime(task)}
						<span class="row-actions">
							<button
								class="row-button"
								aria-label={`Stop ${task.name}`}
								use:instantTooltip={() => [controlHint(plugin, 'stop')]}
								use:icon={'square'}
								onclick={() => stop([task.name], false)}
							></button>
							<button
								class="row-button"
								aria-label={`Stop ${task.name} at…`}
								use:instantTooltip={() => [controlHint(plugin, 'stopAt')]}
								use:icon={STOP_AT_ICON}
								onclick={() => stopAt(task)}
							></button>
							{@render moreButton(task)}
						</span>
						{@render tagEditor(task)}
						{@render bars(task)}
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if !duplicate && layout.ongoing.length > 0}
	<section
		class="section"
		aria-labelledby="ongoing-title"
		transition:motion.section|global
	>
		<h2 id="ongoing-title" class="section-title">Still running</h2>
		<ul class="rows">
			{#each layout.ongoing as task (task.name)}
				{@const since = runningClockStart(task)}
				<li
					class="row"
					class:has-tag-editor={editingTags === task.name}
					class:is-highlighted={highlighted === task.name}
					aria-current={highlighted === task.name ? 'true' : undefined}
					use:registerRow={task.name}
					in:motion.receive|global={{ key: task.name }}
					out:motion.send|global={{ key: task.name }}
					animate:motion.slide
				>
					{#if task.name !== INTERRUPTION_TASK}
						{@render checkbox(task, 'ongoing')}
					{/if}
					{@render tags(task)}
					{@render taskName(task)}
					{@render issueButton(task)}
					{@render noteButton(task)}
					{#if since}
						<span class="muted total">since {formatTimeOfDay(since)}</span>
					{/if}
					<span class="row-actions">
						<button
							class="row-button"
							aria-label={`Stop ${task.name}`}
							use:instantTooltip={() => ['Stop it at a time of day']}
							use:icon={'square'}
							onclick={() => stopAt(task)}
						></button>
						{@render moreButton(task)}
					</span>
					{@render tagEditor(task)}
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if duplicate}
	<!-- The rows are keyed by name: listing a duplicate would crash. -->
{:else if layout.open.length > 0 || layout.done.length > 0}
	{#if layout.open.length > 0}
		<section
			class="section"
			aria-labelledby="plan-title"
			transition:motion.section|global
		>
			<h2 id="plan-title" class="section-title">
				{otherDay ? `Plan for ${otherDay}` : "Today's plan"}
			</h2>
			<ul class="rows">
				{#each layout.open as task (task.name)}
					{@const minutes = taskMinutes(task, now)}
					<li
						class="row"
						class:has-tag-editor={editingTags === task.name}
						class:is-highlighted={highlighted === task.name}
						aria-current={highlighted === task.name ? 'true' : undefined}
						use:registerRow={task.name}
						class:is-dragged={rowDrag?.name === task.name}
						class:drop-before={dropSide(task) === 'before'}
						class:drop-after={dropSide(task) === 'after'}
						in:motion.receive|global={{ key: task.name }}
						out:motion.send|global={{ key: task.name }}
						animate:motion.slide
					>
						{@render checkbox(task)}
						{@render tags(task)}
						{@render taskName(task, layout.open)}
						{@render issueButton(task)}
						{@render noteButton(task)}
						{#if paused.includes(task)}
							<span class="paused-label">paused</span>
						{/if}
						{#if minutes > 0}
							<span class="muted total">{formatHoursMinutes(minutes)}</span>
						{/if}
						{@render idleActions(task)}
						{@render tagEditor(task)}
						{@render bars(task)}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
	{#if layout.done.length > 0}
		<section
			class="section"
			aria-labelledby="done-title"
			transition:motion.section|global
		>
			<h2 id="done-title" class="section-title">Done</h2>
			<ul class="rows">
				{#each layout.done as task (task.name)}
					{@const minutes = taskMinutes(task, now)}
					<li
						class="row is-done"
						class:has-tag-editor={editingTags === task.name}
						class:is-highlighted={highlighted === task.name}
						aria-current={highlighted === task.name ? 'true' : undefined}
						use:registerRow={task.name}
						class:is-dragged={rowDrag?.name === task.name}
						class:drop-before={dropSide(task) === 'before'}
						class:drop-after={dropSide(task) === 'after'}
						in:motion.receive|global={{ key: task.name }}
						out:motion.send|global={{ key: task.name }}
						animate:motion.slide
					>
						{@render checkbox(task)}
						{@render tags(task)}
						{@render taskName(task, layout.done)}
						{@render issueButton(task)}
						{@render noteButton(task)}
						{#if minutes > 0}
							<span class="muted total">{formatHoursMinutes(minutes)}</span>
						{/if}
						{@render idleActions(task)}
						{@render tagEditor(task)}
						{@render bars(task)}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
{:else if layout.running.length === 0 && layout.ongoing.length === 0}
	<div class="empty">
		<p class="empty-title">Nothing tracked yet</p>
		<p>
			{past
				? 'Add the tasks of that day, then set their clocks.'
				: "Type what you're working on and press Start."}
		</p>
		<p>
			Tasks are saved as <code>- [ ]</code> lines in the note, so you can also write
			your plan there.
		</p>
	</div>
{/if}

<style>
	.muted {
		color: var(--text-muted);
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5em;
	}

	.buttons button {
		display: inline-flex;
		align-items: center;
	}

	.button-content {
		display: inline-flex;
		align-items: baseline;
		gap: 0.35em;
	}

	/* Centering the boxes leaves the icon off by a font-dependent amount,
	   as in the bar's field: the icon's bottom sits on the text baseline,
	   then moves so the glyph's middle meets the middle of the capitals.
	   The negative margin keeps it from taking more height than the
	   capitals, which would push the label down. */
	.button-icon {
		display: inline-flex;
		margin-top: calc(1cap - var(--icon-size));
		translate: 0 calc(50% - 0.5cap);
	}

	.doing {
		display: flex;
		flex-direction: column;
		gap: 0.6em;
		margin-bottom: 1.2em;
	}

	/* Obsidian's own button hover barely shifts the background (white to
	   #fafafa in the light theme). An overlay darkens or lightens whatever
	   background the theme gives the button. */
	@media (hover: hover) {
		.buttons button:hover:enabled {
			cursor: pointer;
			background-image: linear-gradient(
				var(--background-modifier-hover),
				var(--background-modifier-hover)
			);
		}
	}

	.interruption-button.is-active {
		color: var(--color-orange);
		box-shadow: inset 0 0 0 1px var(--color-orange);
	}

	.section {
		margin-bottom: 1.2em;
	}

	.section-title {
		display: flex;
		align-items: center;
		gap: 0.4em;
		margin: 0 0 0.5em;
		font-size: var(--font-ui-smaller);
		font-weight: var(--font-semibold);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-muted);
	}

	.link-button {
		all: unset;
		cursor: pointer;
		margin-left: auto;
		text-transform: none;
		letter-spacing: normal;
		color: var(--text-accent);
	}

	.elapsed {
		all: unset;
		cursor: pointer;
		font-weight: var(--font-semibold);
		font-variant-numeric: tabular-nums;
		text-decoration: underline dotted var(--text-faint);
		text-underline-offset: 4px;
	}

	.elapsed:hover {
		text-decoration-color: var(--text-muted);
	}

	.elapsed:focus-visible,
	.link-button:focus-visible,
	.row-button:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	/*
	 * Running rows keep the plan rows' height, set apart by a background
	 * that reaches past the column: the negative margin cancels the padding,
	 * so the checkbox and the ⋯ button line up with the plan rows'.
	 */
	.row.running {
		--running-inset-start: 0.6em;
		--running-inset-end: 0.25em;
		padding: 0 var(--running-inset-end) 0 var(--running-inset-start);
		margin-inline: calc(-1 * var(--running-inset-start))
			calc(-1 * var(--running-inset-end));
		border-radius: var(--radius-s);
		background: var(--background-secondary);
	}

	.row.running + .row.running {
		margin-top: 2px;
	}

	/* Accent and weight mark a running task, here and in the pickers. */
	.row.running .task-name {
		font-weight: var(--font-semibold);
		color: var(--text-accent);
	}

	.row.interruption {
		background: rgba(var(--color-orange-rgb), 0.12);
	}

	.row-icon {
		display: inline-flex;
		color: var(--color-orange);
	}

	.interruption-name {
		cursor: default;
		color: var(--color-orange);
	}

	.overnight-name {
		font-weight: var(--font-semibold);
		color: var(--text-accent);
	}

	.overnight {
		margin-bottom: 1em;
		padding: 0.6em 0.75em;
		border: 1px solid var(--color-orange);
		border-radius: var(--radius-m);
	}

	.overnight-title {
		margin: 0 0 0.4em;
		font-size: var(--font-ui-small);
		font-weight: var(--font-semibold);
		color: var(--color-orange);
	}

	.overnight-clocks {
		display: flex;
		flex-direction: column;
		gap: 0.9em;
		list-style: none;
		margin: 0;
		padding: 0;
	}

	/* Name on the left, its buttons on the right; in a narrow pane they wrap
	   under the name, closer to it than to the next clock. */
	.overnight-clock {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.3em 0.75em;
	}

	.overnight-what {
		display: flex;
		align-items: baseline;
		gap: 0.5em;
		min-width: 0;
	}

	.overnight-actions {
		display: flex;
		gap: 0.5em;
	}

	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 0.6em;
		/* Dense with a mouse; finger-sized on mobile, below. */
		min-height: 32px;
	}

	.row .task-list-item-checkbox {
		margin: 0;
		flex: none;
	}

	.task-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.task-name.is-draggable {
		cursor: grab;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}

	/* Only while open, so the dragged row's copy keeps its fixed position. */
	.row.has-tag-editor {
		position: relative;
	}

	/* The pulse and the corners of a goal's card. */
	.row.is-highlighted {
		border-radius: 8px;
		animation: task-time-tracker-highlight 1s ease-out 2;
	}

	/* Nothing else tells which row it is: a still outline instead. */
	@media (prefers-reduced-motion: reduce) {
		.row.is-highlighted {
			animation: none;
			outline: 2px solid var(--interactive-accent);
			outline-offset: 2px;
		}
	}

	.row.is-dragged {
		opacity: 0.5;
	}

	.row.drop-before {
		box-shadow: inset 0 2px 0 var(--interactive-accent);
	}

	.row.drop-after {
		box-shadow: inset 0 -2px 0 var(--interactive-accent);
	}

	.is-done .task-name {
		color: var(--text-muted);
		text-decoration: line-through;
	}

	.total {
		font-size: var(--font-ui-smaller);
		font-variant-numeric: tabular-nums;
	}

	.paused-label {
		font-size: var(--font-ui-smaller);
		color: var(--color-orange);
	}

	/* The row's gap spaces the text; the buttons' own boxes already space
	   their icons. */
	.row-actions {
		display: flex;
		flex: none;
	}

	/* Wide enough for one icon, so names line up whatever the tags. */
	.tag-slot {
		all: unset;
		position: relative;
		cursor: pointer;
		flex: none;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 20px;
		height: 24px;
		border-radius: var(--radius-s);
		font-size: var(--font-ui-small);
	}

	.tag-slot:hover,
	.tag-slot.is-open {
		background: var(--background-modifier-hover);
	}

	.tag-slot:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	.tag-hash {
		display: inline-flex;
		color: var(--tag-color, inherit);
	}

	.tag-hash :global(svg) {
		width: 13px;
		height: 13px;
		stroke-width: 1.5;
	}

	/* Tagged without icons reads normal; untagged is only an offer. */
	.tag-slot.is-untagged {
		color: var(--text-muted);
	}

	/* The badge anchors to the glyph, not the slot: the slot grows to a
	   finger-sized target on mobile and would carry the badge away from it. */
	.tag-icon {
		position: relative;
		display: inline-flex;
		line-height: 1;
		color: var(--tag-color, var(--text-muted));
	}

	.tag-glyph {
		display: inline-flex;
	}

	.tag-glyph :global(svg) {
		width: 15px;
		height: 15px;
	}

	/* Over the icon's corner, so the slot keeps one icon's width. */
	.tag-badge {
		position: absolute;
		top: -8px;
		right: -7px;
		min-width: 12px;
		padding: 0 2px;
		border-radius: 6px;
		background: var(--background-modifier-border);
		color: var(--text-normal);
		font-size: 9px;
		font-weight: var(--font-semibold);
		line-height: 12px;
		text-align: center;
		pointer-events: none;
	}

	/* Thin with a mouse, finger-sized on mobile. */
	:global(body.is-mobile) .tag-slot {
		width: 36px;
		height: 36px;
	}

	.row-button {
		all: unset;
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: var(--radius-s);
		color: var(--text-muted);
	}

	:global(body.is-mobile) .row {
		min-height: 44px;
	}

	:global(body.is-mobile) .row-button {
		width: 36px;
		height: 36px;
	}

	.row-button:hover {
		background: var(--background-modifier-hover);
		color: var(--text-normal);
	}

	.duplicate {
		padding: 0.6em 0.75em;
		border: 1px solid rgba(var(--color-red-rgb), 0.5);
		border-radius: var(--radius-m);
		background: rgba(var(--color-red-rgb), 0.1);
	}

	.duplicate p {
		margin: 0 0 0.5em;
	}

	.empty {
		padding: 1em;
		border: 1px dashed var(--background-modifier-border);
		border-radius: var(--radius-m);
		color: var(--text-muted);
	}

	.empty p {
		margin: 0.3em 0;
	}

	.empty-title {
		font-weight: var(--font-semibold);
		color: var(--text-normal);
	}
</style>
