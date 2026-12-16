import type { TFile } from 'obsidian'
import { describe, expect, it } from 'vitest'
import type { DailyLog } from 'core/notes/dailyLogs'
import { metricRuleOf } from 'core/goals/goalStyle'
import { parseTasks } from 'core/model/parser'
import { plainLine } from 'core/model/richText'
import { readTagGoals } from 'core/model/tagGoals'
import { buildGoalsTable } from './goalsTable'
import { periodValues, type ReadyComparison } from './progression'
import { computeRangeStats } from './stats'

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

describe('buildGoalsTable', () => {
	const stats = computeRangeStats(logs, {
		weekStart: 'monday',
		range,
		groupBy: 'task',
		now,
		ruleOf: metricRuleOf({}),
	})
	const earlier = computeRangeStats(
		[
			log(8, [
				'- [ ] Run',
				'      goal: distance 20/10 km',
				'- [ ] Snacks',
				'      goal: cookies 6/<2',
			]),
		],
		{
			weekStart: 'monday',
			range: { start: d(8), end: d(11) },
			groupBy: 'task',
			now,
		}
	)
	const comparison: ReadyComparison = {
		status: 'ready',
		previous: periodValues(earlier),
		usual: null,
	}

	it('shows each goal with its values, days met and streak', () => {
		const table = buildGoalsTable(stats, 'monday')
		expect(table.columns.map((column) => column.label)).toEqual([
			'Goal',
			'Achieved',
			'%',
			'Speed',
			'Met',
			'Streak',
		])
		// 17 km over 1h 30m of running, the 18th having no result yet.
		expect(table.rows[3]?.cells.map((cell) => cell.text)).toEqual([
			'Run · distance',
			'17 / 30 km',
			'57%',
			'11 km/h',
			'1 / 3',
			'1 of 4 met',
		])
	})

	it('starts with all goals together', () => {
		const table = buildGoalsTable(stats, 'monday', comparison)
		// The 15th: time and the tag goal of 4. The 17th: distance and cookies
		// of 5. The 18th is not over: none of 2 yet.
		expect(table.rows[0]?.cells.map((cell) => cell.text)).toEqual([
			'All goals',
			'4 / 11',
			'36%',
			'–',
			'0 / 3',
			'0 of 4 met',
			'▲ 3 · +300%',
		])
		expect(table.rows[0]?.emphasis).toBe(true)
	})

	it('follows all goals with the perfect days, counted in days', () => {
		const table = buildGoalsTable(stats, 'monday', comparison)
		// The 15th and the 17th missed a goal, the 18th is not over.
		expect(table.rows[1]?.cells.map((cell) => cell.text)).toEqual([
			'Perfect days',
			'0 of 3 days',
			'0%',
			'–',
			'0 / 3',
			'0 of 4 met',
			'No change',
		])
		expect(table.rows[1]?.emphasis).toBe(true)
	})

	it('has no perfect days in a filtered block', () => {
		const filtered = computeRangeStats(logs, {
			weekStart: 'monday',
			range,
			groupBy: 'task',
			filter: ['Run'],
			now,
		})
		expect(
			buildGoalsTable(filtered, 'monday')
				.rows.slice(0, 2)
				.map((row) => row.cells[0]?.text)
		).toEqual(['All goals shown', 'Run · time'])
	})

	it('leaves all goals out when there is only one', () => {
		const single = computeRangeStats(logs, {
			weekStart: 'monday',
			range,
			groupBy: 'task',
			filter: ['Snacks'],
			now,
		})
		expect(
			buildGoalsTable(single, 'monday').rows.map((row) => row.cells[0]?.text)
		).toEqual(['Snacks · cookies'])
	})

	it('shows the speed column only once a goal has a speed', () => {
		const untimed = computeRangeStats(logs, {
			weekStart: 'monday',
			range,
			groupBy: 'task',
			filter: ['Snacks'],
			now,
		})
		expect(
			buildGoalsTable(untimed, 'monday').columns.map((column) => column.label)
		).toEqual(['Goal', 'Achieved', '%', 'Met', 'Streak'])
	})

	it('splits the speed by what ran alongside in its tooltip', () => {
		const cardLog = (day: number, cards: number, walk: string | null) =>
			log(day, [
				'- [ ] Anki',
				`      goal: cards ${cards}/100`,
				clock('09:00', '10:00'),
				...(walk ? ['- [ ] Walk dog', clock(walk, '10:00')] : []),
				...(day === 18 ? ['- [ ] Podcast', clock('09:00', '10:00')] : []),
			])
		const timed = computeRangeStats(
			[
				cardLog(15, 100, null),
				cardLog(16, 25, '09:00'),
				// Half of the hour with the dog: neither alone nor with it.
				cardLog(17, 40, '09:30'),
				// With the dog and the podcast all along.
				cardLog(18, 30, '09:00'),
			],
			{ weekStart: 'monday', range, groupBy: 'task', now }
		)
		const speed = buildGoalsTable(timed, 'monday').rows[0]?.cells[3]
		expect(speed?.text).toBe('49 cards/h')
		expect(speed?.tooltip?.map(plainLine)).toEqual([
			'Anki · cards',
			'100 cards/h on days you focused on this task alone (1 day)',
			'25 cards/h on days you mainly did it alongside "Walk dog" (1 day)',
			'30 cards/h on days you mainly did it alongside "Podcast" and "Walk dog" (1 day)',
			'40 cards/h on other days (1 day)',
		])
	})

	it('leaves out the tooltip of a speed with a single figure, its own', () => {
		// Both days of running were alone.
		const speed = buildGoalsTable(stats, 'monday').rows[3]?.cells[3]
		expect(speed?.text).toBe('11 km/h')
		expect(speed?.tooltip).toBeUndefined()
	})

	it('colors a change its goal calls good: a fall under a limit, not a fall of a minimum', () => {
		const table = buildGoalsTable(stats, 'monday', comparison)
		const trend = (title: string) =>
			table.rows.find((row) => row.cells[0]?.text === title)?.cells.at(-1)
		// Distance fell from 20 to 17 km, an "at least" goal: neutral.
		expect(trend('Run · distance')).toMatchObject({
			text: '▼ 3 km · −15%',
		})
		expect(trend('Run · distance')?.tone).toBeUndefined()
		// Cookies fell from 6 to 2 under an "at most" goal: good.
		expect(trend('Snacks · cookies')).toMatchObject({
			text: '▼ 4 · −67%',
			tone: 'good',
		})
		expect(trend('Run · time')?.text).toBe('–')
		expect(trend('Run · distance')?.tooltip?.map(plainLine)).toEqual([
			'Run · distance',
			'This period · 17 · met on 1 day',
			'Previous · 20 · met on 1 day',
		])
	})
})
