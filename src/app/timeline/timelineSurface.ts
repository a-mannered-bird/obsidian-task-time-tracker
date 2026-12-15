import type { ClockTimes } from 'core/model/types/tasks'
import type {
	SnapOptions,
	TimelineAxis,
	TimelineBlock,
} from 'core/tracking/timeline'

/** The hours the timeline draws, shared by the lanes laid over them. */
export type TimelineSurface = {
	readonly axis: TimelineAxis | null
	/** Pixels per hour. */
	readonly zoom: number
	/** The view's clock, ticking each minute. */
	readonly now: Date
	/**
	 * Where a running clock counts as ending while edited. A running clock
	 * of an older note ends at the real now, far past its axis: edited as
	 * ending at the axis end, its end can be dragged back onto the day to
	 * finish it.
	 */
	readonly editLimit: Date
	/** The times at the top and bottom of the view, kept as it scrolls. */
	readonly visible: { from: Date; to: Date } | null
	/** The time at a vertical position on screen. */
	timeAt(clientY: number): Date
	/** Position on the axis, pinned to its ends for times beyond them. */
	yOnAxis(date: Date): number
	fitsInAxis(times: ClockTimes): boolean
	/**
	 * How an edge dragged by `event` snaps: to the other `blocks`, to now and
	 * to `marks`, the recorded start and end of day by default.
	 */
	snapOptions(
		event: Pick<MouseEvent, 'altKey'>,
		blocks: TimelineBlock[],
		draggedId: string | null,
		marks?: (Date | null)[]
	): SnapOptions
}
