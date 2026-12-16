import type { TFile } from 'obsidian'
import { describe, expect, it } from 'vitest'
import { MONDAY_WEEKS } from 'test/periods'
import type { DailyLog } from 'core/notes/dailyLogs'
import {
	computeAllGoals,
	computeGoalStats,
	computePerfectDays,
	describeAchieved,
	describeWithoutTarget,
	goalShare,
	streakDots,
	timeGoalRow,
} from './goalStats'
import { metricRuleOf } from 'core/goals/goalStyle'
import { parseTasks } from 'core/model/parser'
import {
	averageValues,
	periodValues,
	type ReadyComparison,
} from './progression'
import { plainLine } from 'core/model/richText'
import { computeRangeStats } from './stats'
import { buildStatsTable } from './statsTable'
import { readTagGoals } from 'core/model/tagGoals'

const d = (day: number) => new Date(2026, 7, day)
// The 18th is today and not ended: its "at most" goals are not judged yet.
const now = new Date(2026, 7, 18, 12, 0)

const log = (
	day: number,
	lines: string[],
	tagGoals: string[] = [],
	dayEnd: Date | null = null
): DailyLog => ({
	date: d(day),
	file: { path: `2026-08-${day}.md` } as TFile,
	tasks: parseTasks(lines, d(day)),
	tagGoals: readTagGoals(tagGoals),
	dayStart: null,
	dayEnd,
})

const clock = (from: string, to: string) => `      clock: ${from} - ${to}`

const logs = [
	log(
		15,
		[
			'- [ ] Run #sport',
			'      goal: 1h',
			'      goal: distance 5/10 km',
			'      goal: speed 10/12 km/h',
			clock('07:00', '08:00'),
		],
		['#sport 1h']
	),
	log(16, ['- [ ] Email']),
	log(
		17,
		[
			'- [ ] Run #sport',
			'      goal: 1h',
			'      goal: distance 12/10 km',
			'      goal: speed 11/12 km/h',
			clock('07:00', '07:30'),
			'- [ ] Snacks',
			'      goal: cookies 1/<2',
		],
		['#sport 1h']
	),
	log(18, [
		'- [ ] Run #sport',
		'      goal: distance /10 km',
		'- [ ] Snacks',
		'      goal: cookies 1/<2',
	]),
]
const range = { start: d(15), end: d(18) }
const rows = computeGoalStats(logs, range, now, {
	weekStart: 'monday',
	ruleOf: metricRuleOf({ speed: { rule: 'average' } }),
})
const byTitle = new Map(rows.map((row) => [row.title, row]))

describe('computeGoalStats', () => {
	it('lists each goal of the range, task goals first, tag goals after', () => {
		expect(rows.map((row) => row.title)).toEqual([
			'Run · time',
			'Run · distance',
			'Run · speed',
			'Snacks · cookies',
			'#sport',
		])
	})

	it("combines achieved and target with the metric's rule over the days with a target", () => {
		// Distance adds up: 5 + 12 achieved, 10 + 10 + 10 targeted (the 18th
		// has a target and no result yet).
		expect(byTitle.get('Run · distance')).toMatchObject({
			achieved: 17,
			target: 30,
			daysWithTarget: 3,
			daysMet: 1,
		})
		// Speed averages: (10 + 11) / 2 of 12.
		expect(byTitle.get('Run · speed')).toMatchObject({
			achieved: 10.5,
			target: 12,
		})
		// The time goal adds up the minutes: 60 + 30 of 60 + 60.
		expect(byTitle.get('Run · time')).toMatchObject({
			achieved: 90,
			target: 120,
			daysMet: 1,
		})
	})

	it('judges each day: an open today is pending, a missing goal is none', () => {
		expect(
			byTitle.get('Snacks · cookies')?.days.map((day) => day.status)
		).toEqual(['none', 'none', 'met', 'pending'])
		expect(
			byTitle.get('Run · distance')?.days.map((day) => day.status)
		).toEqual(['missed', 'none', 'met', 'pending'])
	})

	it('measures the speed of summed metrics over the days with a result and time', () => {
		// 5 km in 1h, then 12 km in 30m: 17 km in 1h 30m.
		expect(byTitle.get('Run · distance')?.speed?.perHour).toBeCloseTo(11.33, 2)
		// Speed averages, cookies were never timed, time and tags have none.
		for (const title of [
			'Run · speed',
			'Snacks · cookies',
			'Run · time',
			'#sport',
		]) {
			expect(byTitle.get(title)?.speed).toBeNull()
		}
	})

	it("measures a tag goal by the tag's covered time", () => {
		expect(byTitle.get('#sport')).toMatchObject({
			tag: '#sport',
			achieved: 90,
			target: 120,
			daysMet: 1,
		})
	})

	it("keeps the filtered tasks' goals and the listed tags' goals", () => {
		const filtered = computeGoalStats(
			logs,
			range,
			now,
			{ weekStart: 'monday', ruleOf: metricRuleOf({}) },
			{
				keepTasks: (tasks) => tasks.filter((task) => task.name === 'Snacks'),
				tags: ['#none'],
			}
		)
		expect(filtered.map((row) => row.title)).toEqual(['Snacks · cookies'])
	})
})

describe('days without a target', () => {
	const rest = [
		log(15, ['- [ ] Run', '      goal: distance 5/6 km']),
		log(16, ['- [ ] Run', '      goal: distance 8 km']),
		log(17, ['- [ ] Run', '      goal: distance 14/12 km']),
		log(18, ['- [ ] Run', '      goal: distance / km']),
	]
	const [distance] = computeGoalStats(rest, range, now, {
		weekStart: 'monday',
		ruleOf: metricRuleOf({}),
	})

	it('judges only the days with a target, and totals every day apart', () => {
		// 5 + 14 of 6 + 12 judged; the 8 km of the 16th only add to the
		// total, 27 km. The 18th has neither target nor result.
		expect(distance).toMatchObject({
			achieved: 19,
			target: 18,
			daysWithTarget: 2,
			withoutTarget: { achieved: 8, inAll: 27 },
		})
		expect(describeAchieved(distance!)).toBe('19 / 18 km · 27 km in all')
		expect(goalShare(distance!)).toBe('106%')
		expect(describeWithoutTarget(distance!)).toBe(
			'8 km on days without a target'
		)
	})

	it('shows the total alone when no day had a target', () => {
		const [pace] = computeGoalStats(
			[
				log(15, ['- [ ] Run', '      goal: pace 5,6 min/km']),
				log(16, ['- [ ] Run', '      goal: pace 5,2 min/km']),
			],
			range,
			now,
			{ weekStart: 'monday', ruleOf: metricRuleOf({}) }
		)
		// A rate averages: (5.6 + 5.2) / 2.
		expect(describeAchieved(pace!)).toBe('5,4 min/km in all')
	})

	it('adds nothing when the days without a target recorded no result', () => {
		const [goal] = computeGoalStats(
			[
				log(15, ['- [ ] Run', '      goal: distance 5/6 km']),
				log(16, ['- [ ] Run', '      goal: distance / km']),
			],
			range,
			now,
			{ weekStart: 'monday', ruleOf: metricRuleOf({}) }
		)
		expect(goal!.withoutTarget).toBeNull()
		expect(describeAchieved(goal!)).toBe('5 / 6 km')
	})
})

describe('yes/no goals', () => {
	const evenings = [
		log(15, ['- [ ] Evening', '      goal: snacks /no']),
		log(16, ['- [ ] Evening', '      goal: snacks yes/no']),
		log(17, ['- [ ] Evening', '      goal: snacks no/no']),
		log(18, ['- [ ] Evening', '      goal: snacks /no']),
	]
	const [snacks] = computeGoalStats(evenings, range, now, {
		weekStart: 'monday',
		ruleOf: metricRuleOf({}),
	})

	it('counts the days met of the days with a target', () => {
		// The 15th, ended unanswered, counts as kept; the 16th slipped; the
		// 18th is still open.
		expect(snacks!.days.map((day) => day.status)).toEqual([
			'met',
			'missed',
			'met',
			'pending',
		])
		expect(describeAchieved(snacks!)).toBe('2 of 4 days')
		expect(goalShare(snacks!)).toBe('50%')
	})

	it('counts the yes of days without a target apart', () => {
		const [stretched] = computeGoalStats(
			[
				log(15, ['- [ ] Run', '      goal: stretched yes/yes']),
				log(16, ['- [ ] Run', '      goal: stretched yes']),
				log(17, ['- [ ] Run', '      goal: stretched no/yes']),
			],
			range,
			now,
			{ weekStart: 'monday', ruleOf: metricRuleOf({}) }
		)
		expect(describeAchieved(stretched!)).toBe(
			'1 of 2 days · yes on 2 days in all'
		)
		expect(describeWithoutTarget(stretched!)).toBe(
			'Yes on 1 day without a target'
		)
	})
})

describe('computeAllGoals', () => {
	const reached = (pages: number) => [
		'- [ ] Run #sport',
		'      goal: distance 10/10 km',
		'      goal: laps 4/4',
		'- [ ] Read',
		`      goal: pages ${pages}/30`,
		'- [ ] Snacks',
		'      goal: cookies 1/<2',
	]
	const days = [
		log(15, reached(30)),
		log(16, ['- [ ] Email']),
		log(17, reached(12)),
		log(18, reached(30)),
	]

	it('meets a day once all of its goals are, limits held', () => {
		const all = computeAllGoals(days, range, now, MONDAY_WEEKS)
		expect(all).toMatchObject({
			title: 'All goals',
			// 4 on the 15th, 3 on the 17th, 3 so far on the 18th.
			achieved: 10,
			target: 12,
			daysMet: 1,
			daysWithTarget: 3,
		})
		expect(all?.days.map((day) => day.status)).toEqual([
			'met',
			'none',
			'missed',
			'pending',
		])
	})

	it('counts perfect days without the goals left out of them', () => {
		const all = computeAllGoals(days, range, now, MONDAY_WEEKS)
		const perfect = computePerfectDays(days, range, now, MONDAY_WEEKS, [
			{ taskName: 'Read', metric: 'pages', unit: '' },
		])
		expect(all).toMatchObject({ achieved: 10, target: 12, daysMet: 1 })
		// Days, not goals: the 15th and the 17th of the 3 with goals.
		expect(perfect).toMatchObject({
			title: 'Perfect days',
			achieved: 2,
			target: 3,
			daysMet: 2,
		})
		expect(perfect?.days.map((day) => day.status)).toEqual([
			'met',
			'none',
			'met',
			'pending',
		])
		expect(perfect?.id).not.toBe(all?.id)
	})

	it('only judges the goals a filtered block shows, under another name', () => {
		const all = computeAllGoals(days, range, now, MONDAY_WEEKS, {
			keepTasks: (tasks) => tasks.filter((task) => task.name === 'Run'),
			tags: ['#sport'],
		})
		expect(all).toMatchObject({
			title: 'All goals shown',
			achieved: 6,
			target: 6,
			daysMet: 3,
		})
	})

	it('is null without a goal to reach', () => {
		expect(
			computeAllGoals([log(16, ['- [ ] Email'])], range, now, MONDAY_WEEKS)
		).toBe(null)
	})
})

describe('goal cells', () => {
	it('shows achieved over target with the unit and limit', () => {
		expect(describeAchieved(byTitle.get('Run · distance')!)).toBe('17 / 30 km')
		expect(describeAchieved(byTitle.get('Run · time')!)).toBe('1h 30m / 2h 00m')
		expect(goalShare(byTitle.get('Run · distance')!)).toBe('57%')
	})

	it('shows the room left under an "at most" limit, or how far it went over', () => {
		// 1 + 1 cookies of a 2 + 2 limit: 2 left, half of it.
		const cookies = byTitle.get('Snacks · cookies')!
		expect(describeAchieved(cookies)).toBe('2 left of <4')
		expect(goalShare(cookies)).toBe('50% left')
		const over = { ...cookies, achieved: 5 }
		expect(describeAchieved(over)).toBe('1 over <4')
		expect(goalShare(over)).toBe('25% over')
	})

	it('folds the streak into weeks on long ranges', () => {
		const long = { start: d(1), end: new Date(2026, 10, 30) }
		const [row] = computeGoalStats(logs, long, now, {
			weekStart: 'monday',
			ruleOf: metricRuleOf({}),
		})
		const dots = streakDots(row!, 'monday')
		expect(dots).toHaveLength(mondayWeeks(long))
		// The time goal, met on Saturday the 15th (week of the 10th) and
		// missed on Monday the 17th; the other weeks have no goal.
		expect(
			dots.filter((dot) => dot.status !== 'none').map((dot) => dot.status)
		).toEqual(['met', 'missed'])
	})
})

/** Monday-started weeks touching the range. */
function mondayWeeks(range: { start: Date; end: Date }): number {
	const monday = (date: Date) => {
		const day = new Date(date)
		day.setDate(day.getDate() - ((day.getDay() + 6) % 7))
		return day
	}
	return (
		Math.round(
			(monday(range.end).valueOf() - monday(range.start).valueOf()) /
				(7 * 24 * 3600 * 1000)
		) + 1
	)
}

describe('main table with goals', () => {
	it("adds a task's time goal progress, and colors its trend by direction", () => {
		const stats = computeRangeStats(logs, {
			weekStart: 'monday',
			range,
			groupBy: 'task',
			now,
		})
		const comparison: ReadyComparison = {
			status: 'ready',
			previous: null,
			usual: {
				values: averageValues([
					{ ...periodValues(stats), byKey: { Run: 60 }, goals: {} },
				]),
				label: 'average of 1 period',
			},
		}
		const table = buildStatsTable(stats, 'task', null, comparison)
		const run = table.rows.find((row) => row.key === 'Run')!
		// 90 of 120 minutes over the two days with a time goal.
		expect(run.cells[1]).toMatchObject({
			text: '1h 30m',
			after: { icon: 'lucide-timer', text: '75%' },
		})
		expect(run.cells[1]?.tooltip?.map(plainLine)).toEqual([
			'Run · time',
			'1h 30m of 2h 00m on the 2 days with a time goal',
			'Met on 1 day',
		])
		// 90 minutes against a usual 60, under an "at least" goal: good.
		expect(run.cells.at(-1)).toMatchObject({ tone: 'good' })
		expect(timeGoalRow(stats.goals, 'Email')).toBeUndefined()
	})

	it("gives a tag row its tag goal's progress", () => {
		const stats = computeRangeStats(logs, {
			weekStart: 'monday',
			range,
			groupBy: 'tag',
			now,
		})
		const table = buildStatsTable(stats, 'tag', null)
		expect(table.rows[0]?.cells[1]).toMatchObject({
			text: '1h 30m',
			after: { text: '75%' },
		})
	})
})
