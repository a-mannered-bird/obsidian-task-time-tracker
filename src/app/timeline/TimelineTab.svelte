<script lang="ts">
	import { onMount, tick } from 'svelte'
	import { clockIssues, type IssuesByName } from 'core/manage/vaultIssues'
	import type { DailyLog } from 'core/notes/dailyLogs'
	import {
		dayPlan,
		describePlannedTotal,
		describeTrackedTotal,
	} from 'core/model/plannedTime'
	import type { ClockTimes, FinishedClockTimes } from 'core/model/types/tasks'
	import type { DayMark } from 'core/tracking/dayBoundaries'
	import { isDayToPlan } from 'core/tracking/planDay'
	import { dayOpening } from 'core/tracking/plannedSlots'
	import {
		layoutWithPlan,
		type TimelineLayer,
		type TimelineLayout,
	} from 'core/tracking/timelineLayout'
	import {
		clampZoom,
		clocksEdge,
		dragDayMark,
		droppedTimes,
		fitRange,
		formatTimeOfDay,
		gridLines,
		initialScrollTime,
		magnetsFor,
		outsideDayBlocks,
		rememberView,
		revealPlacement,
		snapStepMinutes,
		timelineAxis,
		timelineBlocks,
		ZOOM_DEFAULT,
		type BlockReveal,
		type MarkBounds,
		type NoteView,
		type TimelineBlock,
		type TimelineReveal,
	} from 'core/tracking/timeline'
	import { dayEndFloor, parseToggleTime } from 'core/tracking/typedTime'
	import { findScroller } from 'app/kit/scroller'
	import { controlHint } from 'app/kit/shortcuts'
	import { promptTime } from 'app/kit/timePrompt'
	import {
		DAY_END_COMMAND,
		DAY_START_COMMAND,
		runTimeCommand,
		writeDayTime,
	} from 'app/tracking/frontmatterTime'
	import type TaskTimeTracker from 'main'
	import NotScheduled from './NotScheduled.svelte'
	import PlanSelection from './PlanSelection.svelte'
	import PlanSummary from './PlanSummary.svelte'
	import TimelineLane from './TimelineLane.svelte'
	import TimelineToolbar from './TimelineToolbar.svelte'
	import { clockLane } from './clockLane'
	import { createDayPlanner } from './dayPlanner.svelte'
	import type { IncomingBlock } from './laneKind'
	import { planLane } from './planLane'
	import { planTomorrow } from './planTomorrow'
	import { PressTracker } from './pressTracker.svelte'
	import { proposalLane } from './proposalLane'
	import {
		loadTimelineLayer,
		loadTimelineLayout,
		saveTimelineLayer,
		saveTimelineLayout,
	} from './timelineChoice'
	import type { TimelineSurface } from './timelineSurface'

	type Props = {
		plugin: TaskTimeTracker
		log: DailyLog | null
		/** What the task manager flags, by task. */
		issues: IssuesByName
		loading: boolean
		/** The day is over: nothing starts on it. */
		past: boolean
		/** The view's clock, ticking each minute. */
		now: Date
		/** A block to scroll and zoom to, and to mark. */
		reveal: TimelineReveal | null
		onrevealed: () => void
	}

	const { plugin, log, issues, loading, past, now, reveal, onrevealed }: Props =
		$props()

	const HOUR = 60 * 60 * 1000
	const MAGNET_PX = 8
	const VIEW_SAVE_MS = 500
	const NONE: Set<string> = new Set()

	/** Set for each note as it opens: its own saved zoom, else fitted to its day. */
	let zoom = $state(ZOOM_DEFAULT)
	type Pending = { id: string; times: ClockTimes }

	/** Times shown for a block whose write is under way, until the note reloads. */
	let pending = $state<Pending | null>(null)
	let pendingSlot = $state<Pending | null>(null)
	// svelte-ignore state_referenced_locally -- the plugin never changes
	let chosenLayout = $state(loadTimelineLayout(plugin.app))
	// svelte-ignore state_referenced_locally -- the plugin never changes
	let chosenLayer = $state(loadTimelineLayer(plugin.app))
	/**
	 * Set while a note's plan was asked for, which then shows whatever the
	 * layout chosen: until another note shows, or a layout is chosen. What is
	 * in front meanwhile is not saved as the user's choice.
	 */
	let askedPlan = $state.raw<{ path: string; layer: TimelineLayer } | null>(
		null
	)
	const timelineLayout = $derived(
		askedPlan ? layoutWithPlan(chosenLayout) : chosenLayout
	)
	/** What is in front when shown one at a time. */
	const layer = $derived(askedPlan?.layer ?? chosenLayer)
	/** Where the task dragged from the Not scheduled strip would land. */
	let incoming = $state.raw<IncomingBlock | null>(null)
	/** Where the start or end of day line being dragged would land. */
	let markGhost = $state<{ mark: DayMark; at: Date } | null>(null)
	/** A start or end of day being written, shown until the note reloads. */
	let markPending = $state<{ mark: DayMark; at: Date } | null>(null)
	/** The click ending a line's drag must not open its prompt. */
	let markDragged = false
	/** The block marked after being asked for, until the next press. */
	let revealed = $state.raw<BlockReveal | null>(null)

	let canvas = $state<HTMLElement>()
	let toolbar = $state<HTMLElement>()
	let trackedLane = $state<TimelineLane>()
	let plannedLane = $state<TimelineLane>()
	let scroller: HTMLElement | null = null
	let scrolledFor: string | null = null
	/** A zoom or scroll of a note, saved once it settles. */
	let unsavedView: { path: string; view: NoteView; timer: number } | null = null
	/** The note is being given its zoom and scroll: those are not the user's. */
	let placing = false
	/** Counts placements: only the latest one ends `placing`. */
	let placement = 0
	/** Where placing the note left the scroll; its scroll event is not the user's either. */
	let placedAt: number | null = null

	/**
	 * Two fingers zooming: the zoom and finger spread when they landed, and
	 * the hours into the canvas that lay between them then.
	 */
	type Pinch = { zoom: number; spread: number; anchor: number; frame: number }
	let pinch: Pinch | null = null

	const blocks = $derived(log ? timelineBlocks(log.tasks, now) : [])
	const shown = $derived(withPending(blocks, pending))
	const planShown = $derived(timelineLayout !== 'tracked-only')
	const planInFront = $derived(
		planShown && (timelineLayout !== 'one-at-a-time' || layer === 'plan')
	)
	/** The plan is in front, of a day that can still be planned. */
	const plannable = $derived(
		log !== null && planInFront && isDayToPlan(log, past, now)
	)
	// svelte-ignore state_referenced_locally -- the plugin never changes
	const planner = createDayPlanner({
		plugin,
		log: () => log,
		now: () => now,
		active: () => plannable,
	})
	const slots = $derived(
		planShown ? withPending(planner.blocks, pendingSlot) : []
	)
	/** Everything drawn, in start order: what the axis and the fit take in. */
	const drawn = $derived(
		[...shown, ...slots].sort((a, b) => a.start.valueOf() - b.start.valueOf())
	)
	const plan = $derived(dayPlan(log?.tasks ?? [], now))
	const dayStart = $derived(shownMark('start', log?.dayStart ?? null))
	const dayEnd = $derived(shownMark('end', log?.dayEnd ?? null))
	const outsideDay = $derived(outsideDayBlocks(shown, dayStart, dayEnd))
	const axis = $derived(
		log
			? timelineAxis(log.date, [
					...drawn.flatMap((block) => [block.start, block.end]),
					...[log.dayStart, log.dayEnd, planner.recordedUntil].filter(
						(date) => date !== null
					),
				])
			: null
	)
	const editLimit = $derived(axis && now > axis.end ? axis.end : now)
	const grid = $derived(axis ? gridLines(axis, zoom) : [])
	const labels = $derived(grid.filter((line) => line.labeled))
	/** The times at the top and bottom of the view, kept as it scrolls. */
	let visible = $state<{ from: Date; to: Date } | null>(null)
	let toolbarPx = $state(0)
	const clocksKind = $derived(log ? clockLane(plugin, log) : null)
	const planKind = $derived.by(() => {
		if (!log || !planShown) return null
		const kind = planLane(plugin, log, plan, !past && log.date <= now)
		return planner.planning ? proposalLane(kind, planner) : kind
	})
	const totals = $derived({
		plan: describePlannedTotal(plan),
		tracked: describeTrackedTotal(plan),
	})
	/** Side by side, the plan is the narrower one: it holds less to read. */
	const PLAN_SHARE = 0.38
	const widths = $derived(
		timelineLayout === 'side-by-side'
			? { plan: laneWidth(PLAN_SHARE), tracked: laneWidth(1 - PLAN_SHARE) }
			: { plan: laneWidth(1), tracked: laneWidth(1) }
	)
	const trackedLeft = $derived(
		timelineLayout === 'side-by-side'
			? `calc(var(--gutter) + ${widths.plan})`
			: 'var(--gutter)'
	)

	const surface: TimelineSurface = {
		get axis() {
			return axis
		},
		get zoom() {
			return zoom
		},
		get now() {
			return now
		},
		get editLimit() {
			return editLimit
		},
		get visible() {
			return visible
		},
		timeAt,
		yOnAxis,
		fitsInAxis,
		snapOptions: (
			event,
			blocks,
			draggedId,
			marks = [log?.dayStart ?? null, log?.dayEnd ?? null]
		) => ({
			stepMinutes: snapStepMinutes(zoom),
			magnets: magnetsFor(blocks, draggedId, [now, ...marks]),
			magnetMs: (MAGNET_PX / zoom) * HOUR,
			free: event.altKey,
			now: editLimit,
		}),
	}
	const presses = new PressTracker(surface)

	function withPending(
		blocks: TimelineBlock[],
		pending: Pending | null
	): TimelineBlock[] {
		if (!pending) return blocks
		const { id, times } = pending
		return blocks.map((block) =>
			block.id === id
				? { ...block, start: times.start, end: times.end ?? now }
				: block
		)
	}

	function laneWidth(share: number): string {
		return `calc((100% - var(--gutter)) * ${share})`
	}

	function chooseLayout(layout: TimelineLayout) {
		flushNudges()
		chosenLayer = layer
		askedPlan = null
		chosenLayout = layout
		saveTimelineLayout(plugin.app, layout)
	}

	function chooseLayer(chosen: TimelineLayer) {
		flushNudges()
		presses.selectedId = null
		if (askedPlan) {
			askedPlan = { ...askedPlan, layer: chosen }
			return
		}
		chosenLayer = chosen
		saveTimelineLayer(plugin.app, chosen)
	}

	function flushNudges() {
		trackedLane?.flushNudge()
		plannedLane?.flushNudge()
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

	/** Position on the axis, pinned to its ends for times beyond them. */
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

	/**
	 * The times of a block of `minutes` dropped at the pointer; null away from
	 * the part of the plan in view.
	 */
	function dropOnPlan(
		event: PointerEvent,
		minutes: number
	): FinishedClockTimes | null {
		const covered = toolbar?.getBoundingClientRect().bottom ?? 0
		if (!axis || event.clientY < covered) return null
		if (!plannedLane?.spans(event.clientX)) return null
		const options = surface.snapOptions(event, slots, null)
		return droppedTimes(timeAt(event.clientY), minutes, options, axis.end)
	}

	function issuesOf(block: TimelineBlock) {
		return log ? clockIssues(issues, block.key, log.file.path) : []
	}

	// ----- start and end of day -----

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

	function dayMarks() {
		return {
			start: { recorded: log?.dayStart ?? null, bounds: markBounds('start') },
			end: { recorded: log?.dayEnd ?? null, bounds: markBounds('end') },
		}
	}

	function onMarkPointerDown(event: PointerEvent, mark: DayMark, at: Date) {
		if (event.button !== 0 || !log) return
		event.stopPropagation()
		flushNudges()
		markDragged = false
		presses.start(
			{
				ondrag: (deltaMs, event) => {
					const other = mark === 'start' ? log?.dayEnd : log?.dayStart
					const options = surface.snapOptions(event, shown, null, [
						other ?? null,
					])
					markGhost = {
						mark,
						at: dragDayMark(at, deltaMs, markBounds(mark), options),
					}
				},
				onrelease: ({ dragged }) => {
					const landed = markGhost
					markGhost = null
					if (!dragged) return
					markDragged = true
					if (landed) void writeMark(landed.mark, landed.at)
				},
				oncancel: () => (markGhost = null),
			},
			event,
			event.pointerType !== 'touch'
		)
	}

	// ----- planning -----

	/** Open Plan my day or Replan, on a view showing what it proposes. */
	async function openPlanning() {
		flushNudges()
		planner.open()
		await tick()
		const first = slots.find((block) => planner.isProposed(block.id))?.start
		if (!first || !visible) return
		if (first < visible.from || first >= visible.to) scrollToTime(first)
	}

	function onUntilPointerDown(event: PointerEvent, at: Date) {
		if (event.button !== 0 || !log || !axis) return
		event.stopPropagation()
		flushNudges()
		markDragged = false
		const bounds = { min: log.dayStart ?? axis.start, max: axis.end }
		let landed: Date | null = null
		presses.start(
			{
				ondrag: (deltaMs, event) => {
					const options = surface.snapOptions(event, slots, null)
					landed = dragDayMark(at, deltaMs, bounds, options)
					planner.dragUntil(landed)
				},
				onrelease: ({ dragged }) => {
					markDragged = dragged
					if (landed) planner.saveUntil(landed)
				},
				oncancel: () => planner.dragUntil(null),
			},
			event,
			event.pointerType !== 'touch'
		)
	}

	async function promptUntil(at: Date) {
		if (markDragged) {
			markDragged = false
			return
		}
		if (!log) return
		const { date, dayStart } = log
		const chosen = await promptTime(plugin.app, {
			title: 'Until when to plan?',
			description: 'Kept for the next days too. It never ends the day.',
			verb: 'Plan until',
			timeOnly: at,
			// Before the day opens, it is the night after.
			parse: (text, now) =>
				parseToggleTime(text, now, {
					day: date,
					after: dayOpening(date, dayStart),
					afterWhat: 'the start of the day',
				}),
		})
		if (chosen) planner.saveUntil(chosen)
	}

	// ----- zoom and scroll -----

	/** The time at a vertical position on screen. */
	function timeAt(clientY: number): Date {
		const top = canvas?.getBoundingClientRect().top ?? 0
		const start = axis?.start.valueOf() ?? 0
		return new Date(start + ((clientY - top) / zoom) * HOUR)
	}

	/** Scrolling moves the canvas under a still pointer; the drag follows it. */
	function onScroll() {
		updateVisible()
		presses.replay()
		trackedLane?.followScroll()
		plannedLane?.followScroll()
		if (!log || !scroller || placing || scrolledFor !== log.file.path) return
		if (placedAt !== null && Math.abs(scroller.scrollTop - placedAt) < 1) return
		placedAt = null
		saveViewSoon({ top: visibleTop() })
	}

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
		const range = fitRange(log.dayStart, log.dayEnd, drawn, now)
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
		presses.cancel()
		presses.selectedId = null
		const spread = spreadOf(event.touches)
		const anchor = hoursAt(middleOf(event.touches))
		if (spread > 0) pinch = { zoom, spread, anchor, frame: 0 }
		presses.pinching = pinch !== null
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
		if (presses.holdsFinger && event.cancelable) event.preventDefault()
	}

	function onTouchEnd(event: TouchEvent) {
		// The frame still pending carries the pinch's last step: it lands.
		if (event.touches.length >= 2) return
		pinch = null
		presses.pinching = false
	}

	// ----- effects -----

	$effect(() => {
		void log
		pending = null
		pendingSlot = null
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
			fitRange(current.dayStart, current.dayEnd, drawn, now) !== null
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
								drawn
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
		if (askedPlan && log && log.file.path !== askedPlan.path) askedPlan = null
	})

	$effect(() => {
		if (!log || !canvas) return
		const path = log.file.path
		const asked = reveal?.path === path ? reveal : null
		if (asked && 'plan' in asked) {
			askedPlan = { path, layer: 'plan' }
			revealed = null
			if (scrolledFor !== path) placeAsLeft(log)
			onrevealed()
			return
		}
		// What is asked for is a clock: the plan must not hide it.
		if (asked) {
			askedPlan = null
			chosenLayer = 'tracked'
		}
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

	onMount(() => {
		const stopListening = presses.listen()
		return () => {
			saveView()
			stopListening()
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

{#if loading}
	<p class="muted">Loading…</p>
{:else if !log || !axis}
	<p class="muted">No note to show.</p>
{:else}
	<TimelineToolbar
		date={log.date}
		{zoom}
		fittable={fitRange(log.dayStart, log.dayEnd, drawn, now) !== null}
		layout={timelineLayout}
		{layer}
		{totals}
		{widths}
		onlayout={chooseLayout}
		onlayer={chooseLayer}
		onzoom={zoomBy}
		onfit={() => void fit()}
		onplantomorrow={() => void planTomorrow(plugin)}
		planTomorrowHint={() => [controlHint(plugin, 'planTomorrow')]}
		bind:element={toolbar}
		bind:height={toolbarPx}
	>
		{#if plannable}
			<PlanSummary {planner} onopen={() => void openPlanning()} />
		{/if}
		{#if planner.planning}
			<PlanSelection
				{plugin}
				{planner}
				planning={planner.planning}
				onaccept={flushNudges}
			/>
		{:else if planner.rows.length > 0}
			<NotScheduled
				{plugin}
				{log}
				rows={planner.rows}
				{presses}
				dropTimes={dropOnPlan}
				onpress={flushNudges}
				bind:incoming
			/>
		{/if}
	</TimelineToolbar>

	<!-- svelte-ignore a11y_no_static_element_interactions -- background press only clears the touch selection -->
	<div
		class="timeline"
		style:height="{y(axis.end)}px"
		style:--sticky-top="{toolbarPx}px"
		bind:this={canvas}
		onpointerdown={() => (presses.selectedId = null)}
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

		{#if planKind}
			<TimelineLane
				bind:this={plannedLane}
				{plugin}
				kind={planKind}
				{surface}
				{presses}
				tasks={log.tasks}
				blocks={slots}
				bind:pending={pendingSlot}
				outsideDay={NONE}
				revealedId={null}
				issuesOf={() => []}
				{dayMarks}
				onmark={(mark, at) => void writeMark(mark, at)}
				{incoming}
				behind={!planInFront}
				left="var(--gutter)"
				width={widths.plan}
			/>
		{/if}
		{#if planner.until && inAxis(planner.until)}
			{@const at = planner.until}
			<div
				class="mark plan-until"
				style:top="{y(at)}px"
				style:width={widths.plan}
			>
				<button
					class="mark-handle"
					aria-label="Plan until {formatTimeOfDay(at)}, drag or click to change"
					onpointerdown={(event) => onUntilPointerDown(event, at)}
					onclick={() => void promptUntil(at)}
				>
					Until {formatTimeOfDay(at)}
				</button>
			</div>
		{/if}
		{#if timelineLayout === 'side-by-side'}
			<div class="lane-edge" style:left={trackedLeft}></div>
		{/if}
		{#if clocksKind}
			<TimelineLane
				bind:this={trackedLane}
				{plugin}
				kind={clocksKind}
				{surface}
				{presses}
				tasks={log.tasks}
				blocks={shown}
				bind:pending
				{outsideDay}
				revealedId={revealed?.path === log.file.path ? revealed.blockId : null}
				{issuesOf}
				{dayMarks}
				onmark={(mark, at) => void writeMark(mark, at)}
				behind={timelineLayout === 'one-at-a-time' && layer !== 'tracked'}
				left={trackedLeft}
				width={widths.tracked}
			/>
		{/if}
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
	:global(.timeline-toolbar),
	.timeline {
		--gutter: 3.4em;
		--timeline-page: var(--background-primary);
		--timeline-background: var(--background-primary-alt);
		--grid-line: var(--background-modifier-border);
		--grid-hour-line: var(--background-modifier-border-hover);
	}

	:global(:is(.mod-sidedock, .workspace-drawer))
		:is(:global(.timeline-toolbar), .timeline) {
		--timeline-page: var(--background-secondary);
		--timeline-background: var(--background-primary);
	}

	/* Dark themes darken their main background: the sheet would sink below
	   the page, so it is lifted a shade above it instead. */
	:global(.theme-dark) :is(:global(.timeline-toolbar), .timeline) {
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

	.timeline {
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

	.lane-edge {
		position: absolute;
		top: 0;
		bottom: 0;
		border-left: 1px solid var(--background-modifier-border);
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

	/* Over the plan alone, its handle away from the End line's. */
	.mark.plan-until {
		right: auto;
		border-top: 2px dotted var(--text-accent);
	}

	.plan-until .mark-handle {
		right: auto;
		left: 0;
		color: var(--text-accent);
	}

	.mark.now {
		border-top: 2px solid var(--color-red);
	}

	.timeline:has(:global(.lanes.copying)),
	.timeline:has(:global(.lanes.copying))
		:global(:is(.block, .handle, .mark-handle)) {
		cursor: copy;
	}
</style>
