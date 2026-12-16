import type { TFile } from 'obsidian'
import { describe, expect, it } from 'vitest'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import type { Interval } from 'core/model/types/tasks'
import { buildDailyLog } from 'core/notes/dailyLogs'
import {
	applyPlan,
	atMinutesFromMidnight,
	describeBudget,
	describeCandidate,
	describePlanAccepted,
	describeUnfit,
	isDayToPlan,
	minutesFromMidnight,
	planBudget,
	planChanges,
	proposedBlocks,
	proposePlan,
	slotCandidates,
	taskCandidate,
	usualDayEnd,
} from './planDay'
import { unscheduledTasks } from './suggestedLength'
import { formatRange } from './timeline'

const DAY = new Date(2026, 7, 20)
const at = (h: number, m = 0) => new Date(2026, 7, 20, h, m)
const NOON = at(12, 2)

const DAY_NOTE = [
	'- [ ] Report',
	'      plan: 09:00 - 10:30',
	'- [ ] Email',
	'      plan: 11:00 - 11:30',
	'      clock: 11:00 - 11:15',
	'- [ ] Call',
	'      plan: 13:00 - 13:30',
	'- [ ] Letters',
]

/** Every task not scheduled lasts `minutes`. */
function candidatesOf(lines: string[], now = NOON, minutes = 30) {
	const tasks = parseTasks(lines, DAY)
	const length = { minutes, fromGoal: false, history: [] }
	return {
		tasks,
		candidates: [
			...slotCandidates(tasks, now),
			...unscheduledTasks(tasks, DAY).map((task) =>
				taskCandidate(task, length)
			),
		],
	}
}

function propose(
	lines: string[],
	names: string[],
	{
		until = at(22),
		pinned = {},
		minutes,
		now = NOON,
	}: {
		until?: Date
		pinned?: Record<string, Interval>
		minutes?: number
		now?: Date
	} = {}
) {
	const { tasks, candidates } = candidatesOf(lines, now, minutes)
	const named = (id: string) =>
		candidates.find((candidate) => candidate.id === id)!.task.name
	const proposal = proposePlan({
		tasks,
		candidates,
		selected: new Set(
			candidates
				.filter(({ task }) => names.includes(task.name))
				.map(({ id }) => id)
		),
		pinned: new Map(
			candidates.flatMap(({ id, task }) => {
				const times = pinned[task.name]
				return times ? [[id, times] as const] : []
			})
		),
		from: now,
		until,
	})
	return {
		tasks,
		candidates,
		proposal,
		placed: [...proposal.times].map(
			([id, times]) => `${named(id)} ${formatRange(times)}`
		),
		unfit: proposal.unfit.map(named),
	}
}

describe('slotCandidates', () => {
	const slotsOf = (lines: string[], now = NOON) =>
		slotCandidates(parseTasks(lines, DAY), now).map((candidate) => [
			candidate.task.name,
			candidate.kind === 'slot' && candidate.slipped,
		])

	it('lists the slots without tracked time, slipped once their start passed', () => {
		expect(slotsOf(DAY_NOTE)).toEqual([
			['Report', true],
			['Call', false],
		])
	})

	it('waits for the minute after the start', () => {
		const lines = ['- [ ] Call', '      plan: 13:00 - 13:30']
		expect(slotsOf(lines, at(13))).toEqual([['Call', false]])
		expect(slotsOf(lines, at(13, 1))).toEqual([['Call', true]])
	})

	it('leaves out the slots of a ticked task', () => {
		expect(slotsOf(['- [x] Call', '      plan: 09:00 - 09:30'])).toEqual([])
	})

	it('takes the next slot of a task just started as under way', () => {
		expect(
			slotsOf(
				[
					'- [ ] Call',
					'      plan: 12:00 - 12:30',
					'      plan: 15:00 - 15:30',
					'      clock: 12:02 - now',
				],
				NOON
			)
		).toEqual([['Call', false]])
	})

	it('fills the slots with time tracked before them', () => {
		expect(
			slotsOf([
				'- [ ] Call',
				'      plan: 11:00 - 11:30',
				'      plan: 15:00 - 15:30',
				'      clock: 08:00 - 08:30',
			])
		).toEqual([['Call', false]])
	})
})

describe('isDayToPlan', () => {
	const file = { path: '2026-08-20.md' } as TFile
	const log = (lines: string[]) =>
		buildDailyLog(file, DAY, lines.join('\n'), {})
	const tracked = log(['- [ ] Report', '      clock: 22:00 - now'])

	it('takes today and later days, whatever they hold', () => {
		expect(isDayToPlan(log([]), false, NOON)).toBe(true)
		expect(isDayToPlan(log([]), false, new Date(2026, 7, 19, 21))).toBe(true)
	})

	it('takes yesterday past midnight only while its day goes on', () => {
		const pastMidnight = new Date(2026, 7, 21, 0, 30)
		expect(isDayToPlan(tracked, false, pastMidnight)).toBe(true)
		expect(isDayToPlan(tracked, true, pastMidnight)).toBe(false)
		expect(isDayToPlan(log(['- [ ] Report']), false, pastMidnight)).toBe(false)
	})
})

describe('usualDayEnd', () => {
	const ended = (day: number, dayEnd: Date | null) => ({
		date: new Date(2026, 7, day),
		dayEnd,
	})

	it('is 22:00 before any day has an end', () => {
		expect(usualDayEnd([ended(19, null)], DAY)).toBe(22 * 60)
	})

	it('is the median end of the days before, past midnight included', () => {
		const notes = [
			ended(17, new Date(2026, 7, 17, 18)),
			ended(18, new Date(2026, 7, 19, 0, 30)),
			ended(19, new Date(2026, 7, 19, 21)),
			ended(20, at(8)),
			ended(21, new Date(2026, 7, 21, 8)),
		]
		expect(usualDayEnd(notes, DAY)).toBe(21 * 60)
		expect(usualDayEnd(notes.slice(1, 2), DAY)).toBe(24 * 60 + 30)
	})

	it('reads the last ten days with an end, leaving mistyped dates out', () => {
		const notes = [
			...Array.from({ length: 5 }, (_, index) =>
				ended(index + 1, new Date(2026, 7, index + 1, 12))
			),
			...Array.from({ length: 10 }, (_, index) =>
				ended(index + 6, new Date(2026, 7, index + 6, 20))
			),
			ended(17, null),
			ended(18, new Date(2027, 7, 18, 12)),
		]
		expect(usualDayEnd(notes, DAY)).toBe(20 * 60)
	})
})

describe('minutes from midnight', () => {
	it('go both ways, past midnight too', () => {
		expect(minutesFromMidnight(DAY, at(22, 5))).toBe(1325)
		const late = new Date(2026, 7, 21, 0, 30)
		expect(minutesFromMidnight(DAY, late)).toBe(1470)
		expect(atMinutesFromMidnight(DAY, 1470)).toEqual(late)
	})
})

describe('proposePlan', () => {
	it('places what is selected in the first gaps long enough, around the rest', () => {
		// 12:05 to 13:00 is too short for the 90 minutes of Report.
		expect(propose(DAY_NOTE, ['Report', 'Letters']).placed).toEqual([
			'Report 13:30–15:00',
			'Letters 12:05–12:35',
		])
	})

	it('repacks the rest of the day when all is selected', () => {
		expect(propose(DAY_NOTE, ['Report', 'Call', 'Letters']).placed).toEqual([
			'Report 12:05–13:35',
			'Call 13:35–14:05',
			'Letters 14:05–14:35',
		])
	})

	it('leaves a slot partly done where it is', () => {
		const lines = [
			'- [ ] Email',
			'      plan: 12:00 - 13:00',
			'      clock: 12:00 - 12:01',
			'- [ ] Letters',
		]
		expect(propose(lines, ['Email', 'Letters']).placed).toEqual([
			'Letters 13:00–13:30',
		])
	})

	it('tells what does not fit, a shorter one still taking the room', () => {
		const { placed, unfit } = propose(DAY_NOTE, ['Report', 'Letters'], {
			until: at(14, 30),
		})
		expect(placed).toEqual(['Letters 12:05–12:35'])
		expect(unfit).toEqual(['Report'])
	})

	it('keeps the room of a slot that fits nowhere else', () => {
		const lines = [
			'- [ ] Letters',
			'      plan: 11:00 - 11:30',
			'- [ ] Report',
			'      plan: 12:10 - 13:10',
		]
		// Letters would take 12:05 to 12:35, leaving Report no hour before
		// 13:30: Report stays, and Letters has no room before it.
		const { placed, unfit } = propose(lines, ['Letters', 'Report'], {
			until: at(13, 30),
		})
		expect(placed).toEqual([])
		expect(unfit).toEqual(['Report', 'Letters'])
	})

	it('fits nothing once the time is past', () => {
		expect(propose(DAY_NOTE, ['Letters'], { until: at(11) })).toMatchObject({
			placed: [],
			unfit: ['Letters'],
		})
	})

	it('goes around a slot placed by hand, even past the end', () => {
		const { placed } = propose(DAY_NOTE, ['Call', 'Letters'], {
			until: at(20),
			pinned: { Call: { start: at(12, 5), end: at(12, 45) } },
		})
		expect(placed).toEqual(['Call 12:05–12:45', 'Letters 12:45–13:15'])
		expect(
			propose(DAY_NOTE, ['Letters'], {
				until: at(20),
				pinned: { Letters: { start: at(21), end: at(22) } },
			}).placed
		).toEqual(['Letters 21:00–22:00'])
	})

	it('ignores a slot placed by hand once it is not selected', () => {
		expect(
			propose(DAY_NOTE, ['Letters'], {
				pinned: { Call: { start: at(12, 5), end: at(12, 45) } },
			}).placed
		).toEqual(['Letters 12:05–12:35'])
	})
})

describe('proposedBlocks', () => {
	it('draws the result, each block keeping its id', () => {
		const { tasks, candidates, proposal } = propose(DAY_NOTE, [
			'Report',
			'Letters',
		])
		const blocks = proposedBlocks(tasks, candidates, proposal.times)
		expect(
			blocks.map((block) => `${block.key.taskName} ${formatRange(block)}`)
		).toEqual([
			'Email 11:00–11:30',
			'Letters 12:05–12:35',
			'Call 13:00–13:30',
			'Report 13:30–15:00',
		])
		expect(blocks.at(-1)?.id).toBe(candidates[0]?.id)
	})
})

describe('applyPlan', () => {
	const accept = (lines: string[], names: string[]) => {
		const { candidates, proposal } = propose(lines, names)
		const changes = planChanges(candidates, proposal.times)
		return { changes, after: applyPlan(lines.join('\n'), DAY, changes) }
	}

	it('moves and adds the slots in one go, the rest of the note left alone', () => {
		const { after } = accept(DAY_NOTE, ['Report', 'Letters'])
		expect(after?.split('\n')).toEqual([
			'- [ ] Report',
			'      plan: 13:30 - 15:00',
			'- [ ] Email',
			'      plan: 11:00 - 11:30',
			'      clock: 11:00 - 11:15',
			'- [ ] Call',
			'      plan: 13:00 - 13:30',
			'- [ ] Letters',
			'      plan: 12:05 - 12:35',
		])
	})

	it('moves a slot to where another of its task was', () => {
		const { after } = accept(
			[
				'- [ ] Report',
				'      plan: 11:05 - 12:05',
				'      plan: 12:05 - 13:05',
			],
			['Report']
		)
		expect(after?.split('\n')).toEqual([
			'- [ ] Report',
			'      plan: 12:05 - 13:05',
			'      plan: 13:05 - 14:05',
		])
	})

	it('has nothing to write for a slot proposed where it is', () => {
		const lines = ['- [ ] Call', '      plan: 12:05 - 12:35']
		expect(accept(lines, ['Call']).changes).toEqual([])
	})

	it('writes nothing when a slot to move is gone', () => {
		const { changes } = accept(DAY_NOTE, ['Report', 'Letters'])
		expect(applyPlan('- [ ] Report\n- [ ] Letters', DAY, changes)).toBeNull()
	})

	it('tells how much it planned and moved', () => {
		const told = (names: string[]) =>
			plainNoticeText(describePlanAccepted(accept(DAY_NOTE, names).changes))
		expect(told(['Letters'])).toBe('➕ Planned 1 task')
		expect(told(['Report', 'Call'])).toBe('✏️ Moved 2 planned slots')
		expect(told(['Report', 'Letters'])).toBe(
			'➕ Planned 1 task, moved 1 planned slot'
		)
	})
})

describe('texts', () => {
	it('set the free time left against the planned total', () => {
		const { tasks } = candidatesOf(DAY_NOTE)
		const slots = tasks.flatMap((task) => task.slots)
		// 12:02 to 22:00 without the 30 minutes of Call.
		expect(
			describeBudget(planBudget(slots, DAY, null, NOON, at(22)), at(22))
		).toBe('9h 28m free until 22:00 · 2h 30m planned')
		expect(
			describeBudget(planBudget([], DAY, null, NOON, at(12)), at(12))
		).toBe('0m free until 12:00')
	})

	it('count a later day from its opening', () => {
		const eve = new Date(2026, 7, 19, 23)
		expect(planBudget([], DAY, null, eve, at(22)).freeMinutes).toBe(13 * 60)
		expect(planBudget([], DAY, at(8), eve, at(22)).freeMinutes).toBe(14 * 60)
	})

	it('say of each candidate where it goes, or what it is', () => {
		const { candidates, proposal } = propose(DAY_NOTE, ['Report', 'Letters'], {
			until: at(14, 30),
		})
		expect(
			candidates.map((candidate) => describeCandidate(candidate, proposal))
		).toEqual([
			'09:00–10:30 · does not fit',
			'13:00–13:30',
			'30m → 12:05–12:35',
		])
		const none = { times: new Map(), unfit: [] }
		expect(describeCandidate(candidates[2]!, none)).toBe('new')
	})

	it('say how many do not fit', () => {
		expect(describeUnfit(0, at(22))).toBeNull()
		expect(describeUnfit(1, at(22))).toBe(
			'1 does not fit before 22:00 and stays as it is'
		)
		expect(describeUnfit(2, at(22))).toBe(
			'2 do not fit before 22:00 and stay as they are'
		)
	})
})
