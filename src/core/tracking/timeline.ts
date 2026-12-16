import { moment } from 'obsidian'
import type { Goal } from 'core/model/types/goals'
import type {
	ClockKey,
	ClockTimes,
	FinishedClockTimes,
	Task,
} from 'core/model/types/tasks'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import { isRunning, TaskNote } from 'core/model/note'
import { addDays } from 'core/notes/dailyNotes'
import { startOfDay } from 'core/stats/ranges'
import type { DayMark } from './dayBoundaries'
import { outsideDaySide } from 'core/index/issues'
import {
	formatClockMinutes,
	formatHoursMinutes,
	getMinutesBetween,
} from 'core/model/time'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

/** One clock line drawn on the timeline. */
export type TimelineBlock = {
	/** Unique within the note; predictable from the task name and start. */
	id: string
	/** The clock line as read, to find it again when writing. */
	key: ClockKey
	tags: string[]
	lineIndex: number
	start: Date
	/** Drawn end: now while the clock runs. */
	end: Date
	running: boolean
}

export function blockId(taskName: string, start: Date): string {
	return `${taskName}|${start.valueOf()}`
}

/** Every clock of the note as a block, in start order. */
export function timelineBlocks(tasks: Task[], now: Date): TimelineBlock[] {
	const blocks: TimelineBlock[] = []
	const seen = new Map<string, number>()
	for (const task of tasks) {
		for (const clock of task.clocks) {
			const base = blockId(task.name, clock.start)
			// Duplicated lines share task and start; keep their ids apart.
			const count = seen.get(base) ?? 0
			seen.set(base, count + 1)
			blocks.push({
				id: count ? `${base}#${count}` : base,
				key: { taskName: task.name, start: clock.start, end: clock.end },
				tags: task.tags,
				lineIndex: clock.lineIndex,
				start: clock.start,
				end: clock.end ?? now,
				running: clock.end === null,
			})
		}
	}
	return blocks.sort((a, b) => a.start.valueOf() - b.start.valueOf())
}

// ----- layout -----

type Span = { id: string; start: Date; end: Date }

/** Horizontal slot of a block: `span` columns from `column`, out of `columns`. */
export type BlockPlacement = { column: number; span: number; columns: number }

const overlaps = (a: FinishedClockTimes, b: FinishedClockTimes) =>
	a.start < b.end && b.start < a.end

/** A block ending before it starts is drawn as a line at its start. */
const drawnEnd = ({ start, end }: FinishedClockTimes) =>
	end < start ? start : end

/**
 * Calendar layout: blocks overlapping each other, directly or through a
 * chain, share the width in columns; each takes the leftmost column free at
 * its start, then widens over the columns to its right that stay free for
 * its whole span. Touching blocks do not overlap. A block ending before it
 * starts (a reversed clock, a running one set to start later) is placed where
 * it is drawn, at its start.
 */
export function layoutBlocks(spans: Span[]): Map<string, BlockPlacement> {
	const sorted = spans
		.map((span) => ({ ...span, end: drawnEnd(span) }))
		.sort(
			(a, b) =>
				a.start.valueOf() - b.start.valueOf() ||
				b.end.valueOf() - a.end.valueOf()
		)
	const placements = new Map<string, BlockPlacement>()
	let cluster: Span[] = []
	let clusterEnd = 0

	const flush = () => {
		const columnEnds: number[] = []
		const columnOf = new Map<Span, number>()
		for (const span of cluster) {
			let column = columnEnds.findIndex((end) => end <= span.start.valueOf())
			if (column === -1) column = columnEnds.length
			columnEnds[column] = span.end.valueOf()
			columnOf.set(span, column)
		}
		const columns = columnEnds.length
		for (const span of cluster) {
			const column = columnOf.get(span)!
			let width = 1
			while (
				column + width < columns &&
				!cluster.some(
					(other) =>
						columnOf.get(other) === column + width && overlaps(span, other)
				)
			) {
				width++
			}
			placements.set(span.id, { column, span: width, columns })
		}
		cluster = []
	}

	for (const span of sorted) {
		if (cluster.length && span.start.valueOf() >= clusterEnd) flush()
		cluster.push(span)
		clusterEnd = Math.max(clusterEnd, span.end.valueOf())
	}
	if (cluster.length) flush()
	return placements
}

/** Blocks overlapping another block of the same task (time counted twice). */
export function sameTaskOverlaps(blocks: TimelineBlock[]): Set<string> {
	const flagged = new Set<string>()
	for (const [index, block] of blocks.entries()) {
		for (const other of blocks.slice(index + 1)) {
			if (other.key.taskName === block.key.taskName && overlaps(block, other)) {
				flagged.add(block.id)
				flagged.add(other.id)
			}
		}
	}
	return flagged
}

/**
 * Blocks starting before the start of day or ending after its end: the clocks
 * the outside-day warning flags, from the marks as drawn, dragged ones too.
 */
export function outsideDayBlocks(
	blocks: TimelineBlock[],
	dayStart: Date | null,
	dayEnd: Date | null
): Set<string> {
	return new Set(
		blocks
			.filter((block) =>
				outsideDaySide(
					{ start: block.start, end: block.running ? null : block.end },
					dayStart,
					dayEnd
				)
			)
			.map((block) => block.id)
	)
}

// ----- axis -----

export type TimelineAxis = { start: Date; end: Date }

/**
 * The note's day, stretched to whole hours around `marks` (clocks, start and
 * end of day) that fall outside it, but never more than a day either way: a clock
 * with a mistyped date would otherwise stretch it over months.
 */
export function timelineAxis(day: Date, marks: Date[]): TimelineAxis {
	const dayStart = startOfDay(day)
	const dayEnd = addDays(dayStart, 1)
	const limitStart = addDays(dayStart, -1)
	const limitEnd = addDays(dayStart, 2)
	let start = dayStart
	let end = dayEnd
	for (const mark of marks) {
		if (mark < start && mark >= limitStart) start = mark
		if (mark > end && mark <= limitEnd) end = mark
	}
	return { start: floorToHour(start), end: ceilToHour(end) }
}

function floorToHour(date: Date): Date {
	const floored = new Date(date)
	floored.setMinutes(0, 0, 0)
	return floored
}

function ceilToHour(date: Date): Date {
	const floored = floorToHour(date)
	return floored < date ? new Date(floored.valueOf() + HOUR) : floored
}

/** Where the timeline opens: now on today's note, else the start of day, else the first clock. */
export function initialScrollTime(
	day: Date,
	now: Date,
	dayStart: Date | null,
	blocks: TimelineBlock[]
): Date | null {
	if (startOfDay(day).valueOf() === startOfDay(now).valueOf()) return now
	return dayStart ?? blocks[0]?.start ?? null
}

/**
 * Range the Fit button shows: start to end of day, else the first to the last clock.
 * A end of day still ahead is only planned, so the range then ends with the
 * last clock (now while one runs), or now when nothing is logged yet.
 */
export function fitRange(
	dayStart: Date | null,
	dayEnd: Date | null,
	blocks: TimelineBlock[],
	now: Date
): TimelineAxis | null {
	const lastEnd = blocks.length
		? new Date(Math.max(...blocks.map((block) => block.end.valueOf())))
		: null
	if (dayStart && dayEnd && dayEnd > dayStart) {
		const end = dayEnd > now ? (lastEnd ?? now) : dayEnd
		return { start: dayStart, end: end > dayStart ? end : dayEnd }
	}
	if (!lastEnd) return null
	return { start: blocks[0]!.start, end: lastEnd }
}

// ----- showing a clock -----

/** A clock a warning points at, as the vault index saw it. */
export type ClockPointer = { name: string; start: Date; lineIndex: number }

/** A block of a note's timeline to bring into view. */
/**
 * What the timeline is asked to show of a note: a block (outlined), or one
 * end of the day's clocks, for a start or end of day being asked.
 */
export type TimelineReveal =
	| BlockReveal
	| { path: string; edge: 'start' | 'end' }

export type BlockReveal = { path: string; blockId: string }

/**
 * Where the day's clocks begin or finish: the first start, or the last
 * drawn end. Null without a clock.
 */
export function clocksEdge(
	blocks: Pick<TimelineBlock, 'start' | 'end'>[],
	edge: 'start' | 'end'
): Date | null {
	let found: Date | null = null
	for (const block of blocks) {
		const at = edge === 'start' ? block.start : block.end
		if (!found || (edge === 'start' ? at < found : at > found)) found = at
	}
	return found
}

/**
 * The block of the clock a warning points at, with the line it is on now:
 * `off-timeline` when it lies
 * wholly beyond what the note's axis stretches to (a mistyped date), `gone`
 * when the note no longer holds it. The line tells duplicated lines apart,
 * and gives way to the start when lines moved.
 */
export function locateClock(
	day: Date,
	tasks: Task[],
	pointer: ClockPointer,
	now: Date
): { blockId: string; lineIndex: number } | 'off-timeline' | 'gone' {
	const blocks = timelineBlocks(tasks, now)
	const same = blocks.filter(
		(block) =>
			block.key.taskName === pointer.name &&
			block.start.valueOf() === pointer.start.valueOf()
	)
	const block =
		same.find((block) => block.lineIndex === pointer.lineIndex) ?? same[0]
	if (!block) return 'gone'
	const axis = timelineAxis(
		day,
		blocks.flatMap((other) => [other.start, other.end])
	)
	return block.start < axis.end && drawnEnd(block) >= axis.start
		? { blockId: block.id, lineIndex: block.lineIndex }
		: 'off-timeline'
}

/** Height from which a shown block says both its task and its times. */
export const REVEALED_BLOCK_MIN_PX = 48
/** The most of the view a shown block fills, leaving its surroundings visible. */
const REVEALED_BLOCK_SHARE = 0.8

/**
 * The zoom and the time at the top of the view that show a block of a view
 * `visiblePx` high: the default zoom, further out for a block too long for
 * the view, further in for one too short to read. The block is centred; one
 * still taller than the view shows from its start, under a margin.
 */
export function revealPlacement(
	block: FinishedClockTimes,
	axis: TimelineAxis,
	visiblePx: number
): { zoom: number; top: Date } {
	const from = Math.max(block.start.valueOf(), axis.start.valueOf())
	const to = Math.min(drawnEnd(block).valueOf(), axis.end.valueOf())
	const hours = Math.max(to - from, 5 * MINUTE) / HOUR
	const zoom = clampZoom(
		Math.max(
			Math.min(ZOOM_DEFAULT, (visiblePx * REVEALED_BLOCK_SHARE) / hours),
			REVEALED_BLOCK_MIN_PX / hours
		)
	)
	const spare = visiblePx - ((to - from) / HOUR) * zoom
	const margin =
		spare >= 0 ? spare / 2 : (visiblePx * (1 - REVEALED_BLOCK_SHARE)) / 2
	return { zoom, top: new Date(from - (margin / zoom) * HOUR) }
}

// ----- zoom -----

/** Zoom is a scale in pixels per hour. */
export const ZOOM_MIN = 30
export const ZOOM_MAX = 600
export const ZOOM_DEFAULT = 60

export function clampZoom(pxPerHour: number): number {
	if (!Number.isFinite(pxPerHour)) return ZOOM_DEFAULT
	return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pxPerHour))
}

/**
 * How a note was last shown: the zoom chosen for it, if one was (without,
 * it opens fitted to its day), and the time at the top of the view, if it
 * was scrolled (kept as a time, so it survives a change of zoom or axis).
 */
export type NoteView = { zoom?: number; top?: number }

/** Views by note path, the most recently changed last. */
export type NoteViews = Record<string, NoteView>

/** Notes whose view is remembered; the oldest are forgotten first. */
export const REMEMBERED_VIEWS = 100

export function rememberView(
	views: NoteViews,
	path: string,
	change: NoteView
): NoteViews {
	const view = { ...views[path], ...change }
	if (view.zoom !== undefined) view.zoom = clampZoom(view.zoom)
	const others = Object.entries(views).filter(([key]) => key !== path)
	return Object.fromEntries(
		[...others, [path, view] as const].slice(-REMEMBERED_VIEWS)
	)
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value)
}

export function readNoteViews(saved: unknown): NoteViews {
	if (typeof saved !== 'object' || saved === null) return {}
	const views: NoteViews = {}
	const entries: [string, unknown][] = Object.entries(saved)
	for (const [path, value] of entries) {
		if (typeof value !== 'object' || value === null) continue
		const view: NoteView = {}
		if ('zoom' in value && isFiniteNumber(value.zoom)) view.zoom = value.zoom
		if ('top' in value && isFiniteNumber(value.top)) view.top = value.top
		views[path] = view
	}
	return views
}

/** Snap step at a zoom: coarse when a minute is too small to aim at. */
export function snapStepMinutes(pxPerHour: number): number {
	if (pxPerHour < 120) return 15
	if (pxPerHour < 360) return 5
	return 1
}

// ----- grid -----

/** How strong a line of the grid is drawn: by the time it falls on. */
export type GridLevel = 'hour' | 'half' | 'quarter' | 'minor'

export type GridLine = { at: Date; level: GridLevel; labeled: boolean }

/** Minutes between lines, finest first; each divides the next ones and the hour. */
const GRID_STEPS = [5, 15, 30, 60]
const LABEL_STEPS = [15, 30, 60]
/** Closer lines would read as a texture rather than as times. */
const GRID_LINE_MIN_PX = 20
/** Room for a label and the gap after it. */
const GRID_LABEL_MIN_PX = 48

/** The finest of `steps` at least `minPx` apart, else an hour. */
function finestFitting(steps: number[], pxPerHour: number, minPx: number) {
	return steps.find((step) => (step / 60) * pxPerHour >= minPx) ?? 60
}

function gridLevel(at: Date): GridLevel {
	const minutes = at.getMinutes()
	if (minutes === 0) return 'hour'
	if (minutes === 30) return 'half'
	if (minutes % 15 === 0) return 'quarter'
	return 'minor'
}

/**
 * The lines of the timeline's grid: as fine as the zoom leaves room for,
 * so a zoomed-in view still shows where it is in the day, and labeled
 * where a label fits.
 */
export function gridLines(axis: TimelineAxis, pxPerHour: number): GridLine[] {
	const step = finestFitting(GRID_STEPS, pxPerHour, GRID_LINE_MIN_PX)
	const labelStep = finestFitting(LABEL_STEPS, pxPerHour, GRID_LABEL_MIN_PX)
	const lines: GridLine[] = []
	for (
		let t = axis.start.valueOf();
		t <= axis.end.valueOf();
		t += step * MINUTE
	) {
		const at = new Date(t)
		lines.push({
			at,
			level: gridLevel(at),
			labeled: at.getMinutes() % labelStep === 0,
		})
	}
	return lines
}

/** Whether a block shows between `from` and `to`, to tell an empty view. */
export function anyBlockBetween(
	blocks: FinishedClockTimes[],
	from: Date,
	to: Date
): boolean {
	return blocks.some((block) => block.start < to && drawnEnd(block) >= from)
}

// ----- dragging -----

/** What a drag holds: the whole block, or one of its edges. */
export type DragEdge = 'move' | 'start' | 'end'

export type SnapOptions = {
	stepMinutes: number
	/** Times an edge sticks to exactly when it comes within `magnetMs`. */
	magnets: Date[]
	magnetMs: number
	/** No grid and no magnets: whole minutes only (Alt held). */
	free: boolean
	now: Date
}

/**
 * Snap targets for a block being dragged: the other blocks' edges, now, and
 * the start and end of day when recorded.
 */
export function magnetsFor(
	blocks: TimelineBlock[],
	draggedId: string | null,
	extra: (Date | null)[]
): Date[] {
	const magnets = blocks
		.filter((block) => block.id !== draggedId)
		.flatMap((block) => [block.start, block.end])
	for (const date of extra) if (date) magnets.push(date)
	return magnets
}

/**
 * The clock's times after dragging `edge` by `deltaMs`. The moved edges
 * snap (magnet first, then the grid); a move keeps the duration and snaps
 * whichever edge lands on a magnet, else the start. Untouched edges keep
 * their seconds. A running clock counts as ending now: moving it or its end
 * finishes it, even past now (see `constrain`).
 */
export function dragTimes(
	original: ClockTimes,
	edge: DragEdge,
	deltaMs: number,
	options: SnapOptions
): ClockTimes {
	const shift = (date: Date) => new Date(date.valueOf() + deltaMs)
	if (edge === 'start') {
		return constrain(
			original,
			edge,
			{ start: snap(shift(original.start), options), end: original.end },
			options
		)
	}
	if (edge === 'end') {
		const end = original.end ?? options.now
		return constrain(
			original,
			edge,
			{ start: original.start, end: snap(shift(end), options) },
			options
		)
	}
	return constrain(
		original,
		edge,
		movedTimes(original, deltaMs, options),
		options
	)
}

/**
 * The times of a copy of the clock dropped `deltaMs` away: moved like the
 * whole block, but always finished (a running clock is copied up to now) and
 * always snapped, since the Alt key that makes the copy is not asking for a
 * free move.
 */
export function dragCopyTimes(
	original: ClockTimes,
	deltaMs: number,
	options: SnapOptions
): FinishedClockTimes {
	return movedTimes(original, deltaMs, { ...options, free: false })
}

function movedTimes(
	original: ClockTimes,
	deltaMs: number,
	options: SnapOptions
): FinishedClockTimes {
	const start = new Date(original.start.valueOf() + deltaMs)
	const end = new Date((original.end ?? options.now).valueOf() + deltaMs)
	const correction = moveCorrection(start, end, options)
	return {
		start: new Date(start.valueOf() + correction),
		end: new Date(end.valueOf() + correction),
	}
}

/** The earliest and latest a dragged start or end of day line may reach. */
export type MarkBounds = { min: Date | null; max: Date | null }

/**
 * Where a dragged start or end of day line lands: snapped like a clock
 * edge (magnet first, then the grid), then held within `bounds`.
 */
export function dragDayMark(
	original: Date,
	deltaMs: number,
	bounds: MarkBounds,
	options: SnapOptions
): Date {
	const at = snap(new Date(original.valueOf() + deltaMs), options)
	if (bounds.min && at < bounds.min) return bounds.min
	if (bounds.max && at > bounds.max) return bounds.max
	return at
}

function moveCorrection(start: Date, end: Date, options: SnapOptions) {
	if (options.free) return roundToMinute(start).valueOf() - start.valueOf()
	const toStart = magnetFor(start, options)
	const toEnd = magnetFor(end, options)
	const startPull = toStart && toStart.valueOf() - start.valueOf()
	const endPull = toEnd && toEnd.valueOf() - end.valueOf()
	if (
		startPull !== null &&
		(endPull === null || Math.abs(startPull) <= Math.abs(endPull))
	) {
		return startPull
	}
	if (endPull !== null) return endPull
	return toGrid(start, options.stepMinutes).valueOf() - start.valueOf()
}

function snap(date: Date, options: SnapOptions): Date {
	if (options.free) return roundToMinute(date)
	return magnetFor(date, options) ?? toGrid(date, options.stepMinutes)
}

function magnetFor(date: Date, options: SnapOptions): Date | null {
	let best: Date | null = null
	let bestDistance = options.magnetMs
	for (const magnet of options.magnets) {
		const distance = Math.abs(magnet.valueOf() - date.valueOf())
		if (distance <= bestDistance) {
			best = magnet
			bestDistance = distance
		}
	}
	return best
}

function roundToMinute(date: Date): Date {
	return new Date(Math.round(date.valueOf() / MINUTE) * MINUTE)
}

/** Minutes since the local midnight, as a fraction (keeps the seconds). */
function minutesOfDay(date: Date): number {
	return (date.valueOf() - startOfDay(date).valueOf()) / MINUTE
}

function atMinutesOfDay(day: Date, minutes: number): Date {
	return new Date(startOfDay(day).valueOf() + minutes * MINUTE)
}

/** Nearest grid line; the grid counts from the local midnight. */
function toGrid(date: Date, stepMinutes: number): Date {
	const minutes = Math.round(minutesOfDay(date) / stepMinutes) * stepMinutes
	return atMinutesOfDay(date, minutes)
}

/** The grid line starting the step that holds `date`. */
function gridFloor(date: Date, stepMinutes: number): Date {
	const minutes = Math.floor(minutesOfDay(date) / stepMinutes) * stepMinutes
	return atMinutesOfDay(date, minutes)
}

/**
 * A block never gets shorter than one step (never zero-length), and a
 * running clock's start never passes now. A running clock moved or ended
 * anywhere but now is finished there, past now too, to plan time ahead;
 * one that would end right at now (where its end snaps) is left running
 * as it was.
 */
function constrain(
	original: ClockTimes,
	edge: DragEdge,
	proposed: ClockTimes,
	options: SnapOptions
): ClockTimes {
	const minimum = (options.free ? 1 : options.stepMinutes) * MINUTE
	if (edge === 'start') {
		const end = original.end ?? options.now
		const latest = end.valueOf() - minimum
		return proposed.start.valueOf() > latest
			? { start: new Date(latest), end: original.end }
			: proposed
	}
	let constrained = proposed
	if (edge === 'end' && proposed.end) {
		const earliest = original.start.valueOf() + minimum
		if (proposed.end.valueOf() < earliest) {
			constrained = { start: original.start, end: new Date(earliest) }
		}
	}
	const endsNow =
		!constrained.end || constrained.end.valueOf() === options.now.valueOf()
	return original.end === null && endsNow ? original : constrained
}

/**
 * Keyboard nudge: the edge (both for a move) goes to the next grid line in
 * that direction, with the same limits as a drag but no magnets.
 */
export function nudgeTimes(
	original: ClockTimes,
	edge: DragEdge,
	direction: 1 | -1,
	stepMinutes: number,
	now: Date
): ClockTimes {
	const options: SnapOptions = {
		stepMinutes,
		magnets: [],
		magnetMs: 0,
		free: false,
		now,
	}
	const from = edge === 'end' ? (original.end ?? now) : original.start
	const deltaMs =
		nextGridLine(from, stepMinutes, direction).valueOf() - from.valueOf()
	const shift = (date: Date) => new Date(date.valueOf() + deltaMs)
	const proposed: ClockTimes =
		edge === 'start'
			? { start: shift(original.start), end: original.end }
			: edge === 'end'
				? { start: original.start, end: shift(from) }
				: {
						start: shift(original.start),
						end: shift(original.end ?? now),
					}
	return constrain(original, edge, proposed, options)
}

function nextGridLine(
	date: Date,
	stepMinutes: number,
	direction: 1 | -1
): Date {
	const minutes = minutesOfDay(date) / stepMinutes
	const line =
		direction === 1
			? (Math.floor(minutes) + 1) * stepMinutes
			: (Math.ceil(minutes) - 1) * stepMinutes
	return atMinutesOfDay(date, line)
}

export function sameTimes(a: ClockTimes, b: ClockTimes): boolean {
	return (
		a.start.valueOf() === b.start.valueOf() &&
		(a.end?.valueOf() ?? null) === (b.end?.valueOf() ?? null)
	)
}

// ----- writing -----

/** The note with one clock line retimed; null when that clock is gone. */
export function retimeClock(
	content: string,
	day: Date,
	key: ClockKey,
	times: ClockTimes
): string | null {
	const note = new TaskNote(content, day)
	const clock = note.findClock(key)
	if (!clock) return null
	note.setClockTimes(clock, times)
	return note.toString()
}

/**
 * The note with the running clock `key` ended at `end` and its task ticked,
 * in one write. Null when the clock is gone.
 */
export function finishClock(
	content: string,
	day: Date,
	key: ClockKey,
	end: Date
): string | null {
	const note = new TaskNote(content, day)
	const clock = note.findClock(key)
	if (!clock) return null
	note.setClockTimes(clock, { start: clock.start, end })
	const task = note.findTask(key.taskName)
	if (task) note.setTicked(task, true)
	return note.toString()
}

/**
 * The clock drawn by dragging over empty space from `anchor` to `pointer`,
 * either way: both ends snap like a dragged edge and the clock is at least
 * one step long. It may lie after now, to plan time ahead; it is cut at
 * `until`, the end of the timeline. Null when nothing that long fits
 * before it.
 */
export function drawnTimes(
	anchor: Date,
	pointer: Date,
	options: SnapOptions,
	until: Date
): FinishedClockTimes | null {
	const minimum = (options.free ? 1 : options.stepMinutes) * MINUTE
	const from = snap(anchor, options).valueOf()
	const to = snap(pointer, options).valueOf()
	let start = Math.min(from, to)
	let end = Math.max(from, to)
	if (end - start < minimum) {
		if (to < from) start = end - minimum
		else end = start + minimum
	}
	end = Math.min(end, until.valueOf())
	if (end - start < minimum) return null
	return { start: new Date(start), end: new Date(end) }
}

export const CLICKED_CLOCK_MINUTES = 30

/**
 * The clock a click on empty space adds, 30 minutes from where clicked.
 * It starts on the grid line above the pointer rather than the nearest one,
 * so the new block covers the spot clicked; a magnet within reach wins, to
 * follow a clock. Unlike a drawn clock it may lie after now, to plan time
 * ahead. It is cut at `until`, the end of the timeline; null when not even
 * a step fits before it.
 */
export function clickedTimes(
	at: Date,
	options: SnapOptions,
	until: Date
): FinishedClockTimes | null {
	const minimum = (options.free ? 1 : options.stepMinutes) * MINUTE
	const start = clickedTime(at, options).valueOf()
	const end = Math.min(start + CLICKED_CLOCK_MINUTES * MINUTE, until.valueOf())
	if (end - start < minimum) return null
	return { start: new Date(start), end: new Date(end) }
}

/**
 * The times of a block of a known length dropped with its start at the
 * pointer: snapped like a moved one, and kept before `until`, the end of the
 * timeline.
 */
export function droppedTimes(
	at: Date,
	minutes: number,
	options: SnapOptions,
	until: Date
): FinishedClockTimes {
	const length = minutes * MINUTE
	const end = new Date(at.valueOf() + length)
	const times = movedTimes({ start: at, end }, 0, options)
	return times.end <= until
		? times
		: { start: new Date(until.valueOf() - length), end: until }
}

/**
 * The time a click on empty space points at: the grid line above the
 * pointer, or a magnet within reach (a whole minute, Alt held).
 */
function clickedTime(at: Date, options: SnapOptions): Date {
	return options.free
		? new Date(Math.floor(at.valueOf() / MINUTE) * MINUTE)
		: (magnetFor(at, options) ?? gridFloor(at, options.stepMinutes))
}

/** An entry of the menu of empty timeline space. */
export type EmptySpaceAction =
	| { kind: 'add'; label: string; times: FinishedClockTimes }
	| { kind: 'mark'; label: string; mark: DayMark; at: Date }

/** The start and end of day, and how far each may go. */
export type EmptySpaceMarks = Record<
	DayMark,
	{ recorded: Date | null; bounds: MarkBounds }
>

/**
 * What a right-click on empty timeline space offers, at the time a click
 * there points at: adding a block (as a click does), starting or ending the
 * day there. A start or end is offered only within its `bounds` (those of
 * dragging its line) and when it moves it.
 */
export function emptySpaceActions(
	at: Date,
	options: SnapOptions,
	until: Date,
	marks: EmptySpaceMarks,
	addLabel = 'Add a clock at'
): EmptySpaceAction[] {
	const time = clickedTime(at, options)
	const shown = formatTimeOfDay(time)
	const actions: EmptySpaceAction[] = []
	const times = clickedTimes(at, options, until)
	if (times) {
		actions.push({ kind: 'add', label: `${addLabel} ${shown}`, times })
	}
	for (const mark of ['start', 'end'] as const) {
		const { recorded, bounds } = marks[mark]
		if (recorded?.valueOf() === time.valueOf()) continue
		if (bounds.min && time < bounds.min) continue
		if (bounds.max && time > bounds.max) continue
		actions.push({
			kind: 'mark',
			label: `${mark === 'start' ? 'Start' : 'End'} the day at ${shown}`,
			mark,
			at: time,
		})
	}
	return actions
}

/**
 * A task to give a new clock: found by name, or added with these tags and
 * the targets of these goals.
 */
export type ClockTarget = { name: string; tags: string[]; goals?: Goal[] }

/**
 * The note with a finished clock for the task, placed among its clocks in
 * time order; the task line is added after the last task when missing.
 */
export function addClock(
	content: string,
	day: Date,
	target: ClockTarget,
	times: ClockTimes
): string {
	const note = new TaskNote(content, day)
	const task =
		note.findTask(target.name) ??
		note.insertTask(target.name, target.tags, target.goals)
	note.addClock(task, times.start, times.end)
	return note.toString()
}

/**
 * The note without the clock, its task line kept; null when the clock is no
 * longer there.
 */
export function removeClock(
	content: string,
	day: Date,
	key: ClockKey
): string | null {
	const note = new TaskNote(content, day)
	const clock = note.findClock(key)
	if (!clock) return null
	note.removeClock(clock)
	return note.toString()
}

/**
 * The note with the clock moved to another task (added to the note when
 * missing), its times kept and placed among the target's clocks in time
 * order. Null when the clock is no longer there, when the target is its own
 * task, or when a running clock would make a task already running run twice.
 */
export function moveClock(
	content: string,
	day: Date,
	key: ClockKey,
	target: ClockTarget
): string | null {
	if (target.name === key.taskName) return null
	const note = new TaskNote(content, day)
	const clock = note.findClock(key)
	if (!clock) return null
	if (!clock.end && runningNames(note.tasks).has(target.name)) return null
	note.removeClock(clock)
	const task =
		note.findTask(target.name) ??
		note.insertTask(target.name, target.tags, target.goals)
	note.addClock(task, clock.start, clock.end)
	return note.toString()
}

/**
 * The tasks a clock may move to: any other one, but only those not running
 * for a running clock.
 */
export function moveTargets(key: ClockKey, tasks: Task[]): Task[] {
	const running = runningNames(tasks)
	return tasks.filter(
		(task) => task.name !== key.taskName && (key.end || !running.has(task.name))
	)
}

// A name may head several lines, and the task runs when any of them does.
function runningNames(tasks: Task[]): Set<string> {
	return new Set(tasks.filter(isRunning).map((task) => task.name))
}

/** What the menu of a block offers for its clock line. */
export type ClockAction = 'open' | 'reopen' | 'duplicate' | 'move' | 'delete'

/**
 * The actions on a block's clock line. Removing the end (the clock runs
 * again) is offered on the task's latest clock only, while none of its
 * clocks runs: an earlier clock running up to now would cover the later
 * ones, and a task runs once at a time. Duplicating a running clock copies
 * it up to now, as a finished clock: a second running one would make the
 * other task run too.
 */
export function clockActions(
	block: TimelineBlock,
	blocks: TimelineBlock[]
): ClockAction[] {
	const others = blocks.filter(
		(other) =>
			other.key.taskName === block.key.taskName && other.id !== block.id
	)
	const reopenable =
		!block.running &&
		others.every((other) => !other.running && other.start < block.start)
	const actions: ClockAction[] = ['open']
	if (reopenable) actions.push('reopen')
	actions.push('duplicate', 'move', 'delete')
	return actions
}

/** `🗑️ Deleted "Deep work" 09:00–10:30`, shown with the undo button. */
export function describeClockDeleted(name: string, times: ClockTimes): string {
	return `${NOTICE_ICON.remove} Deleted ${noticeTask(name)} ${formatRange(times)}`
}

/** `➕ Added "Deep work" 09:00–10:30`, shown with the undo button. */
export function describeClockAdded(name: string, times: ClockTimes): string {
	return `${NOTICE_ICON.add} Added ${noticeTask(name)} ${formatRange(times)}`
}

/**
 * The note's day over its timeline, `Fri 11th Dec`, in Obsidian's language:
 * short, to leave the toolbar's width to its controls.
 */
export function formatTimelineDay(day: Date): string {
	return moment(day).format('ddd Do MMM')
}

export function formatTimeOfDay(date: Date): string {
	return formatClockMinutes(date.getHours() * 60 + date.getMinutes())
}

/**
 * `➕ Duplicated "Deep work" 09:00–10:30 as "Email"`, followed by the copy's
 * times when they differ; shown with the undo button.
 */
export function describeClockDuplicated(
	source: ClockKey,
	target: string,
	times: ClockTimes
): string {
	const copy = sameTimes(source, times)
		? noticeTask(target)
		: `${noticeTask(target)} ${formatRange(times)}`
	return `${NOTICE_ICON.add} Duplicated ${noticeTask(source.taskName)} ${formatRange(source)} as ${copy}`
}

/** `⤴️ Moved "Deep work" 09:00–10:30 to "Email"`, shown with the undo button. */
export function describeClockMoved(source: ClockKey, target: string): string {
	return `${NOTICE_ICON.move} Moved ${noticeTask(source.taskName)} ${formatRange(source)} to ${noticeTask(target)}`
}

export function formatRange(times: ClockTimes): string {
	const end = times.end ? formatTimeOfDay(times.end) : 'now'
	return `${formatTimeOfDay(times.start)}–${end}`
}

/** `✏️ "Deep work" 09:00–10:30 → 09:15–10:30`, shown with the undo button. */
export function describeClockEdit(
	name: string,
	before: ClockTimes,
	after: ClockTimes
): string {
	return `${NOTICE_ICON.edit} ${noticeTask(name)} ${formatRange(before)} → ${formatRange(after)}`
}

/** What a block says, from the most to the least important part. */
export function blockLabel(block: TimelineBlock): {
	range: string
	duration: string
} {
	return {
		range: formatRange({
			start: block.start,
			end: block.running ? null : block.end,
		}),
		duration: formatHoursMinutes(
			Math.max(0, getMinutesBetween(block.start, block.end))
		),
	}
}
