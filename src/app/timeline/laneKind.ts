import type {
	ClockKey,
	ClockTimes,
	FinishedClockTimes,
} from 'core/model/types/tasks'
import type { SlotProgress } from 'core/model/plannedTime'
import type { TimelineBlock } from 'core/tracking/timeline'

/** An entry of a block's menu. */
export type BlockAction = {
	title: string
	icon: string
	warning?: boolean
	run: () => void
}

/** A task dragged onto a lane, and the block it would make there. */
export type IncomingBlock = { taskName: string; times: FinishedClockTimes }

/**
 * What a lane of the timeline holds and how its blocks are written: a lane
 * only knows how to show, draw and drag them.
 */
export type LaneKind = {
	testId: string
	/** The id the block `id` gets once it is of this task and start. */
	idOf: (taskName: string, start: Date, id: string) => string
	/** Accessible name of a block: the task and its times. */
	labelOf: (block: TimelineBlock) => string
	/** How much of a planned slot is done; null for a clock. */
	progressOf: (block: TimelineBlock) => SlotProgress | null
	/** Not in the note yet: drawn faded. */
	isProposed: (block: TimelineBlock) => boolean
	/** Whether it can be moved and resized. */
	isEditable: (block: TimelineBlock) => boolean
	/** What a block's tooltip says under its times. */
	detailsOf: (block: TimelineBlock) => string[]
	/** The menu entry of empty space adding a block, before its time. */
	addLabel: string
	/** Shown in the middle of a view without a block. */
	emptyHint: string | null
	/** Write new times to a block's line. True when the note holds them. */
	retime: (key: ClockKey, times: ClockTimes, id: string) => Promise<boolean>
	/**
	 * Ask which task the drawn times are for, then write them. True when the
	 * note holds them. Null where nothing can be drawn.
	 */
	add: ((times: FinishedClockTimes) => Promise<boolean>) | null
	/** What follows once they are written and shown. */
	afterAdd?: (times: FinishedClockTimes) => Promise<void>
	/**
	 * Write a copy of the block at `times`, under the block's own task. Null
	 * where blocks cannot be copied.
	 */
	copy:
		| ((
				source: ClockKey & FinishedClockTimes,
				times: FinishedClockTimes
		  ) => Promise<void>)
		| null
	/**
	 * What a block's menu offers for its line. `retime` writes new times
	 * through the lane, which shows them at once.
	 */
	actions: (
		block: TimelineBlock,
		key: ClockKey,
		blocks: TimelineBlock[],
		retime: (times: ClockTimes) => void
	) => BlockAction[]
}
