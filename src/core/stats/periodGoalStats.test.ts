import type { TFile } from 'obsidian'
import { describe, expect, it } from 'vitest'
import { MONDAY_WEEKS } from 'test/periods'
import type { DailyLog } from 'core/notes/dailyLogs'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'
import { plainLine } from 'core/model/richText'
import {
	computeGoalStats,
	describeAchieved,
	describeJudgedPeriods,
	describeWithoutTarget,
	goalShare,
	streakDots,
	timeGoalRow,
	wholePeriodsSpan,
} from './goalStats'
import { buildGoalsTable } from './goalsTable'
import { periodValues, type ReadyComparison } from './progression'
import { computeRangeStats } from './stats'
import { buildStatsTable } from './statsTable'

// August 2026: Monday the 3rd, the 10th and the 17th start weeks.
const d = (day: number) => new Date(2026, 7, day)
const after = new Date(2026, 7, 20, 12, 0)

const log = (day: number, lines: string[], tagGoals: string[] = []) =>
	({
		date: d(day),
		file: { path: `2026-08-${day}.md` } as TFile,
		tasks: parseTasks(lines, d(day)),
		tagGoals: readTagGoals(tagGoals),
		dayStart: null,
		dayEnd: null,
	}) satisfies DailyLog

const clock = (from: string, to: string) => `      clock: ${from} - ${to}`

const range = { start: d(5), end: d(12) }

const runs = [
	log(3, ['- [ ] Run', '      goal: distance 10/20 km @week']),
	log(6, ['- [ ] Run', '      goal: distance 12/20 km @week']),
	log(11, ['- [ ] Run', '      goal: distance 5/20 km @week']),
	// The week's last target wins: 25 km.
	log(14, ['- [ ] Run', '      goal: distance 6/25 km @week']),
]

const rowOf = (logs: DailyLog[], now = after) =>
	computeGoalStats(logs, range, now, MONDAY_WEEKS)[0]!

describe('period goal rows', () => {
	it('judges every week the range touches whole, days outside it included', () => {
		const row = rowOf(runs)
		// The week of the 3rd: 10 + 12 = 22 of 20, met. The week of the 10th:
		// 5 + 6 = 11 of 25, missed.
		expect(row).toMatchObject({
			achieved: 33,
			target: 45,
			daysWithTarget: 2,
			daysMet: 1,
		})
		expect(describeAchieved(row)).toBe('33 / 45 km · 2 weeks')
		expect(goalShare(row)).toBe('73%')
		expect(streakDots(row, 'monday').map((dot) => dot.status)).toEqual([
			'met',
			'missed',
		])
	})

	it('measures the speed over the whole of the periods it judges', () => {
		const run = (day: number, goal: string, end: string) =>
			log(day, ['- [ ] Run', `      goal: ${goal}`, clock('07:00', end)])
		const row = rowOf([
			// Outside the range, in a week it touches.
			run(3, 'distance 10/20 km @week', '08:00'),
			// The day's own goal holds the result: the week's total has it.
			run(4, 'distance 5/5 km', '08:00'),
			run(6, 'distance 12/20 km @week', '08:00'),
			// A week without the weekly goal is not judged.
			run(12, 'distance 99/5 km', '08:00'),
		])
		expect(row.goal.period).toBe('week')
		expect(row.speed).toMatchObject({ perHour: 9 })
	})

	it('leaves a week still running pending until it is met', () => {
		const midWeek = new Date(2026, 7, 12, 12, 0)
		const row = rowOf(runs.slice(0, 3), midWeek)
		expect(row.days.map((day) => day.status)).toEqual(['met', 'pending'])
		const met = rowOf(
			[
				...runs.slice(0, 3),
				log(12, ['- [ ] Run', '      goal: distance 15/20 km @week']),
			],
			midWeek
		)
		expect(met.days.map((day) => day.status)).toEqual(['met', 'met'])
	})

	it('keeps a task’s daily and weekly goals of a metric apart', () => {
		const rows = computeGoalStats(
			[
				log(6, [
					'- [ ] Run',
					'      goal: distance 12/10 km',
					'      goal: distance /20 km @week',
				]),
			],
			range,
			after,
			MONDAY_WEEKS
		)
		expect(rows.map((row) => [row.title, row.goal.period])).toEqual([
			['Run · distance', 'day'],
			['Run · distance', 'week'],
		])
		// The day's result counts in its week.
		expect(describeAchieved(rows[1]!)).toBe('12 / 20 km · 1 week')
	})

	it('counts the yes of a yes/no goal over the count asked', () => {
		const row = rowOf([
			log(6, ['- [ ] Stretch', '      goal: stretched yes/yes 3x @week']),
			log(7, ['- [ ] Stretch', '      goal: stretched no/yes 3x @week']),
			log(8, ['- [ ] Stretch', '      goal: stretched yes/yes 3x @week']),
		])
		expect(describeAchieved(row)).toBe('2 of 3 days · 1 week')
		expect(goalShare(row)).toBe('67%')
	})

	it('shows the slips of an avoidance against the ones allowed', () => {
		const row = rowOf([
			log(6, ['- [ ] Snacks', '      goal: snacks yes/no 2x @week']),
		])
		expect(describeAchieved(row)).toBe('1 of at most 2 days · 1 week')
		expect(goalShare(row)).toBe('50% left')
	})

	it('adds the periods without a target in all', () => {
		const row = rowOf([
			...runs.slice(0, 2),
			log(11, ['- [ ] Run', '      goal: distance 5 km @week']),
		])
		expect(describeAchieved(row)).toBe('22 / 20 km · 1 week · 27 km in all')
		expect(describeWithoutTarget(row)).toBe('5 km in weeks without a target')
	})

	it('names the periods it judged, whole', () => {
		const row = rowOf([log(6, ['- [ ] Read', '      goal: books 3/12 @year'])])
		expect(describeJudgedPeriods(row)).toBe('Judged whole: 2026')
		expect(
			buildGoalsTable(
				{ goals: [row], allGoals: null, perfectDays: null },
				'monday'
			).rows[0]?.cells[3]
		).toMatchObject({ text: '0 / 1 years' })
	})
})

describe('wholePeriodsSpan', () => {
	it('reaches the longest period of the goals set in the range', () => {
		expect(wholePeriodsSpan(runs, range, 'monday')).toEqual({
			start: d(3),
			end: d(16),
		})
		expect(
			wholePeriodsSpan(
				[log(6, ['- [ ] Read', '      goal: books 3/12 @month'])],
				range,
				'monday'
			)
		).toEqual({ start: d(1), end: d(31) })
	})

	it('ignores goals outside the range and day goals', () => {
		expect(
			wholePeriodsSpan(
				[runs[0]!, log(6, ['- [ ] Run', '      goal: distance 5/10 km'])],
				range,
				'monday'
			)
		).toBeNull()
	})
})

describe('period goals in the main table and the trend', () => {
	const timeLogs = [
		log(6, [
			'- [ ] Write',
			'      goal: 1h',
			'      goal: 5h @week',
			clock('09:00', '12:00'),
		]),
		log(7, ['- [ ] Write', '      goal: 5h @week', clock('09:00', '12:00')]),
	]

	it('feeds a task’s time mark with its shortest period’s goal', () => {
		const rows = computeGoalStats(timeLogs, range, after, MONDAY_WEEKS)
		expect(timeGoalRow(rows, 'Write')?.goal.period).toBe('day')
		const weekly = computeGoalStats(
			[
				log(6, [
					'- [ ] Write',
					'      goal: 5h @week',
					clock('09:00', '12:00'),
				]),
			],
			range,
			after,
			MONDAY_WEEKS
		)
		expect(timeGoalRow(weekly, 'Write')?.goal.period).toBe('week')
	})

	it('tells a weekly time goal’s numbers over whole weeks', () => {
		const stats = computeRangeStats(
			[log(6, ['- [ ] Write', '      goal: 5h @week']), timeLogs[1]!],
			{ weekStart: 'monday', range, groupBy: 'task', now: after }
		)
		const cell = buildStatsTable(stats, 'task', null).rows[0]?.cells[1]
		expect(cell).toMatchObject({ text: '3h 00m', after: { text: '60%' } })
		expect(cell?.tooltip?.map(plainLine)).toEqual([
			'Write · time',
			'3h 00m of 5h 00m over 1 whole week with a time goal',
			'Met in 0 weeks',
		])
	})

	it('compares the periods met', () => {
		const options = {
			weekStart: 'monday' as const,
			groupBy: 'task' as const,
			now: after,
		}
		const earlier = computeRangeStats(
			[log(6, ['- [ ] Run', '      goal: distance 5/20 km @week'])],
			{ ...options, range }
		)
		const stats = computeRangeStats(
			[log(6, ['- [ ] Run', '      goal: distance 25/20 km @week'])],
			{ ...options, range }
		)
		const comparison: ReadyComparison = {
			status: 'ready',
			previous: periodValues(earlier),
			usual: null,
		}
		const trend = buildGoalsTable(stats, 'monday', comparison).rows[0]?.cells[5]
		expect(trend).toMatchObject({ text: '▲ 1 week met', tone: 'good' })
		expect(trend?.tooltip?.map(plainLine)).toEqual([
			'Run · distance',
			'This period · 25 · 1 week met',
			'Previous · 5 · 0 weeks met',
		])
	})
})
