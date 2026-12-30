import { describe, expect, it } from 'vitest'
import { august, dayNote, statsContext } from 'test/statsNotes'
import type { DailyLog } from 'core/notes/dailyLogs'
import { StatsReader, type Reading, type StatsRules } from './evaluate'
import { parseSubject } from './subjects'
import { MEASURE_INFO, type MeasureId } from './measures'

const evening = august(20, 20, 0)

function reader(
	logs: DailyLog[],
	rules: Partial<StatsRules> = {}
): StatsReader {
	return new StatsReader(logs, {
		...statsContext(evening),
		skipEmptyDays: false,
		latestNote: null,
		...rules,
	})
}

/** The reading of a measure `of` a subject, as a block writes them. */
function ask(
	measure: MeasureId,
	of = '',
	rest: Partial<Reading> = {}
): Reading {
	const { on } = MEASURE_INFO[measure]
	const subject =
		of === '' && on === 'work'
			? { kind: 'all' as const }
			: parseSubject(of, on)!
	return { measure, subject, when: null, show: null, ...rest }
}

const days = (from: number, to: number) => ({
	start: august(from),
	end: august(to),
})

describe('time', () => {
	const logs = [
		dayNote(3, [
			'- [ ] Deep work #work',
			'      clock: 09:00 - 11:00',
			'- [ ] Email #work',
			'      clock: 10:30 - 11:30',
			'- [ ] Podcast #leisure',
			'      clock: 10:45 - 11:15',
		]),
		dayNote(5, [
			'- [ ] Deep work #work',
			'      clock: 09:00 - 10:00',
			'      clock: 09:30 - 10:30',
		]),
	]
	const time = (of: string, rest?: Partial<Reading>) =>
		reader(logs).read(ask('time', of, rest), days(3, 5)).value

	it('counts the overlapping clocks of a task, a tag or everything once', () => {
		// 2h on the 3rd, 09:00 to 10:30 on the 5th.
		expect(time('Deep work')).toBe(210)
		// 09:00 to 11:30, then 1h 30m.
		expect(time('#work')).toBe(240)
		expect(time('')).toBe(240)
	})

	it('splits a task into its time alone and shared', () => {
		// Shared from 10:30 to 11:00 on the 3rd.
		expect(time('Deep work', { when: { kind: 'alone' } })).toBe(180)
		expect(time('Deep work', { when: { kind: 'shared' } })).toBe(30)
	})

	it('counts a tag alone while only its own tasks run', () => {
		// Podcast ran alongside #work from 10:45 to 11:15.
		expect(time('#work', { when: { kind: 'alone' } })).toBe(210)
		expect(time('#work', { when: { kind: 'shared' } })).toBe(30)
	})

	it('counts everything alone while a single task runs', () => {
		// Alone 09:00–10:30 and 11:15–11:30, then the whole of the 5th.
		expect(time('', { when: { kind: 'alone' } })).toBe(195)
	})

	it('measures the time shared with a task or a tag', () => {
		expect(time('Deep work', { when: { kind: 'with', name: 'Email' } })).toBe(
			30
		)
		expect(
			time('Deep work', { when: { kind: 'with', name: '#leisure' } })
		).toBe(15)
		// A task is no partner of its own through its tag.
		expect(time('Email', { when: { kind: 'with', name: '#work' } })).toBe(30)
	})

	it('averages over every day, notes missing included', () => {
		// 210 minutes over the 3rd, the 4th (no note) and the 5th.
		expect(time('Deep work', { show: 'average' })).toBe(70)
		expect(time('Deep work', { show: 'highest' })).toBe(120)
		expect(time('Deep work', { show: 'median' })).toBe(90)
	})

	it('averages over the days with something logged when asked', () => {
		const logged = reader(logs, { skipEmptyDays: true })
		expect(
			logged.read(ask('time', 'Deep work', { show: 'average' }), days(3, 5))
				.value
		).toBe(105)
	})

	it('leaves the days to come out', () => {
		const early = reader(logs, { now: august(3, 23, 0) })
		expect(
			early.read(ask('time', 'Deep work', { show: 'average' }), days(3, 9))
				.value
		).toBe(120)
		expect(early.read(ask('time'), days(4, 9)).value).toBeNull()
	})

	it('counts a running clock up to now, each time anew', () => {
		const running = [dayNote(20, ['- [ ] Email', '      clock: 19:00 - now'])]
		expect(reader(running).read(ask('time'), days(20, 20)).value).toBe(60)
		expect(
			reader(running, { now: august(20, 20, 30) }).read(
				ask('time'),
				days(20, 20)
			).value
		).toBe(90)
	})

	it('counts the days with any time', () => {
		expect(
			reader(logs).read(ask('active days', 'Deep work'), days(1, 9)).value
		).toBe(2)
		expect(
			reader(logs).read(ask('active days', 'Email'), days(1, 9)).value
		).toBe(1)
	})

	it('gives the share of all time and the part overlapping', () => {
		const read = reader(logs)
		expect(read.read(ask('share', 'Deep work'), days(3, 5)).value).toBe(87.5)
		// 30m of 3h 30m.
		expect(
			read.read(ask('overlap', 'Deep work'), days(3, 5)).value
		).toBeCloseTo(14.29, 2)
	})
})

describe('estimates', () => {
	const logs = [
		dayNote(3, [
			'- [x] Report #work',
			'      estimate: 1h',
			'      clock: 09:00 - 11:00',
			'- [ ] Slides #work',
			'      estimate: 3h',
			'      clock: 11:00 - 11:30',
		]),
		dayNote(4, [
			'- [x] Report #work',
			'      estimate: 3h',
			'      clock: 09:00 - 11:00',
			'- [x] Email #work',
			'      clock: 11:00 - 12:00',
		]),
	]

	it('adds up the estimates of the tasks', () => {
		expect(reader(logs).read(ask('estimate', '#work'), days(3, 5)).value).toBe(
			420
		)
		expect(
			reader(logs).read(ask('estimate', 'Email'), days(3, 5)).value
		).toBeNull()
	})

	it('compares totals, over completed tasks with an estimate only', () => {
		// Report took 4h for 4h estimated: 100%, not the average of 200% and
		// 67%. Slides is not done and Email had no estimate.
		expect(reader(logs).read(ask('accuracy', '#work'), days(3, 5)).value).toBe(
			100
		)
		expect(
			reader(logs).read(
				ask('accuracy', '#work', { show: 'highest' }),
				days(3, 5)
			).value
		).toBe(200)
	})
})

describe('the day', () => {
	const logs = [
		dayNote(3, ['- [ ] Email', '      clock: 09:00 - 12:00'], {
			start: august(3, 7, 0),
			end: august(3, 23, 0),
		}),
		dayNote(4, ['- [ ] Email', '      clock: 09:00 - 10:00'], {
			start: august(4, 8, 0),
		}),
		dayNote(5, [], { start: august(5, 9, 0), end: august(6, 0, 30) }),
	]
	const read = (measure: MeasureId, rest?: Partial<Reading>) =>
		reader(logs).read(ask(measure, '', rest), days(3, 5)).value

	it('leaves a day over without an end out of unlogged time and its length', () => {
		// 16h less 3h on the 3rd, 15h 30m on the 5th; the 4th was never ended.
		expect(read('unlogged')).toBe(13 * 60 + 15 * 60 + 30)
		expect(read('day length')).toBe((16 * 60 + 15.5 * 60) / 2)
	})

	it('averages the time off between a day and the next', () => {
		// 23:00 to 08:00; the 4th has no end, so the 5th's is unknown.
		expect(read('off time')).toBe(9 * 60)
	})

	it('averages the start and end of day, one past midnight after 24:00', () => {
		expect(read('day start')).toBe(8 * 60)
		expect(read('day end')).toBe((23 * 60 + 24.5 * 60) / 2)
		expect(read('day start', { show: 'lowest' })).toBe(7 * 60)
	})
})

describe('goals', () => {
	const logs = [
		dayNote(3, [
			'- [x] Study',
			'      goal: cards 60/50',
			'      clock: 09:00 - 10:00',
		]),
		dayNote(4, [
			'- [x] Study',
			'      goal: cards 20/50',
			'      clock: 09:00 - 10:00',
			'- [x] Walk dog',
			'      clock: 09:00 - 10:00',
		]),
		dayNote(5, [
			'- [x] Study',
			'      goal: cards 40',
			'      clock: 09:00 - 09:30',
		]),
		dayNote(6, ['- [ ] Study', '      goal: cards /50']),
		dayNote(7, [
			'- [x] Study',
			'      goal: cards 50/50',
			'      clock: 09:00 - 10:00',
		]),
	]
	const read = (
		measure: MeasureId,
		rest?: Partial<Reading>,
		span = days(3, 7)
	) => reader(logs).read(ask(measure, 'Study / cards', rest), span)

	it('adds up every result, with or without a target', () => {
		expect(read('result').value).toBe(170)
		expect(read('result', { show: 'average' }).value).toBe(42.5)
	})

	it('holds results against targets on the days with one', () => {
		expect(read('target').value).toBe(200)
		// 60 + 20 + 50 of 200.
		expect(read('progress').value).toBe(65)
	})

	it('counts the days met out of those judged', () => {
		expect(read('met')).toEqual({ value: 2, outOf: 4 })
	})

	it('counts the streak as it stands at the end, or the longest', () => {
		const streaky = [
			...[3, 4, 5].map((day) =>
				dayNote(day, ['- [ ] Read', '      goal: pages 9/9'])
			),
			dayNote(6, ['- [ ] Read', '      goal: pages 1/9']),
			dayNote(9, ['- [ ] Read', '      goal: pages 9/9']),
		]
		const streak = (rest?: Partial<Reading>, span = days(3, 9)) =>
			reader(streaky).read(ask('streak', 'Read / pages', rest), span).value
		expect(streak()).toBe(1)
		expect(streak({ show: 'highest' })).toBe(3)
		expect(streak({}, days(3, 4))).toBe(2)
	})

	it('ends a streak on days without the goal when they are not skipped', () => {
		const gap = [3, 4, 7].map((day) =>
			dayNote(day, ['- [ ] Read', '      goal: pages 9/9'])
		)
		const streak = (skipMissing: boolean) =>
			reader(gap, { skipMissing }).read(
				ask('streak', 'Read / pages'),
				days(3, 7)
			).value
		expect(streak(true)).toBe(3)
		expect(streak(false)).toBe(1)
	})

	it('measures the speed from totals, over the days with a result and time', () => {
		// 170 cards in 3h 30m.
		expect(read('speed').value).toBeCloseTo(48.57, 2)
	})

	it('keeps the days mostly spent alone, or with a task, for a speed', () => {
		// 150 cards in 2h 30m alone; 20 in 1h with the dog.
		expect(read('speed', { when: { kind: 'alone' } }).value).toBe(60)
		expect(
			read('speed', { when: { kind: 'with', name: 'Walk dog' } }).value
		).toBe(20)
	})

	it('has no speed for results that do not add up', () => {
		const paces = [
			dayNote(3, [
				'- [x] Run',
				'      goal: pace 5.6 min/km',
				'      clock: 09:00 - 10:00',
			]),
		]
		expect(
			reader(paces).read(ask('speed', 'Run / pace'), days(3, 3)).value
		).toBe(null)
	})

	it('averages results that are rates', () => {
		const paces = [
			dayNote(3, ['- [x] Run', '      goal: pace 5.6 min/km']),
			dayNote(4, ['- [x] Run', '      goal: pace 5.2 min/km']),
		]
		expect(
			reader(paces).read(ask('result', 'Run / pace'), days(3, 9)).value
		).toBe(5.4)
	})

	it('counts the days answered yes for a yes/no goal', () => {
		const answers = [
			dayNote(3, ['- [x] Run', '      goal: stretched yes/yes']),
			dayNote(4, ['- [x] Run', '      goal: stretched no/yes']),
			dayNote(5, ['- [x] Run', '      goal: stretched /yes']),
		]
		const of = (measure: MeasureId) =>
			reader(answers).read(ask(measure, 'Run / stretched'), days(3, 5))
		expect(of('result').value).toBe(1)
		expect(of('met')).toEqual({ value: 1, outOf: 3 })
		expect(of('progress').value).toBeCloseTo(33.33, 2)
	})

	it('reads the time goal of a task, and the goal of a tag', () => {
		const timed = [
			dayNote(
				3,
				[
					'- [x] Deep work #work',
					'      goal: 3h',
					'      clock: 09:00 - 12:00',
					'- [x] Email #work',
					'      clock: 11:00 - 13:00',
				],
				{ tagGoals: ['#work <3h30m'] }
			),
		]
		const met = (of: string) =>
			reader(timed).read(ask('met', of), days(3, 3)).value
		expect(met('Deep work / time')).toBe(1)
		// 09:00 to 13:00 is 4h, over the limit.
		expect(met('#work / time')).toBe(0)
	})

	it('has no figure for a goal the notes do not have', () => {
		expect(
			reader(logs).read(ask('result', 'Study / pages'), days(3, 7))
		).toEqual({ value: null })
		expect(reader(logs).unit(ask('result', 'Study / pages'))).toBeNull()
	})

	it('counts perfect days, the goals left out of them set apart', () => {
		const both = [
			dayNote(3, [
				'- [x] Read',
				'      goal: pages 9/9',
				'- [x] Run',
				'      goal: distance 1/5 km',
			]),
			dayNote(4, ['- [x] Read', '      goal: pages 9/9']),
			dayNote(5, ['- [x] Read']),
		]
		const met = (rules: Partial<StatsRules>) =>
			reader(both, rules).read(ask('met', 'perfect days'), days(3, 5))
		expect(met({})).toEqual({ value: 1, outOf: 2 })
		expect(
			met({ leftOut: [{ taskName: 'Run', metric: 'distance', unit: 'km' }] })
		).toEqual({ value: 2, outOf: 2 })
	})
})

describe('weekly goals', () => {
	const logs = [
		dayNote(3, ['- [ ] Run', '      goal: distance 10/20 km @week']),
		dayNote(6, ['- [ ] Run', '      goal: distance 12/20 km @week']),
		dayNote(11, ['- [ ] Run', '      goal: distance 5/20 km @week']),
		// The week's last target wins: 25 km.
		dayNote(14, ['- [ ] Run', '      goal: distance 6/25 km @week']),
	]
	const read = (
		measure: MeasureId,
		from: number,
		to: number,
		range = days(from, to)
	) =>
		reader(logs).read(ask(measure, 'Run / distance'), days(from, to), range)
			.value

	it('judges every week the range touches whole', () => {
		// 22 of 20, met; 11 of 25, missed.
		expect(
			reader(logs).read(ask('met', 'Run / distance'), days(5, 12))
		).toEqual({
			value: 1,
			outOf: 2,
		})
		expect(read('target', 5, 12)).toBe(45)
	})

	it('adds up only the days of the range for its results', () => {
		expect(read('result', 5, 12)).toBe(17)
	})

	it('puts a week in the step it ends in', () => {
		const range = days(1, 16)
		expect(read('met', 3, 9, range)).toBe(1)
		expect(read('met', 10, 16, range)).toBe(0)
	})

	it('means the shortest period unless one is written', () => {
		const both = [
			dayNote(3, [
				'- [ ] Run',
				'      goal: distance 6/5 km',
				'      goal: distance /30 km @week',
			]),
		]
		const target = (of: string) =>
			reader(both).read(ask('target', of), days(3, 9)).value
		expect(target('Run / distance')).toBe(5)
		expect(target('Run / distance @week')).toBe(30)
	})
})
