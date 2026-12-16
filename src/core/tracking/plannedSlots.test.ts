import { describe, expect, it } from 'vitest'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import {
	addSlot,
	defaultSlotStart,
	describeSlotDuplicated,
	describeSlotEdit,
	moveSlot,
	removeSlot,
	retimeSlot,
	slotActions,
	slotBlocks,
	splitSlot,
	splitTime,
	typedSlotFloor,
} from './plannedSlots'
import { sameTaskOverlaps, timelineBlocks } from './timeline'

const NOTE_DAY = new Date(2026, 7, 3)
const at = (h: number, m = 0) => new Date(2026, 7, 3, h, m)

const note = [
	'- [ ] Report #work',
	'      goal: 3h',
	'      note: For Monday',
	'      plan: 09:00 - 10:30',
	'      plan: 14:00 - 15:00',
	'      clock: 09:20 - 11:15',
	'- [ ] Email',
	'      clock: 11:15 - now',
].join('\n')

const key = { taskName: 'Report', start: at(9), end: at(10, 30) }
const linesOf = (content: string | null) => content?.split('\n')

describe('slotBlocks', () => {
	it('gives every slot a block of its own, in start order, apart from the clocks', () => {
		const tasks = parseTasks(
			[
				'- [ ] Report',
				'      plan: 14:00 - 15:00',
				'      clock: 09:00 - 10:00',
				'- [ ] Email',
				'      plan: 09:00 - 10:00',
				'      plan: 09:00 - 10:00',
			],
			NOTE_DAY
		)
		const blocks = slotBlocks(tasks)
		expect(
			blocks.map((block) => [block.key.taskName, block.lineIndex])
		).toEqual([
			['Email', 4],
			['Email', 5],
			['Report', 1],
		])
		const ids = [...blocks, ...timelineBlocks(tasks, at(12))].map(
			(block) => block.id
		)
		expect(new Set(ids).size).toBe(4)
	})

	it('flags the slots of one task that overlap, not those of two', () => {
		const blocks = slotBlocks(
			parseTasks(
				[
					'- [ ] Report',
					'      plan: 09:00 - 10:00',
					'      plan: 09:30 - 11:00',
					'- [ ] Email',
					'      plan: 09:00 - 12:00',
				],
				NOTE_DAY
			)
		)
		expect(sameTaskOverlaps(blocks).size).toBe(2)
	})
})

describe('editing a slot', () => {
	it('retimes it, its task’s slots kept in order and its clocks untouched', () => {
		const moved = retimeSlot(note, NOTE_DAY, key, {
			start: at(16),
			end: at(17, 30),
		})
		expect(linesOf(moved)?.slice(0, 6)).toEqual([
			'- [ ] Report #work',
			'      goal: 3h',
			'      note: For Monday',
			'      plan: 14:00 - 15:00',
			'      plan: 16:00 - 17:30',
			'      clock: 09:20 - 11:15',
		])
	})

	it('adds one to a task of the note, or with a new task line', () => {
		const times = { start: at(12), end: at(12, 30) }
		const email = { name: 'Email', tags: [] }
		expect(linesOf(addSlot(note, NOTE_DAY, email, times))?.slice(6)).toEqual([
			'- [ ] Email',
			'      plan: 12:00 - 12:30',
			'      clock: 11:15 - now',
		])
		const walk = { name: 'Walk', tags: ['#health'] }
		expect(linesOf(addSlot(note, NOTE_DAY, walk, times))?.slice(8)).toEqual([
			'- [ ] Walk #health',
			'      plan: 12:00 - 12:30',
		])
	})

	it('removes it, keeping the task line', () => {
		expect(
			linesOf(
				removeSlot('- [ ] Walk\n      plan: 12:00 - 12:30', NOTE_DAY, {
					taskName: 'Walk',
					start: at(12),
					end: at(12, 30),
				})
			)
		).toEqual(['- [ ] Walk'])
	})

	it('moves it to another task with its times', () => {
		const moved = moveSlot(note, NOTE_DAY, key, { name: 'Email', tags: [] })
		expect(linesOf(moved)).toEqual([
			'- [ ] Report #work',
			'      goal: 3h',
			'      note: For Monday',
			'      plan: 14:00 - 15:00',
			'      clock: 09:20 - 11:15',
			'- [ ] Email',
			'      plan: 09:00 - 10:30',
			'      clock: 11:15 - now',
		])
	})

	it('cuts it in two that touch', () => {
		const at945 = splitTime(key)!
		expect(linesOf(splitSlot(note, NOTE_DAY, key, at945))?.slice(3, 6)).toEqual(
			[
				'      plan: 09:00 - 09:45',
				'      plan: 09:45 - 10:30',
				'      plan: 14:00 - 15:00',
			]
		)
	})

	it('writes nothing once the slot changed elsewhere', () => {
		const gone = { ...key, end: at(11) }
		const times = { start: at(12), end: at(13) }
		const email = { name: 'Email', tags: [] }
		expect(retimeSlot(note, NOTE_DAY, gone, times)).toBeNull()
		expect(removeSlot(note, NOTE_DAY, gone)).toBeNull()
		expect(moveSlot(note, NOTE_DAY, gone, email)).toBeNull()
		expect(splitSlot(note, NOTE_DAY, gone, at(10))).toBeNull()
		// Nor when it would move to its own task.
		const own = { name: 'Report', tags: [] }
		expect(moveSlot(note, NOTE_DAY, key, own)).toBeNull()
	})
})

describe('splitTime', () => {
	it('cuts a long slot on five minutes, a short one on the minute', () => {
		expect(splitTime({ start: at(9), end: at(9, 45) })).toEqual(at(9, 20))
		expect(splitTime({ start: at(9, 50), end: at(11) })).toEqual(at(10, 25))
		expect(splitTime({ start: at(9), end: at(9, 15) })).toEqual(at(9, 7))
	})

	it('has nowhere to cut a slot of a minute', () => {
		expect(splitTime({ start: at(9), end: at(9, 1) })).toBeNull()
	})
})

describe('slotActions', () => {
	const tasks = parseTasks(
		[...note.split('\n'), '      plan: 16:00 - 16:30'],
		NOTE_DAY
	)
	const [report, , email] = slotBlocks(tasks)

	it('offers to start a task not running, on the day tracked only', () => {
		expect(slotActions(report!, tasks, true)).toEqual([
			'start',
			'split',
			'duplicate',
			'move',
			'delete',
			'open',
		])
		expect(slotActions(email!, tasks, true)).not.toContain('start')
		expect(slotActions(report!, tasks, false)).not.toContain('start')
	})
})

describe('the notices of the plan', () => {
	it('say it is the plan that changed', () => {
		const times = { start: at(9, 15), end: at(10, 45) }
		expect(plainNoticeText(describeSlotEdit(key, times))).toBe(
			'✏️ Planned "Report" 09:00–10:30 → 09:15–10:45'
		)
	})

	it('give the times of a copy when they differ', () => {
		const times = { start: at(11), end: at(12, 30) }
		expect(plainNoticeText(describeSlotDuplicated(key, 'Email', key))).toBe(
			'➕ Duplicated the planned slot of "Report" 09:00–10:30 as "Email"'
		)
		expect(plainNoticeText(describeSlotDuplicated(key, 'Email', times))).toBe(
			'➕ Duplicated the planned slot of "Report" 09:00–10:30 as "Email" 11:00–12:30'
		)
	})
})

describe('defaultSlotStart', () => {
	const planned = parseTasks(
		['- [ ] Report', '      plan: 14:00 - 15:02'],
		NOTE_DAY
	)

	it('follows the last slot of the day, on five minutes', () => {
		expect(defaultSlotStart(planned, NOTE_DAY, at(8), at(10))).toEqual(
			at(15, 5)
		)
	})

	it('never opens before now on the day itself', () => {
		expect(defaultSlotStart(planned, NOTE_DAY, at(8), at(16, 11))).toEqual(
			at(16, 15)
		)
		expect(defaultSlotStart([], NOTE_DAY, at(8), at(23, 58))).toEqual(
			at(23, 58)
		)
	})

	it('opens a later day at its start, else at 09:00', () => {
		const before = new Date(2026, 7, 2, 20)
		expect(defaultSlotStart([], NOTE_DAY, at(7, 30), before)).toEqual(at(7, 30))
		expect(defaultSlotStart([], NOTE_DAY, null, before)).toEqual(at(9))
	})

	it('opens at now past midnight, on a day that goes on', () => {
		const pastMidnight = new Date(2026, 7, 4, 0, 30)
		expect(defaultSlotStart(planned, NOTE_DAY, at(8), pastMidnight)).toEqual(
			pastMidnight
		)
	})
})

describe('typedSlotFloor', () => {
	it('reads a time before the opening as the night after, past midnight only', () => {
		expect(typedSlotFloor(NOTE_DAY, at(8), at(23, 50))).toBeNull()
		const pastMidnight = new Date(2026, 7, 4, 0, 30)
		expect(typedSlotFloor(NOTE_DAY, at(8), pastMidnight)).toEqual(at(8))
		expect(typedSlotFloor(NOTE_DAY, null, pastMidnight)).toEqual(at(9))
	})
})
