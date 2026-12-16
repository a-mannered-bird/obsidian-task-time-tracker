import { Platform } from 'obsidian'
import { isRunning } from 'core/model/note'
import { describeTaskPlan, type DayPlan } from 'core/model/plannedTime'
import type { DailyLog } from 'core/notes/dailyLogs'
import {
	isSlotKey,
	slotActions,
	slotBlockId,
	splitTime,
	type SlotAction,
} from 'core/tracking/plannedSlots'
import { formatTimeOfDay, type TimelineBlock } from 'core/tracking/timeline'
import { taskChoice } from 'core/tracking/toggle'
import type TaskTimeTracker from 'main'
import { TEST_IDS } from 'app/kit/testIds'
import { openNoteAtLine } from 'app/notes/noteNavigation'
import { startTask } from 'app/tracking/trackerActions'
import type { BlockAction, LaneKind } from './laneKind'
import {
	addPlanLine,
	deletePlanLine,
	copyPlanLine,
	duplicatePlanLine,
	movePlanLine,
	retimePlanLine,
	splitPlanLine,
} from './slotEdits'

/**
 * The lane of the note's planned slots. `live`: the note is the one being
 * tracked, so a slot's task can be started.
 */
export function planLane(
	plugin: TaskTimeTracker,
	log: DailyLog,
	plan: DayPlan,
	live: boolean
): LaneKind {
	const { file, tasks } = log
	const progressOf = (block: TimelineBlock) =>
		plan.tasks
			.get(block.key.taskName)
			?.slots.find(({ slot }) => slot.lineIndex === block.lineIndex) ?? null
	return {
		testId: TEST_IDS.timelinePlanLane,
		idOf: slotBlockId,
		labelOf: (block) => {
			const done = progressOf(block)?.done ? ', done' : ''
			return `Planned: ${block.key.taskName}, ${formatTimeOfDay(block.start)} to ${formatTimeOfDay(block.end)}${done}`
		},
		progressOf,
		isProposed: () => false,
		isEditable: () => true,
		detailsOf: (block) => {
			const task = plan.tasks.get(block.key.taskName)
			return task ? [describeTaskPlan(task)] : []
		},
		addLabel: 'Plan a task at',
		emptyHint: Platform.isMobile
			? 'Tap to plan a task, or hold and drag to draw its slot'
			: 'Click to plan a task, or drag to draw its slot',
		retime: async (key, { start, end }) =>
			isSlotKey(key) && end !== null
				? retimePlanLine(plugin, file, key, { start, end })
				: false,
		add: (times) => addPlanLine(plugin, file, times),
		copy: async (source, times) => {
			await copyPlanLine(plugin, file, source, times)
		},
		actions: (block, key) => {
			if (!isSlotKey(key)) return []
			const { taskName } = key
			const entries: Record<SlotAction, BlockAction> = {
				start: {
					title: 'Start now',
					icon: 'play',
					run: () => {
						const task = tasks.find(({ name }) => name === taskName)
						if (!task) return
						const mode = tasks.some(isRunning) ? 'switch' : 'start'
						void startTask(plugin, taskChoice(task), mode)
					},
				},
				split: {
					title: 'Split slot',
					icon: 'scissors',
					run: () => {
						const at = splitTime(key)
						if (at) void splitPlanLine(plugin, file, key, at)
					},
				},
				duplicate: {
					title: 'Duplicate as…',
					icon: 'copy',
					run: () => void duplicatePlanLine(plugin, file, key, key),
				},
				move: {
					title: 'Migrate to…',
					icon: 'move',
					run: () => void movePlanLine(plugin, file, key),
				},
				delete: {
					title: 'Delete slot',
					icon: 'trash-2',
					warning: true,
					run: () => void deletePlanLine(plugin, file, key),
				},
				open: {
					title: 'Go to line',
					icon: 'file-text',
					run: () => void openNoteAtLine(plugin, file.path, block.lineIndex),
				},
			}
			return slotActions(block, tasks, live).map((action) => entries[action])
		},
	}
}
