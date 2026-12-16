import { Platform } from 'obsidian'
import type { FinishedClockTimes } from 'core/model/types/tasks'
import type { DailyLog } from 'core/notes/dailyLogs'
import {
	blockId,
	clockActions,
	formatTimeOfDay,
	type ClockAction,
} from 'core/tracking/timeline'
import type TaskTimeTracker from 'main'
import { TEST_IDS } from 'app/kit/testIds'
import { openNoteAtLine } from 'app/notes/noteNavigation'
import {
	askPreviousDayEnd,
	promptFirstDayStart,
} from 'app/tracking/frontmatterTime'
import type { BlockAction, LaneKind } from './laneKind'
import {
	addClockLine,
	deleteClockLine,
	copyClockLine,
	duplicateClockLine,
	moveClockLine,
	retimeClockLine,
} from './timelineEdits'

/** The lane of the note's clocks. */
export function clockLane(plugin: TaskTimeTracker, log: DailyLog): LaneKind {
	const { file } = log
	return {
		testId: TEST_IDS.timelineLanes,
		idOf: blockId,
		labelOf: (block) => {
			const end = block.running ? 'now' : formatTimeOfDay(block.end)
			return `${block.key.taskName}, ${formatTimeOfDay(block.start)} to ${end}`
		},
		progressOf: () => null,
		isProposed: () => false,
		isEditable: () => true,
		detailsOf: () => [],
		addLabel: 'Add a clock at',
		emptyHint: Platform.isMobile
			? 'Tap to add a clock, or hold and drag to draw one'
			: 'Click to add a clock, or drag to draw one',
		retime: (key, times) =>
			retimeClockLine(plugin, file, key, times, { notify: false }),
		add: (times) => addClockLine(plugin, file, times),
		afterAdd: (times) => askFirstDay(plugin, log, times),
		copy: async (source, times) => {
			await copyClockLine(plugin, file, source, times)
		},
		actions: (block, key, blocks, retime) => {
			const entries: Record<ClockAction, BlockAction> = {
				open: {
					title: 'Go to clock line',
					icon: 'file-text',
					run: () => void openNoteAtLine(plugin, file.path, block.lineIndex),
				},
				reopen: {
					title: 'Remove end time',
					icon: 'play',
					run: () => retime({ start: key.start, end: null }),
				},
				duplicate: {
					title: 'Duplicate as…',
					icon: 'copy',
					run: () =>
						void duplicateClockLine(
							plugin,
							file,
							{ ...key, end: block.end },
							{ start: key.start, end: block.end }
						),
				},
				move: {
					title: 'Migrate to…',
					icon: 'move',
					run: () => void moveClockLine(plugin, file, key),
				},
				delete: {
					title: 'Delete clock line',
					icon: 'trash-2',
					warning: true,
					run: () => void deleteClockLine(plugin, file, key),
				},
			}
			return clockActions(block, blocks).map((action) => entries[action])
		},
	}
}

/**
 * The note's first clock starts its day as the tracker's does: it asks for
 * the day before's missing end, then, on a day without a start, when the day
 * started. `log` is the note as it was before that clock.
 */
async function askFirstDay(
	plugin: TaskTimeTracker,
	{ date, file, tasks, dayStart }: DailyLog,
	times: FinishedClockTimes
): Promise<void> {
	if (tasks.some((task) => task.clocks.length > 0)) return
	const target = { date, path: file.path, file }
	await askPreviousDayEnd(plugin, target)
	if (!dayStart) await promptFirstDayStart(plugin, target, times.start)
}
