<script lang="ts">
	import {
		colorChoices,
		forGoals,
		mainTag,
		tagColor,
		tagColorTitle,
		taskColor,
		taskColorOrigin,
	} from 'core/model/chartColors'
	import { isReversed } from 'core/model/intervals'
	import { Menu, Platform } from 'obsidian'
	import { onMount, tick } from 'svelte'
	import {
		DAY_END_COMMAND,
		DAY_START_COMMAND,
		askPreviousDayEnd,
		promptFirstDayStart,
		runTimeCommand,
		writeDayTime,
	} from 'app/tracking/frontmatterTime'
	import { openNoteAtLine } from 'app/notes/noteNavigation'
	import {
		addClockLine,
		deleteClockLine,
		moveClockLine,
		copyClockLine,
		duplicateClockLine,
		retimeClockLine,
	} from './timelineEdits'
	import type { DailyLog } from 'core/notes/dailyLogs'
	import {
		clockIssues,
		issueLines,
		type IssuesByName,
	} from 'core/manage/vaultIssues'
	import type { TaskIssue } from 'core/index/issues'
	import type { DayMark } from 'core/tracking/dayBoundaries'
	import { dayEndFloor } from 'core/tracking/typedTime'
	import { tagIcon } from 'core/model/icons'
	import {
		anyBlockBetween,
		blockId,
		blockLabel,
		clampZoom,
		clickedTimes,
		clockActions,
		dragCopyTimes,
		dragDayMark,
		dragTimes,
		drawnTimes,
		fitRange,
		formatTimelineDay,
		formatTimeOfDay,
		gridLines,
		initialScrollTime,
		layoutBlocks,
		magnetsFor,
		nudgeTimes,
		outsideDayBlocks,
		rememberView,
		clocksEdge,
		emptySpaceActions,
		revealPlacement,
		sameTaskOverlaps,
		sameTimes,
		snapStepMinutes,
		timelineAxis,
		timelineBlocks,
		ZOOM_DEFAULT,
		ZOOM_MAX,
		ZOOM_MIN,
		type ClockAction,
		type DragEdge,
		type MarkBounds,
		type NoteView,
		type SnapOptions,
		type TimelineBlock,
		type BlockReveal,
		type TimelineReveal,
	} from 'core/tracking/timeline'
	import type {
		ClockKey,
		ClockTimes,
		FinishedClockTimes,
	} from 'core/model/types/tasks'
	import IssueButton from 'app/manage/IssueButton.svelte'
	import { openTaskManager } from 'app/manage/TaskManagerModal'
	import { setTagColors } from 'app/manage/tagActions'
	import { setTaskColors } from 'app/manage/taskActions'
	import { openColorMenu } from 'app/kit/colorMenu'
	import { icon, iconAvailable } from 'app/kit/icon'
	import { findScroller } from 'app/kit/scroller'
	import { TEST_IDS } from 'app/kit/testIds'
	import type TaskTimeTracker from 'main'

	type Props = {
		plugin: TaskTimeTracker
		log: DailyLog | null
		/** What the task manager flags, by task. */
		issues: IssuesByName
		loading: boolean
		/** The view's clock, ticking each minute. */
		now: Date
		/** A block to scroll and zoom to, and to mark. */
		reveal: TimelineReveal | null
		onrevealed: () => void
	}

	const { plugin, log, issues, loading, now, reveal, onrevealed }: Props =
		$props()

	const HOUR = 60 * 60 * 1000
	/** Movement before a press becomes a drag, so a click stays a click. */
	const DRAG_THRESHOLD_PX = 4
	/** Finger movement before the long press that means "scroll" instead. */
	const SCROLL_SLOP_PX = 8
	const LONG_PRESS_MS = 400
	const MAGNET_PX = 8
	const ZOOM_BUTTON_FACTOR = 1.5
	const NUDGE_SETTLE_MS = 600
	/** Shortest block that shows its ⋯ button (18 px and its 3 px inset); a tap opens the same menu. */
	const MORE_BUTTON_MIN_PX = 24
	/** Below this, the gap drawn inside a block would cover nearly all of its color. */
	const SLIVER_MAX_PX = 4
	const VIEW_SAVE_MS = 500

	/** Set for each note as it opens: its own saved zoom, else fitted to its day. */
	let zoom = $state(ZOOM_DEFAULT)
	/** Times shown for a block whose write is under way, until the note reloads. */
	let pending = $state<{ id: string; times: ClockTimes } | null>(null)
	/** Where the block being dragged would land. */
	let ghost = $state<{ id: string; times: ClockTimes } | null>(null)
	/** Where the copy of a block would land, shown until it is written. */
	let copyGhost = $state<{ id: string; times: FinishedClockTimes } | null>(null)
	/** A new clock drawn over empty space, shown until its task is picked. */
	let drawn = $state<FinishedClockTimes | null>(null)
	/** The clock a click would add where the mouse rests on empty space. */
	let clickSlot = $state<FinishedClockTimes | null>(null)
	/** The mouse over empty space, replayed when the canvas scrolls under it. */
	let hover: PointerEvent | null = null
	/** Where the start or end of day line being dragged would land. */
	let markGhost = $state<{ mark: DayMark; at: Date } | null>(null)
	/** A start or end of day being written, shown until the note reloads. */
	let markPending = $state<{ mark: DayMark; at: Date } | null>(null)
	/** The click ending a line's drag must not open its prompt. */
	let markDragged = false
	/** Block chosen by a long press on touch screens; its edges grow. */
	let selectedId = $state<string | null>(null)
	/** The block marked after being asked for, until the next press. */
	let revealed = $state.raw<BlockReveal | null>(null)

	let canvas = $state<HTMLElement>()
	let toolbar = $state<HTMLElement>()
	let scroller: HTMLElement | null = null
	let scrolledFor: string | null = null
	let focusAfterReload: string | null = null
	/** A zoom or scroll of a note, saved once it settles. */
	let unsavedView: { path: string; view: NoteView; timer: number } | null = null
	/** The note is being given its zoom and scroll: those are not the user's. */
	let placing = false
	/** Counts placements: only the latest one ends `placing`. */
	let placement = 0
	/** Where placing the note left the scroll; its scroll event is not the user's either. */
	let placedAt: number | null = null

	type PressTarget =
		| { kind: 'block'; block: TimelineBlock; edge: DragEdge }
		/** A block pressed with Alt held: it stays, and a copy is dragged. */
		| { kind: 'copy'; block: TimelineBlock }
		/**
		 * A press on empty space, drawing a new clock from `anchor`; released
		 * without moving, it adds a half-hour clock unless it only cleared
		 * the touch selection.
		 */
		| { kind: 'create'; anchor: Date; clickAdds: boolean }
		| { kind: 'mark'; mark: DayMark; at: Date }
	type Press = PressTarget & {
		pointerId: number
		x0: number
		y0: number
		/** The time under the pointer when pressed: drags are measured from it. */
		t0: Date
		/** The latest pointer state, replayed when the canvas scrolls under it. */
		last: PointerEvent
		touch: boolean
		/** Movement now drags: a mouse, or a finger after the long press. */
		armed: boolean
		longPressed: boolean
		active: boolean
		timer: number
	}
	let press: Press | null = null
	/** The task picker is open, or the dropped copy is being written. */
	let picking = false

	type Nudge = { id: string; key: ClockKey; times: ClockTimes; timer: number }
	let nudge: Nudge | null = null

	/**
	 * Two fingers zooming: the zoom and finger spread when they landed, and
	 * the hours into the canvas that lay between them then.
	 */
	type Pinch = { zoom: number; spread: number; anchor: number; frame: number }
	let pinch: Pinch | null = null

	const blocks = $derived(log ? timelineBlocks(log.tasks, now) : [])
	const shown = $derived(
		blocks.map((block) =>
			pending?.id === block.id
				? {
						...block,
						start: pending.times.start,
						end: pending.times.end ?? now,
					}
				: block
		)
	)
	const dayStart = $derived(shownMark('start', log?.dayStart ?? null))
	const dayEnd = $derived(shownMark('end', log?.dayEnd ?? null))
	const outsideDay = $derived(outsideDayBlocks(shown, dayStart, dayEnd))
	const layout = $derived(layoutBlocks(shown))
	const overlapping = $derived(sameTaskOverlaps(shown))
	const axis = $derived(
		log
			? timelineAxis(log.date, [
					...shown.flatMap((block) => [block.start, block.end]),
					...[log.dayStart, log.dayEnd].filter((date) => date !== null),
				])
			: null
	)
	/**
	 * Where a running clock counts as ending while edited. A running clock
	 * of an older note ends at the real now, far past its axis: edited as
	 * ending at the axis end, its end can be dragged back onto the day to
	 * finish it.
	 */
	const editLimit = $derived(axis && now > axis.end ? axis.end : now)
	const grid = $derived(axis ? gridLines(axis, zoom) : [])
	const labels = $derived(grid.filter((line) => line.labeled))
	/** The times at the top and bottom of the view, kept as it scrolls. */
	let visible = $state<{ from: Date; to: Date } | null>(null)
	let toolbarPx = $state(0)
	/** Where to ask for a first clock: the middle of a view showing none. */
	const emptyHintAt = $derived.by(() => {
		if (!axis || !visible || drawn || clickSlot || copyGhost) return null
		const from = Math.max(visible.from.valueOf(), axis.start.valueOf())
		const to = Math.min(visible.to.valueOf(), axis.end.valueOf())
		if (from >= to) return null
		if (anyBlockBetween(shown, visible.from, visible.to)) return null
		return new Date((from + to) / 2)
	})
	const EMPTY_HINT = Platform.isMobile
		? 'Tap to add a clock, or hold and drag to draw one'
		: 'Click to add a clock, or drag to draw one'

	const taskColors = $derived(plugin.liveSettings.current.taskColors)
	const tagMappings = $derived(plugin.liveSettings.current.tagMappings)

	// Only colors chosen in settings: the stats cycle assigns colors by rank of
	// time worked, so a block would change color while its clock is dragged.
	function tagsOf(taskName: string): string[] {
		return log?.tasks.find((task) => task.name === taskName)?.tags ?? []
	}

	function blockColor(taskName: string): string {
		const tags = tagsOf(taskName)
		return (
			taskColor(taskName, tags, taskColors, tagMappings) ??
			'var(--interactive-accent)'
		)
	}

	function shownMark(mark: DayMark, recorded: Date | null): Date | null {
		if (markGhost?.mark === mark) return markGhost.at
		if (markPending?.mark === mark) return markPending.at
		return recorded
	}

	function y(date: Date): number {
		return axis ? ((date.valueOf() - axis.start.valueOf()) / HOUR) * zoom : 0
	}

	function inAxis(date: Date) {
		return Boolean(axis && date >= axis.start && date <= axis.end)
	}

	function timesOf(block: TimelineBlock): ClockTimes {
		return pending?.id === block.id
			? pending.times
			: { start: block.key.start, end: block.key.end }
	}

	function keyOf(block: TimelineBlock): ClockKey {
		return { taskName: block.key.taskName, ...timesOf(block) }
	}

	/** Drawn in the block's text color: a tag's color would vanish on its block. */
	function iconOf(block: TimelineBlock): string | null {
		return tagIcon(block.tags, tagMappings, iconAvailable)?.id ?? null
	}

	function ariaLabel(block: TimelineBlock): string {
		const end = block.running ? 'now' : formatTimeOfDay(block.end)
		return `${block.key.taskName}, ${formatTimeOfDay(block.start)} to ${end}`
	}

	function tooltip(block: TimelineBlock): string {
		const { range, duration } = blockLabel(block)
		return [
			block.key.taskName,
			`${range} · ${duration}`,
			...issueLines(issuesOf(block)),
		].join('\n')
	}

	function issuesOf(block: TimelineBlock): TaskIssue[] {
		return log ? clockIssues(issues, block.key, log.file.path) : []
	}

	/** Position on the axis, pinned to its ends for times beyond them. */
	/** A share of the lanes' width, short of the strip kept free for drawing. */
	function lane(columns: number, of: number): string {
		return `calc((100% - var(--draw-space)) * ${columns / of})`
	}

	function yOnAxis(date: Date): number {
		return axis ? Math.min(Math.max(y(date), 0), y(axis.end)) : 0
	}

	/**
	 * A running clock of an older note ends far past the axis; only its
	 * start, the edge being edited, has to stay on it.
	 */
	function fitsInAxis(times: ClockTimes): boolean {
		if (!axis || times.start < axis.start) return false
		return times.end ? times.end <= axis.end : times.start <= axis.end
	}

	// ----- writing -----

	async function write(id: string, key: ClockKey, times: ClockTimes) {
		if (!log || sameTimes(key, times)) {
			if (pending?.id === id) pending = null
			return
		}
		pending = { id, times }
		const written = await retimeClockLine(plugin, log.file, key, times, {
			notify: false,
		})
		if (!written && pending?.id === id) pending = null
	}

	async function writeMark(mark: DayMark, at: Date) {
		if (!log) return
		const recorded = mark === 'start' ? log.dayStart : log.dayEnd
		if (recorded?.valueOf() === at.valueOf()) return
		markPending = { mark, at }
		const target = { date: log.date, path: log.file.path, file: log.file }
		const written = await writeDayTime(plugin, target, mark, at)
		// Not written: the line goes back to the recorded time.
		if (!written && markPending?.mark === mark) markPending = null
	}

	/**
	 * How far a line may go: the start of day never after the end, the end
	 * never before the start nor the clocks it closes, both on the axis.
	 */
	function markBounds(mark: DayMark): MarkBounds {
		if (!log || !axis) return { min: null, max: null }
		if (mark === 'start') {
			const max = log.dayEnd && log.dayEnd < axis.end ? log.dayEnd : axis.end
			return { min: axis.start, max }
		}
		const floor = dayEndFloor(log.tasks, log.dayStart)?.at
		return {
			min: floor && floor > axis.start ? floor : axis.start,
			max: axis.end,
		}
	}

	function openMarkPrompt(mark: DayMark) {
		if (markDragged) {
			markDragged = false
			return
		}
		void runTimeCommand(
			plugin,
			mark === 'start' ? DAY_START_COMMAND : DAY_END_COMMAND
		)
	}

	// ----- pointer -----

	function onMarkPointerDown(event: PointerEvent, mark: DayMark, at: Date) {
		if (event.button !== 0 || !log) return
		event.stopPropagation()
		flushNudge()
		markDragged = false
		startPress({ kind: 'mark', mark, at }, event, event.pointerType !== 'touch')
	}

	function onPointerDown(
		event: PointerEvent,
		block: TimelineBlock,
		edge: DragEdge
	) {
		if (event.button !== 0 || !log) return
		event.stopPropagation()
		flushNudge()
		const touch = event.pointerType === 'touch'
		// Alt counts as it is when pressing: held only later, it moves freely.
		startPress(
			edge === 'move' && event.altKey
				? { kind: 'copy', block }
				: { kind: 'block', block, edge },
			event,
			!touch || selectedId === block.id,
			() => (selectedId = block.id)
		)
	}

	/** A press on the empty lanes draws a new clock (on touch, after a long press). */
	function onLanesPointerDown(event: PointerEvent) {
		if (event.target !== event.currentTarget) return
		const clickAdds = selectedId === null
		selectedId = null
		clickSlot = null
		if (event.button !== 0 || !log || picking) return
		flushNudge()
		startPress(
			{ kind: 'create', anchor: timeAt(event.clientY), clickAdds },
			event,
			event.pointerType !== 'touch'
		)
	}

	function onLanesPointerMove(event: PointerEvent) {
		hover =
			event.pointerType === 'mouse' && event.target === event.currentTarget
				? event
				: null
		updateClickSlot()
	}

	function onLanesPointerLeave() {
		hover = null
		clickSlot = null
	}

	function updateClickSlot() {
		clickSlot =
			hover && log && !press && !picking && selectedId === null
				? clickedAt(timeAt(hover.clientY), hover)
				: null
	}

	/** The clock a click adds, within the timeline. */
	function clickedAt(at: Date, event: PointerEvent): FinishedClockTimes | null {
		if (!axis) return null
		const times = clickedTimes(at, snapOptions(event, ''), axis.end)
		return times && fitsInAxis(times) ? times : null
	}

	function startPress(
		target: PressTarget,
		event: PointerEvent,
		armed: boolean,
		onLongPress?: () => void
	) {
		if (pinch) return
		endPress()
		const current: Press = {
			...target,
			pointerId: event.pointerId,
			x0: event.clientX,
			y0: event.clientY,
			t0: timeAt(event.clientY),
			last: event,
			touch: event.pointerType === 'touch',
			armed,
			longPressed: false,
			active: false,
			timer: 0,
		}
		if (!armed) {
			current.timer = window.setTimeout(() => {
				current.armed = true
				current.longPressed = true
				onLongPress?.()
				navigator.vibrate?.(15)
			}, LONG_PRESS_MS)
		}
		press = current
	}

	/** The time at a vertical position on screen. */
	function timeAt(clientY: number): Date {
		const top = canvas?.getBoundingClientRect().top ?? 0
		const start = axis?.start.valueOf() ?? 0
		return new Date(start + ((clientY - top) / zoom) * HOUR)
	}

	function snapOptions(
		event: Pick<MouseEvent, 'altKey'>,
		draggedId: string,
		marks: (Date | null)[] = [log?.dayStart ?? null, log?.dayEnd ?? null]
	): SnapOptions {
		return {
			stepMinutes: snapStepMinutes(zoom),
			magnets: magnetsFor(shown, draggedId, [now, ...marks]),
			magnetMs: (MAGNET_PX / zoom) * HOUR,
			free: event.altKey,
			now: editLimit,
		}
	}

	function onPointerMove(event: PointerEvent) {
		const current = press
		if (!current || event.pointerId !== current.pointerId) return
		current.last = event
		if (!current.armed) {
			const moved = Math.hypot(
				event.clientX - current.x0,
				event.clientY - current.y0
			)
			if (moved > SCROLL_SLOP_PX) endPress()
			return
		}
		updateDrag(current)
	}

	/** Scrolling moves the canvas under a still pointer; the drag follows it. */
	function onScroll() {
		updateVisible()
		if (press?.armed) updateDrag(press)
		if (hover) updateClickSlot()
		if (!log || !scroller || placing || scrolledFor !== log.file.path) return
		if (placedAt !== null && Math.abs(scroller.scrollTop - placedAt) < 1) return
		placedAt = null
		saveViewSoon({ top: visibleTop() })
	}

	function updateDrag(current: Press) {
		const event = current.last
		// In time, not screen pixels, so scrolling or zooming mid-drag keeps
		// the dragged object under the pointer.
		const deltaMs = timeAt(event.clientY).valueOf() - current.t0.valueOf()
		if (!current.active) {
			if (Math.abs((deltaMs / HOUR) * zoom) < DRAG_THRESHOLD_PX) return
			current.active = true
		}
		if (current.kind === 'create') {
			if (!axis) return
			const times = drawnTimes(
				current.anchor,
				timeAt(event.clientY),
				snapOptions(event, ''),
				axis.end
			)
			if (times && fitsInAxis(times)) drawn = times
			return
		}
		if (current.kind === 'mark') {
			const other = current.mark === 'start' ? log?.dayEnd : log?.dayStart
			markGhost = {
				mark: current.mark,
				at: dragDayMark(
					current.at,
					deltaMs,
					markBounds(current.mark),
					snapOptions(event, '', [other ?? null])
				),
			}
			return
		}
		const { block } = current
		if (current.kind === 'copy') {
			// The original stays in place, so the copy sticks to its edges too.
			const times = dragCopyTimes(
				timesOf(block),
				deltaMs,
				snapOptions(event, '')
			)
			if (fitsInAxis(times)) copyGhost = { id: block.id, times }
			return
		}
		const times = dragTimes(
			timesOf(block),
			current.edge,
			deltaMs,
			snapOptions(event, block.id)
		)
		if (fitsInAxis(times)) ghost = { id: block.id, times }
	}

	function onPointerUp(event: PointerEvent) {
		const current = press
		if (!current || event.pointerId !== current.pointerId) return
		endPress()
		if (current.kind === 'create') {
			const times = current.active
				? drawn
				: current.clickAdds
					? clickedAt(current.anchor, event)
					: null
			if (times && fitsInAxis(times)) {
				drawn = times
				void pickTaskFor(times)
			} else {
				drawn = null
			}
			return
		}
		if (current.kind === 'mark') {
			const landed = markGhost
			markGhost = null
			if (current.active) markDragged = true
			if (current.active && landed) void writeMark(landed.mark, landed.at)
			return
		}
		if (current.kind === 'copy' && current.active) {
			if (copyGhost) void copyBlock(current.block, copyGhost.times)
			return
		}
		if (current.active) {
			const landed = ghost
			ghost = null
			if (landed) void write(landed.id, keyOf(current.block), landed.times)
		} else if (!current.longPressed) {
			openMenu(current.block, { x: event.clientX, y: event.clientY })
		}
	}

	/**
	 * Add a clock at `times`. The note's first clock starts its day as the
	 * tracker's does: it asks for the day before's missing end, then, on a
	 * day without a start, when the day started.
	 */
	async function pickTaskFor(times: FinishedClockTimes) {
		if (!log) return
		const { date, file, tasks, dayStart } = log
		const first = tasks.every((task) => task.clocks.length === 0)
		picking = true
		let added = false
		try {
			added = await addClockLine(plugin, file, times)
		} finally {
			picking = false
			drawn = null
		}
		if (!added || !first) return
		const target = { date, path: file.path, file }
		await askPreviousDayEnd(plugin, target)
		if (!dayStart) await promptFirstDayStart(plugin, target, times.start)
	}

	async function copyBlock(block: TimelineBlock, times: FinishedClockTimes) {
		if (!log) return
		picking = true
		try {
			await copyClockLine(
				plugin,
				log.file,
				{ ...keyOf(block), end: block.end },
				times
			)
		} finally {
			picking = false
			copyGhost = null
		}
	}

	function endPress() {
		if (press) window.clearTimeout(press.timer)
		press = null
	}

	function cancelDrag() {
		endPress()
		ghost = null
		markGhost = null
		if (picking) return
		drawn = null
		copyGhost = null
	}

	// ----- keyboard -----

	function onKeyDown(event: KeyboardEvent, block: TimelineBlock) {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault()
			flushNudge()
			openMenu(block, belowBlock(event.currentTarget))
			return
		}
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
		event.preventDefault()
		const edge: DragEdge = event.shiftKey
			? 'end'
			: event.altKey
				? 'start'
				: 'move'
		if (nudge && nudge.id !== block.id) flushNudge()
		const direction = event.key === 'ArrowUp' ? -1 : 1
		const base = nudge?.times ?? timesOf(block)
		const times = nudgeTimes(
			base,
			edge,
			direction,
			snapStepMinutes(zoom),
			editLimit
		)
		if (!fitsInAxis(times)) return
		nudge ??= { id: block.id, key: keyOf(block), times, timer: 0 }
		nudge.times = times
		pending = { id: block.id, times }
		window.clearTimeout(nudge.timer)
		nudge.timer = window.setTimeout(flushNudge, NUDGE_SETTLE_MS)
	}

	/** Write the arrow-key moves of a block once the keys settle. */
	function flushNudge() {
		const current = nudge
		if (!current) return
		nudge = null
		window.clearTimeout(current.timer)
		focusAfterReload = blockId(current.key.taskName, current.times.start)
		void write(current.id, current.key, current.times)
	}

	// ----- menu -----

	const ACTION_ITEMS: Record<ClockAction, { title: string; icon: string }> = {
		open: { title: 'Go to clock line', icon: 'file-text' },
		reopen: { title: 'Remove end time', icon: 'play' },
		duplicate: { title: 'Duplicate as…', icon: 'copy' },
		move: { title: 'Migrate to…', icon: 'move' },
		delete: { title: 'Delete clock line', icon: 'trash-2' },
	}

	function openMenu(block: TimelineBlock, position: { x: number; y: number }) {
		const menu = new Menu()
		for (const action of clockActions(block, blocks)) {
			const { title, icon } = ACTION_ITEMS[action]
			menu.addItem((item) =>
				item
					.setTitle(title)
					.setIcon(icon)
					.setWarning(action === 'delete')
					.onClick(() => runAction(action, block))
			)
		}
		menu.addSeparator()
		addTaskItems(menu, block.key.taskName, position)
		menu.showAtPosition(position)
	}

	function addTaskItems(
		menu: Menu,
		taskName: string,
		position: { x: number; y: number }
	) {
		// Also the way to the issues of a block too short for its warning button.
		menu.addItem((item) =>
			item
				.setTitle('Manage task')
				.setIcon('list-checks')
				.onClick(() => openTaskManager(plugin, taskName))
		)
		const tags = tagsOf(taskName)
		const origin = taskColorOrigin(taskName, tags, taskColors, tagMappings)
		menu.addItem((item) =>
			item
				.setTitle(`Color of ${taskName}…`)
				.setIcon('palette')
				.onClick(() =>
					openColorMenu(
						position,
						colorChoices(origin),
						(color) => void setTaskColors(plugin, [taskName], color)
					)
				)
		)
		const tag = mainTag(tags, tagMappings)
		if (tag === undefined) return
		menu.addItem((item) =>
			item
				.setTitle(tagColorTitle(tag, origin.own !== undefined))
				.setIcon('tags')
				.onClick(() =>
					openColorMenu(
						position,
						forGoals(colorChoices({ own: tagColor(tag, tagMappings) })),
						(color) => void setTagColors(plugin, [tag], color)
					)
				)
		)
	}

	function runAction(action: ClockAction, block: TimelineBlock) {
		if (!log) return
		const key = keyOf(block)
		switch (action) {
			case 'open':
				void openNoteAtLine(plugin, log.file.path, block.lineIndex)
				break
			case 'reopen':
				void write(block.id, key, { start: key.start, end: null })
				break
			case 'duplicate':
				void duplicate(block, { start: key.start, end: block.end })
				break
			case 'move':
				void moveClockLine(plugin, log.file, key)
				break
			case 'delete':
				void deleteClockLine(plugin, log.file, key)
				break
		}
	}

	async function duplicate(block: TimelineBlock, times: FinishedClockTimes) {
		if (!log) return
		const source = { ...keyOf(block), end: block.end }
		await duplicateClockLine(plugin, log.file, source, times)
	}

	/** Where a menu opened from the keyboard appears: under the block. */
	function belowBlock(target: EventTarget | null): { x: number; y: number } {
		const rect =
			target instanceof HTMLElement
				? target.getBoundingClientRect()
				: { left: 0, bottom: 0 }
		return { x: rect.left, y: rect.bottom }
	}

	function onMoreClick(event: MouseEvent, block: TimelineBlock) {
		event.stopPropagation()
		flushNudge()
		openMenu(block, belowBlock(event.currentTarget))
	}

	function onContextMenu(event: MouseEvent, block: TimelineBlock) {
		event.preventDefault()
		// A long press on a touch screen also fires this: it selects the block.
		if (press) return
		const fromKeyboard = event.clientX === 0 && event.clientY === 0
		openMenu(
			block,
			fromKeyboard
				? belowBlock(event.currentTarget)
				: { x: event.clientX, y: event.clientY }
		)
	}

	/**
	 * Right-click on empty space: add a clock, start or end the day there.
	 * On a touch screen a long press draws a clock instead, as it did.
	 */
	function onLanesContextMenu(event: MouseEvent) {
		if (event.target !== event.currentTarget) return
		event.preventDefault()
		if (press || !log || !axis || picking) return
		const actions = emptySpaceActions(
			timeAt(event.clientY),
			snapOptions(event, ''),
			axis.end,
			{
				start: { recorded: log.dayStart, bounds: markBounds('start') },
				end: { recorded: log.dayEnd, bounds: markBounds('end') },
			}
		)
		if (actions.length === 0) return
		const menu = new Menu()
		for (const action of actions) {
			menu.addItem((item) => {
				item.setTitle(action.label)
				if (action.kind === 'clock') {
					item.setIcon('plus').onClick(() => {
						drawn = action.times
						void pickTaskFor(action.times)
					})
				} else {
					item
						.setIcon(action.mark === 'start' ? 'sunrise' : 'sunset')
						.onClick(() => void writeMark(action.mark, action.at))
				}
			})
		}
		menu.showAtMouseEvent(event)
	}

	// ----- zoom and scroll -----

	function toolbarHeight() {
		return toolbar?.offsetHeight ?? 0
	}

	/** Scroll so that `date` sits a quarter down the visible timeline. */
	function scrollToTime(date: Date, fraction = 0.25) {
		if (!scroller || !canvas) return
		const visible = scroller.clientHeight - toolbarHeight()
		const canvasTop =
			canvas.getBoundingClientRect().top -
			scroller.getBoundingClientRect().top +
			scroller.scrollTop
		scroller.scrollTop =
			canvasTop + y(date) - toolbarHeight() - visible * fraction
	}

	/** Zoom keeping the time under `clientY` where it is on screen. */
	async function setZoom(next: number, clientY: number) {
		if (!canvas || clampZoom(next) === zoom) return
		await zoomKeeping(next, hoursAt(clientY), clientY)
	}

	function hoursAt(clientY: number): number {
		return canvas ? (clientY - canvas.getBoundingClientRect().top) / zoom : 0
	}

	/** Zoom to `next`, showing the time `hours` into the canvas at `clientY`. */
	async function zoomKeeping(next: number, hours: number, clientY: number) {
		if (!canvas || !scroller) return
		const clamped = clampZoom(next)
		if (clamped !== zoom) {
			zoom = clamped
			await tick()
		}
		// Set, not add: Chromium's scroll anchoring has already shifted
		// scrollTop during the re-layout, so an increment lands off target.
		const canvasTop =
			canvas.getBoundingClientRect().top -
			scroller.getBoundingClientRect().top +
			scroller.scrollTop
		scroller.scrollTop =
			canvasTop +
			hours * zoom -
			(clientY - scroller.getBoundingClientRect().top)
		saveViewSoon({ zoom, top: visibleTop() })
	}

	function zoomBy(factor: number) {
		if (!scroller) return
		const rect = scroller.getBoundingClientRect()
		const middle =
			rect.top + toolbarHeight() + (rect.height - toolbarHeight()) / 2
		void setZoom(zoom * factor, middle)
	}

	/** Zoom to the day; `remember` saves the zoom, as a chosen one. */
	async function fit(remember = true) {
		if (!log || !scroller) return
		const range = fitRange(log.dayStart, log.dayEnd, shown, now)
		if (!range || !axis) return
		const end = Math.min(range.end.valueOf(), axis.end.valueOf())
		const visible = scroller.clientHeight - toolbarHeight()
		const hoursShown = (end - range.start.valueOf()) / HOUR
		zoom = clampZoom(visible / hoursShown)
		await tick()
		scrollToTime(range.start, 0)
		if (remember) saveViewSoon({ zoom, top: visibleTop() })
	}

	function updateVisible() {
		if (!scroller || !canvas) return
		const rect = scroller.getBoundingClientRect()
		const covered = parseFloat(getComputedStyle(scroller).paddingBottom) || 0
		visible = {
			from: timeAt(rect.top + toolbarHeight()),
			to: timeAt(rect.bottom - covered),
		}
	}

	$effect(() => {
		void zoom
		void axis
		void tick().then(updateVisible)
	})

	/** The time at the top of the visible timeline, under the toolbar. */
	function visibleTop(): number {
		const top = scroller?.getBoundingClientRect().top ?? 0
		return timeAt(top + toolbarHeight()).valueOf()
	}

	function saveViewSoon(change: NoteView) {
		if (!log) return
		const path = log.file.path
		if (unsavedView && unsavedView.path !== path) saveView()
		if (unsavedView) window.clearTimeout(unsavedView.timer)
		unsavedView = {
			path,
			view: { ...unsavedView?.view, ...change },
			timer: window.setTimeout(saveView, VIEW_SAVE_MS),
		}
	}

	function saveView() {
		const unsaved = unsavedView
		if (!unsaved) return
		unsavedView = null
		window.clearTimeout(unsaved.timer)
		plugin.settings.timelineViews = rememberView(
			plugin.settings.timelineViews,
			unsaved.path,
			unsaved.view
		)
		void plugin.saveSettings()
	}

	function onWheel(event: WheelEvent) {
		// Trackpad pinches arrive as wheel events with ctrlKey set.
		if (!event.ctrlKey && !event.metaKey) return
		event.preventDefault()
		void setZoom(zoom * Math.exp(-event.deltaY * 0.01), event.clientY)
	}

	function spreadOf(touches: TouchList): number {
		const [a, b] = [touches[0], touches[1]]
		return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0
	}

	function middleOf(touches: TouchList): number {
		const [a, b] = [touches[0], touches[1]]
		return a && b ? (a.clientY + b.clientY) / 2 : 0
	}

	function onTouchStart(event: TouchEvent) {
		if (event.touches.length !== 2) return
		// The second finger turns whatever the first one began into a pinch.
		cancelDrag()
		selectedId = null
		const spread = spreadOf(event.touches)
		const anchor = hoursAt(middleOf(event.touches))
		if (spread > 0) pinch = { zoom, spread, anchor, frame: 0 }
	}

	function onTouchMove(event: TouchEvent) {
		if (pinch && event.touches.length >= 2) {
			if (event.cancelable) event.preventDefault()
			const current = pinch
			const next = (current.zoom * spreadOf(event.touches)) / current.spread
			const middle = middleOf(event.touches)
			// From the landing, not step by step: the fingers' moves arrive
			// one at a time, so their middle wobbles between frames, and
			// zooms around wobbling anchors add up to a drift.
			// One zoom per frame: each one sets the scroll from the layout the
			// previous one left, so two in a frame would anchor off target.
			window.cancelAnimationFrame(current.frame)
			current.frame = window.requestAnimationFrame(
				() => void zoomKeeping(next, current.anchor, middle)
			)
			return
		}
		// Once a finger holds a block, its moves drag instead of scrolling.
		if (press?.touch && press.armed && event.cancelable) event.preventDefault()
	}

	function onTouchEnd(event: TouchEvent) {
		// The frame still pending carries the pinch's last step: it lands.
		if (event.touches.length < 2) pinch = null
	}

	function onKeyUpWindow(event: KeyboardEvent) {
		if (event.key === 'Escape' && press?.active) cancelDrag()
	}

	// ----- effects -----

	$effect(() => {
		void log
		pending = null
		markPending = null
	})

	/**
	 * Zoom and scroll the view for the user: nothing of it is saved as their
	 * choice (see onScroll).
	 */
	async function place(path: string, move: () => Promise<void>) {
		const current = ++placement
		saveView()
		scrolledFor = path
		placing = true
		await tick()
		await move()
		if (current !== placement || scrolledFor !== path) return
		placedAt = scroller?.scrollTop ?? null
		placing = false
	}

	/** Open the note as it was last left, else at its interesting part. */
	function placeAsLeft(current: DailyLog) {
		const saved = plugin.settings.timelineViews[current.file.path]
		// Fitting is not a choice: it is redone each time, following the day
		// as it grows, until a zoom is chosen.
		const fitted =
			saved?.zoom === undefined &&
			fitRange(current.dayStart, current.dayEnd, shown, now) !== null
		if (!fitted) zoom = clampZoom(saved?.zoom ?? ZOOM_DEFAULT)
		void place(current.file.path, async () => {
			if (fitted) await fit(false)
			const target =
				saved?.top !== undefined
					? new Date(saved.top)
					: fitted
						? null
						: initialScrollTime(
								current.date,
								new Date(),
								current.dayStart,
								blocks
							)
			if (target) scrollToTime(target, saved?.top !== undefined ? 0 : 0.25)
		})
	}

	/**
	 * At the default zoom, the first clock a quarter down the view or the
	 * last one's end three quarters down, for a start or end of day asked.
	 */
	function placeOnEdge(current: DailyLog, edge: 'start' | 'end') {
		const at = clocksEdge(shown, edge)
		if (!at) {
			placeAsLeft(current)
			return
		}
		void place(current.file.path, async () => {
			zoom = ZOOM_DEFAULT
			await tick()
			scrollToTime(at, edge === 'start' ? 0.25 : 0.75)
		})
	}

	function placeOnBlock(path: string, block: TimelineBlock) {
		void place(path, async () => {
			if (!axis || !scroller) return
			// The bottom padding keeps the end of the day clear of what
			// overlays the scroller there: the status bar, a phone's safe area.
			const covered = parseFloat(getComputedStyle(scroller).paddingBottom)
			const visible = scroller.clientHeight - toolbarHeight() - (covered || 0)
			const placed = revealPlacement(block, axis, visible)
			zoom = placed.zoom
			await tick()
			scrollToTime(placed.top, 0)
		})
	}

	$effect(() => {
		if (!log || !canvas) return
		const path = log.file.path
		const asked = reveal?.path === path ? reveal : null
		if (asked && 'edge' in asked) {
			revealed = null
			placeOnEdge(log, asked.edge)
			onrevealed()
			return
		}
		const block = asked && shown.find((other) => other.id === asked.blockId)
		if (asked && block) {
			revealed = asked
			placeOnBlock(path, block)
			onrevealed()
		} else if (scrolledFor !== path) {
			revealed = null
			placeAsLeft(log)
		}
	})

	// Arrow keys rewrite the block's id (its start); keep the focus on it.
	$effect(() => {
		void blocks
		const id = focusAfterReload
		if (!id || !canvas) return
		void tick().then(() => {
			const element = Array.from(
				canvas?.querySelectorAll<HTMLElement>('[data-block-id]') ?? []
			).find((el) => el.dataset.blockId === id)
			if (element) {
				focusAfterReload = null
				element.focus()
			}
		})
	})

	onMount(() => {
		window.addEventListener('pointermove', onPointerMove)
		window.addEventListener('pointerup', onPointerUp)
		window.addEventListener('pointercancel', cancelDrag)
		window.addEventListener('keyup', onKeyUpWindow)
		return () => {
			saveView()
			window.removeEventListener('pointermove', onPointerMove)
			window.removeEventListener('pointerup', onPointerUp)
			window.removeEventListener('pointercancel', cancelDrag)
			window.removeEventListener('keyup', onKeyUpWindow)
			endPress()
			flushNudge()
		}
	})

	$effect(() => {
		const element = canvas
		if (!element) return
		const scrolling = findScroller(element)
		scroller = scrolling
		// Not through Svelte attributes: those make touchmove passive, and
		// both handlers must be able to cancel the browser's own gesture.
		element.addEventListener('wheel', onWheel, { passive: false })
		element.addEventListener('touchstart', onTouchStart, { passive: true })
		element.addEventListener('touchmove', onTouchMove, { passive: false })
		element.addEventListener('touchend', onTouchEnd, { passive: true })
		element.addEventListener('touchcancel', onTouchEnd, { passive: true })
		scrolling?.addEventListener('scroll', onScroll, { passive: true })
		const resized = new ResizeObserver(updateVisible)
		resized.observe(scrolling)
		return () => {
			resized.disconnect()
			scrolling?.removeEventListener('scroll', onScroll)
			element.removeEventListener('wheel', onWheel)
			element.removeEventListener('touchstart', onTouchStart)
			element.removeEventListener('touchmove', onTouchMove)
			element.removeEventListener('touchend', onTouchEnd)
			element.removeEventListener('touchcancel', onTouchEnd)
		}
	})
</script>

{#snippet name(block: TimelineBlock)}
	{@const id = iconOf(block)}
	<span class="block-name"
		>{#if id}<span class="block-icon" aria-hidden="true" use:icon={id}
			></span>{/if}{block.key.taskName}</span
	>
{/snippet}

{#snippet content(block: TimelineBlock, height: number)}
	{#if height >= 16}
		{@render name(block)}
	{/if}
	<!-- Two lines of text and the top padding. -->
	{#if height >= 36}
		{@const label = blockLabel(block)}
		<span class="block-times">
			{label.range}{#if height >= 48}{' · '}{label.duration}{/if}
		</span>
	{/if}
{/snippet}

{#if loading}
	<p class="muted">Loading…</p>
{:else if !log || !axis}
	<p class="muted">No note to show.</p>
{:else}
	<div
		class="timeline-toolbar"
		bind:this={toolbar}
		bind:offsetHeight={toolbarPx}
	>
		<span class="timeline-day">{formatTimelineDay(log.date)}</span>
		<button
			class="clickable-icon"
			aria-label="Zoom out"
			use:icon={'zoom-out'}
			disabled={zoom <= ZOOM_MIN}
			onclick={() => zoomBy(1 / ZOOM_BUTTON_FACTOR)}
		></button>
		<button
			class="clickable-icon"
			aria-label="Zoom in"
			use:icon={'zoom-in'}
			disabled={zoom >= ZOOM_MAX}
			onclick={() => zoomBy(ZOOM_BUTTON_FACTOR)}
		></button>
		<button
			class="clickable-icon"
			aria-label="Fit the day"
			use:icon={'fold-vertical'}
			disabled={!fitRange(log.dayStart, log.dayEnd, shown, now)}
			onclick={() => void fit()}
		></button>
	</div>

	<!-- svelte-ignore a11y_no_static_element_interactions -- background press only clears the touch selection -->
	<div
		class="timeline"
		class:copying={copyGhost !== null}
		style:height="{y(axis.end)}px"
		style:--sticky-top="{toolbarPx}px"
		bind:this={canvas}
		onpointerdown={() => (selectedId = null)}
		onpointerdowncapture={() => (revealed = null)}
	>
		{#if dayStart && dayEnd && dayEnd > dayStart}
			<div
				class="in-day"
				style:top="{y(dayStart)}px"
				style:height="{y(dayEnd) - y(dayStart)}px"
			></div>
		{/if}

		{#each grid as line (line.at.valueOf())}
			<div
				class="grid-line {line.level}"
				class:midnight={line.level === 'hour' && line.at.getHours() === 0}
				style:top="{y(line.at)}px"
			></div>
		{/each}
		<!-- Each label sticks under the toolbar until the next one pushes it
		     away, so a view zoomed between two lines still shows its time. -->
		{#each labels as line, index (line.at.valueOf())}
			{@const next = labels[index + 1]?.at ?? axis.end}
			<div
				class="label-band"
				style:top="{y(line.at)}px"
				style:height="{y(next) - y(line.at)}px"
			>
				<span class="grid-label" class:sub-hour={line.level !== 'hour'}
					>{formatTimeOfDay(line.at)}</span
				>
			</div>
		{/each}
		{#if emptyHintAt}
			<p class="empty-hint" style:top="{y(emptyHintAt)}px">{EMPTY_HINT}</p>
		{/if}

		{#if dayStart && inAxis(dayStart)}
			{@const at = dayStart}
			<div class="mark day-start" style:top="{y(at)}px">
				<button
					class="mark-handle"
					aria-label="Start of day {formatTimeOfDay(
						at
					)}, drag or click to change"
					onpointerdown={(event) => onMarkPointerDown(event, 'start', at)}
					onclick={() => openMarkPrompt('start')}
				>
					Start {formatTimeOfDay(at)}
				</button>
			</div>
		{/if}
		{#if dayEnd && inAxis(dayEnd)}
			{@const at = dayEnd}
			<div class="mark day-end" style:top="{y(at)}px">
				<button
					class="mark-handle"
					aria-label="End of day {formatTimeOfDay(at)}, drag or click to change"
					onpointerdown={(event) => onMarkPointerDown(event, 'end', at)}
					onclick={() => openMarkPrompt('end')}
				>
					End {formatTimeOfDay(at)}
				</button>
			</div>
		{/if}
		{#if inAxis(now)}
			<div class="mark now" style:top="{y(now)}px"></div>
		{/if}

		<!-- svelte-ignore a11y_no_static_element_interactions -- drawing a clock is pointer-only; the clock can be added from the tracker tab -->
		<div
			class="lanes"
			data-testid={TEST_IDS.timelineLanes}
			onpointerdown={onLanesPointerDown}
			oncontextmenu={onLanesContextMenu}
			onpointermove={onLanesPointerMove}
			onpointerleave={onLanesPointerLeave}
		>
			{#each shown as block (block.id)}
				{@const place = layout.get(block.id)}
				{@const top = yOnAxis(block.start)}
				{@const height = Math.max(2, yOnAxis(block.end) - top)}
				{@const marked =
					revealed?.path === log.file.path && revealed.blockId === block.id}
				{#if place}
					<div
						class="block"
						class:running={block.running}
						class:sliver={height < SLIVER_MAX_PX}
						class:reversed={isReversed(timesOf(block))}
						class:overlap={overlapping.has(block.id)}
						class:outside-day={outsideDay.has(block.id)}
						class:selected={selectedId === block.id}
						class:revealed={marked}
						aria-current={marked ? 'true' : undefined}
						class:dragged={ghost?.id === block.id}
						role="button"
						tabindex="0"
						data-block-id={block.id}
						aria-label={ariaLabel(block)}
						title={tooltip(block)}
						style:--block-color={blockColor(block.key.taskName)}
						style:top="{top}px"
						style:height="{height}px"
						style:--block-height="{height}px"
						style:left={lane(place.column, place.columns)}
						style:width={lane(place.span, place.columns)}
						onpointerdown={(event) => onPointerDown(event, block, 'move')}
						onkeydown={(event) => onKeyDown(event, block)}
						oncontextmenu={(event) => onContextMenu(event, block)}
					>
						<div
							class="handle handle-start"
							aria-hidden="true"
							onpointerdown={(event) => onPointerDown(event, block, 'start')}
						></div>
						{@render content(block, height)}
						{#if height >= MORE_BUTTON_MIN_PX}
							{@const found = issuesOf(block)}
							{#if found.length > 0}
								<!-- svelte-ignore a11y_no_static_element_interactions -- only keeps presses and keys on the button from reaching the block -->
								<span
									class="block-issues"
									onpointerdown={(event) => event.stopPropagation()}
									onkeydown={(event) => event.stopPropagation()}
								>
									<IssueButton
										name={ariaLabel(block)}
										issues={found}
										opens="the task manager"
										onclick={() => openTaskManager(plugin, block.key.taskName)}
									/>
								</span>
							{/if}
							<button
								class="block-more"
								tabindex="-1"
								aria-label="More actions for {ariaLabel(block)}"
								use:icon={'more-horizontal'}
								onpointerdown={(event) => event.stopPropagation()}
								onclick={(event) => onMoreClick(event, block)}
							></button>
						{/if}
						<div
							class="handle handle-end"
							aria-hidden="true"
							onpointerdown={(event) => onPointerDown(event, block, 'end')}
						></div>
					</div>
					{@const landing = ghost ?? copyGhost}
					{#if landing?.id === block.id}
						{@const ghostTop = yOnAxis(landing.times.start)}
						{@const ghostHeight = yOnAxis(landing.times.end ?? now) - ghostTop}
						<div
							class="block ghost"
							aria-hidden="true"
							style:--block-color={blockColor(block.key.taskName)}
							style:top="{ghostTop}px"
							style:height="{ghostHeight}px"
							style:left={lane(place.column, place.columns)}
							style:width={lane(place.span, place.columns)}
						>
							{@render name(block)}
							<span class="block-times">
								{blockLabel({
									...block,
									start: landing.times.start,
									end: landing.times.end ?? now,
								}).range}
							</span>
						</div>
					{/if}
				{/if}
			{/each}
			{#if clickSlot && !drawn}
				{@const slotTop = yOnAxis(clickSlot.start)}
				<div
					class="click-slot"
					aria-hidden="true"
					data-testid={TEST_IDS.timelineClickSlot}
					style:top="{slotTop}px"
					style:height="{yOnAxis(clickSlot.end) - slotTop}px"
				></div>
			{/if}
			{#if drawn}
				{@const drawnTop = yOnAxis(drawn.start)}
				<div
					class="block ghost"
					aria-hidden="true"
					style:--block-color="var(--interactive-accent)"
					style:top="{drawnTop}px"
					style:height="{yOnAxis(drawn.end) - drawnTop}px"
					style:left="0"
					style:width="100%"
				>
					<span class="block-times">
						{formatTimeOfDay(drawn.start)}–{formatTimeOfDay(drawn.end)}
					</span>
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	.muted {
		color: var(--text-muted);
	}

	/*
	 * What the view is painted on, for the sticky toolbar to hide what scrolls
	 * under it and for the block colors to blend into. Side panels are
	 * secondary: docks on desktop, drawers on mobile.
	 */
	.timeline-toolbar,
	.timeline {
		--timeline-page: var(--background-primary);
		--timeline-background: var(--background-primary-alt);
		--grid-line: var(--background-modifier-border);
		--grid-hour-line: var(--background-modifier-border-hover);
	}

	:global(:is(.mod-sidedock, .workspace-drawer))
		:is(.timeline-toolbar, .timeline) {
		--timeline-page: var(--background-secondary);
		--timeline-background: var(--background-primary);
	}

	/* Dark themes darken their main background: the sheet would sink below
	   the page, so it is lifted a shade above it instead. */
	:global(.theme-dark) :is(.timeline-toolbar, .timeline) {
		--timeline-background: color-mix(
			in srgb,
			var(--timeline-page),
			var(--text-normal) 4%
		);
		/* The theme's borders are tuned for its darker main background and
		   vanish on the lifted sheet. */
		--grid-line: color-mix(in srgb, var(--text-normal) 14%, transparent);
		--grid-hour-line: color-mix(in srgb, var(--text-normal) 26%, transparent);
	}

	.timeline-toolbar {
		position: sticky;
		top: 0;
		z-index: 4;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.25em;
		padding: 0.25em 0;
		background: var(--timeline-page);
		/* Sticks below the panel's top padding (DailyView's .tab-panel), so
		   the grid would show through that band: the shadow covers it. */
		box-shadow: 0 calc(-1 * var(--size-4-2)) 0 var(--timeline-page);
	}

	.timeline-day {
		margin-right: auto;
		color: var(--text-muted);
		font-weight: var(--font-semibold);
	}

	.timeline {
		--gutter: 3.4em;
		--label-height: 1.4em;
		position: relative;
		margin: 0.6em 0 1em;
		font-size: var(--font-ui-smaller);
		/* Pinches reach the zoom instead of the browser's page zoom. */
		touch-action: pan-y;
	}

	/* The grid is a sheet of its own, set apart from the page and the labels. */
	.timeline::before {
		content: '';
		position: absolute;
		inset: 0 0 0 var(--gutter);
		border-left: 1px solid var(--background-modifier-border);
		background: var(--timeline-background);
	}

	.in-day {
		position: absolute;
		left: var(--gutter);
		right: 0;
		background: var(--background-modifier-hover);
	}

	.grid-line {
		position: absolute;
		left: var(--gutter);
		right: 0;
		border-top: 1px dotted var(--grid-line);
	}

	.grid-line.hour {
		left: calc(var(--gutter) - 0.35em);
		border-top: 1px solid var(--grid-hour-line);
	}

	.grid-line.half {
		border-top-style: dashed;
	}

	.grid-line.minor {
		opacity: 0.6;
	}

	.grid-line.midnight {
		border-top: 2px solid var(--text-faint);
	}

	.label-band {
		position: absolute;
		left: 0;
		width: calc(var(--gutter) - 0.6em);
		margin-top: calc(var(--label-height) / -2);
		pointer-events: none;
	}

	.grid-label {
		position: sticky;
		top: var(--sticky-top);
		z-index: 1;
		display: block;
		height: var(--label-height);
		line-height: var(--label-height);
		text-align: right;
		background: var(--timeline-page);
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}

	.grid-label.sub-hour {
		color: var(--text-faint);
	}

	.empty-hint {
		position: absolute;
		left: var(--gutter);
		right: 0;
		margin: 0;
		padding: 0 1em;
		transform: translateY(-50%);
		text-align: center;
		color: var(--text-faint);
		pointer-events: none;
	}

	.mark {
		position: absolute;
		left: var(--gutter);
		right: 0;
		z-index: 2;
		pointer-events: none;
	}

	/* The label is the line's handle: the line itself crosses the blocks,
	   which must stay draggable underneath it. */
	.mark-handle {
		all: unset;
		position: absolute;
		right: 0;
		z-index: 3;
		transform: translateY(-100%);
		padding: 0 0.25em;
		border-radius: var(--radius-s);
		color: var(--text-muted);
		font-size: var(--font-ui-smaller);
		font-variant-numeric: tabular-nums;
		cursor: ns-resize;
		pointer-events: auto;
		touch-action: pan-y;
		user-select: none;
		-webkit-user-select: none;
	}

	.mark-handle:hover {
		background: var(--background-modifier-hover);
		color: var(--text-normal);
	}

	.mark-handle:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 2px;
	}

	.mark.day-start,
	.mark.day-end {
		border-top: 1px dashed var(--text-muted);
	}

	.mark.now {
		border-top: 2px solid var(--color-red);
	}

	/*
	 * Blocks stop short of the right edge, so a new clock can always be
	 * drawn there, even beside the clocks of a busy hour.
	 */
	.lanes {
		--draw-space: 24px;
		position: absolute;
		top: 0;
		bottom: 0;
		left: var(--gutter);
		right: 0;
	}

	:global(body.is-mobile) .lanes {
		--draw-space: 40px;
	}

	.block {
		position: absolute;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		/* The text sits off the top edge once the block has room for it, and
		   stays centered in a block only just tall enough for its name. */
		padding: clamp(0px, calc((var(--block-height, 0px) - 16px) / 2), 4px) 6px 0
			7px;
		/*
		 * Only the left side is a border: `overflow: hidden` keeps the edge
		 * handles inside the padding box, so a top or bottom border would be a
		 * strip that moves the block instead of resizing it. The gap between
		 * touching blocks is drawn inside instead.
		 */
		border-left: 3px solid var(--block-color);
		box-shadow: inset 0 0 0 1px var(--timeline-background);
		border-radius: var(--radius-s);
		background: color-mix(
			in srgb,
			var(--block-color) 25%,
			var(--timeline-background)
		);
		color: var(--text-normal);
		cursor: grab;
		user-select: none;
		-webkit-user-select: none;
		touch-action: pan-y;
		z-index: 1;
	}

	.block.sliver {
		box-shadow: none;
		background: var(--block-color);
	}

	.block:focus-visible {
		outline: 2px solid var(--interactive-accent);
		outline-offset: 1px;
		z-index: 3;
	}

	.block.overlap,
	.block.outside-day {
		outline: 2px dashed var(--text-warning);
		outline-offset: -2px;
	}

	/* Outside the line it is drawn as, which an inner outline would cover. */
	.block.reversed {
		outline: 2px dashed var(--text-warning);
		outline-offset: 1px;
	}

	.block.running {
		animation: running-pulse 2s ease-in-out infinite;
	}

	@keyframes running-pulse {
		50% {
			background: color-mix(
				in srgb,
				var(--block-color) 40%,
				var(--timeline-background)
			);
		}
	}

	.block.revealed {
		outline: 3px solid var(--text-accent);
		outline-offset: 2px;
		z-index: 3;
	}

	/* A few flashes to catch the eye; the outline stays. */
	@media (prefers-reduced-motion: no-preference) {
		.block.revealed {
			animation: revealed-flash 0.6s ease-in-out 3;
		}
	}

	@keyframes revealed-flash {
		50% {
			outline-color: transparent;
		}
	}

	.timeline.copying,
	.timeline.copying :is(.block, .handle, .mark-handle) {
		cursor: copy;
	}

	.block.dragged {
		opacity: 0.4;
	}

	.block.selected {
		touch-action: none;
		box-shadow: 0 0 0 2px var(--interactive-accent);
		z-index: 3;
	}

	/* Over the blocks it crosses, so the whole clock a click adds shows; under
	   the sticky toolbar (4) and a dragged block (5). */
	.click-slot {
		position: absolute;
		z-index: 3;
		left: 0;
		right: 0;
		box-sizing: border-box;
		border: 1px dashed var(--text-faint);
		border-radius: var(--radius-s);
		pointer-events: none;
	}

	.block.ghost {
		z-index: 5;
		pointer-events: none;
		box-shadow: var(--shadow-s);
		background: color-mix(
			in srgb,
			var(--block-color) 45%,
			var(--timeline-background)
		);
	}

	.block-name,
	.block-times {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		line-height: 16px;
	}

	.block-name {
		font-weight: var(--font-semibold);
	}

	.block-icon {
		margin-right: 3px;
	}

	.block-icon :global(svg) {
		width: 12px;
		height: 12px;
		vertical-align: -1px;
	}

	.block-times {
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}

	.handle {
		position: absolute;
		left: 0;
		right: 0;
		height: 6px;
		cursor: ns-resize;
		z-index: 1;
	}

	.handle-start {
		top: 0;
	}

	.handle-end {
		bottom: 0;
	}

	.block.running .handle-end {
		box-sizing: border-box;
		border-bottom: 2px dashed var(--block-color);
	}

	/*
	 * Above the edge handles, so a press near the top right corner opens the
	 * menu instead of resizing. Shown while pointing at the block with a mouse; always on
	 * touch, where it is the visible way to the menu.
	 */
	.block-more {
		position: absolute;
		top: 3px;
		right: 3px;
		z-index: 2;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border: none;
		border-radius: 50%;
		box-shadow: none;
		background: color-mix(
			in srgb,
			var(--block-color) 15%,
			var(--timeline-background)
		);
		color: var(--text-muted);
		cursor: pointer;
		touch-action: manipulation;
	}

	.block-more :global(svg) {
		width: 14px;
		height: 14px;
	}

	.block-more:hover {
		background: color-mix(
			in srgb,
			var(--block-color) 40%,
			var(--timeline-background)
		);
		color: var(--text-normal);
	}

	.block-more:active {
		background: color-mix(
			in srgb,
			var(--block-color) 60%,
			var(--timeline-background)
		);
	}

	/* A finger-sized target around the small round button. */
	:global(body.is-mobile) .block-more::before {
		content: '';
		position: absolute;
		inset: -6px;
	}

	@media (hover: hover) {
		.block-more {
			opacity: 0;
		}

		.block:is(:hover, :focus-visible, .selected) .block-more {
			opacity: 1;
		}
	}

	.block:has(.block-more) .block-name {
		padding-right: 22px;
	}

	/* In the corner, being always shown; above the edge handles like ⋯. */
	.block-issues {
		position: absolute;
		top: 3px;
		right: 3px;
		z-index: 2;
		display: inline-flex;
	}

	.block:has(.block-issues) .block-more {
		right: 24px;
	}

	.block:has(.block-issues) .block-name {
		padding-right: 44px;
	}

	.block.selected .handle {
		height: 18px;
		background: color-mix(in srgb, var(--interactive-accent) 25%, transparent);
	}
</style>
