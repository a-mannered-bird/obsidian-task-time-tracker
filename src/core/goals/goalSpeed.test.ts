import { describe, expect, it } from 'vitest'
import type { MetricGoal } from 'core/model/types/goals'
import { parseTasks } from 'core/model/parser'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { plainNoticeText } from 'core/model/noticeText'
import { plainLine } from 'core/model/richText'
import { MONDAY_WEEKS } from 'test/periods'
import { describeGoalRecorded } from './goalCards'
import { goalKey } from './goalEdits'
import { metricRuleOf } from './goalStyle'
import {
	cardSpeed,
	contextSpeeds,
	daySpeed,
	describeCardSpeed,
	describeDaySpeed,
	describePeriodSpeed,
	formatShortSpeed,
	formatSpeed,
	hasSpeed,
	mixedDaysSpeed,
	rangeSpeed,
	recordedSpeed,
	speedHistory,
	taskContexts,
	type DaySpeed,
} from './goalSpeed'

const now = new Date(2026, 11, 7, 12, 0)
const NOTE_DAY = new Date(2026, 11, 7)
const ruleOf = defaultAggregationRuleOf

const tasksOf = (lines: string[], day = NOTE_DAY) => parseTasks(lines, day)

function metric(text: string): MetricGoal {
	const goal = tasksOf(['- [ ] Task', `      goal: ${text}`])[0]!.goals[0]
	if (goal?.kind !== 'metric') throw new Error(`not a metric goal: ${text}`)
	return goal
}

describe('hasSpeed', () => {
	it('is for metrics whose results add up', () => {
		expect(hasSpeed(metric('cards 60/100'), defaultAggregationRuleOf)).toBe(
			true
		)
		expect(
			hasSpeed(metric('pace 5.2/<5 min/km'), defaultAggregationRuleOf)
		).toBe(false)
		expect(
			hasSpeed(
				metric('weight 72 kg'),
				metricRuleOf({ weight: { rule: 'last' } })
			)
		).toBe(false)
		const time = tasksOf(['- [ ] Task', '      goal: 1h'])[0]!.goals[0]!
		expect(hasSpeed(time, defaultAggregationRuleOf)).toBe(false)
	})
})

describe('taskContexts', () => {
	it('splits the task time by the exact set of tasks running alongside', () => {
		const tasks = tasksOf([
			'- [ ] Anki',
			'      clock: 08:00 - 09:00',
			'- [ ] Walk dog',
			'      clock: 08:30 - 09:30',
			'- [ ] Podcast',
			'      clock: 08:45 - 10:00',
		])
		expect(taskContexts(tasks, 'Anki', now)).toEqual([
			{ context: [], minutes: 30 },
			{ context: ['Walk dog'], minutes: 15 },
			{ context: ['Podcast', 'Walk dog'], minutes: 15 },
		])
	})

	it('counts the task once over its own lines, a running clock up to now', () => {
		const tasks = tasksOf([
			'- [ ] Anki',
			'      clock: 11:00 - 11:30',
			'- [ ] Anki',
			'      clock: 11:20 - now',
		])
		expect(taskContexts(tasks, 'Anki', now)).toEqual([
			{ context: [], minutes: 60 },
		])
	})
})

describe('daySpeed', () => {
	const speedOn = (tasks: ReturnType<typeof tasksOf>) =>
		daySpeed(
			{ date: NOTE_DAY, tasks },
			'Anki',
			metric('cards /100'),
			ruleOf,
			now
		)

	it('counts the result whatever period its line names', () => {
		const tasks = tasksOf([
			'- [ ] Anki',
			'      goal: cards 30/400 @week',
			'      clock: 08:00 - 08:30',
		])
		expect(speedOn(tasks)).toMatchObject({ result: 30, minutes: 30 })
	})

	it('takes the result over the task time', () => {
		const tasks = tasksOf([
			'- [ ] Anki',
			'      goal: cards 60/100',
			'      clock: 08:00 - 09:00',
		])
		expect(speedOn(tasks)).toEqual({
			result: 60,
			minutes: 60,
			contexts: [{ context: [], minutes: 60 }],
		})
	})

	it('has none without a result or without tracked time', () => {
		const noResult = tasksOf([
			'- [ ] Anki',
			'      goal: cards /100',
			'      clock: 08:00 - 09:00',
		])
		const noTime = tasksOf(['- [ ] Anki', '      goal: cards 60/100'])
		expect(speedOn(noResult)).toBeNull()
		expect(speedOn(noTime)).toBeNull()
	})
})

const day = (result: number, contexts: [string[], number][]): DaySpeed => ({
	result,
	minutes: contexts.reduce((sum, [, minutes]) => sum + minutes, 0),
	contexts: contexts.map(([context, minutes]) => ({ context, minutes })),
})

describe('contextSpeeds', () => {
	it('counts a day toward a context holding 80% of its time, mixed days left out', () => {
		const days = [
			day(100, [[[], 60]]),
			// 48 of 60 minutes alone: 80%, counted alone with its whole time.
			day(80, [
				[[], 48],
				[['Walk dog'], 12],
			]),
			day(50, [[['Walk dog'], 60]]),
			// 55/45: left out.
			day(70, [
				[[], 33],
				[['Walk dog'], 27],
			]),
		]
		// Alone: 180 cards over 120 minutes.
		expect(contextSpeeds(days)).toEqual([
			{ context: [], perHour: 90, days: 2 },
			{ context: ['Walk dog'], perHour: 50, days: 1 },
		])
	})

	it('lists alone first, then the contexts with most days', () => {
		const days = [
			day(10, [[['Podcast'], 60]]),
			day(10, [[['Walk dog'], 60]]),
			day(10, [[['Walk dog'], 60]]),
			day(10, [[[], 60]]),
		]
		expect(contextSpeeds(days).map((speed) => speed.context)).toEqual([
			[],
			['Walk dog'],
			['Podcast'],
		])
	})
})

describe('mixedDaysSpeed', () => {
	it('takes the days no context held 80% of', () => {
		const days = [
			day(100, [[[], 60]]),
			day(30, [
				[[], 30],
				[['Walk dog'], 30],
			]),
			day(10, [
				[['Walk dog'], 20],
				[[], 10],
			]),
		]
		// 40 cards in an hour and a half.
		const mixed = mixedDaysSpeed(days)
		expect(mixed?.days).toBe(2)
		expect(mixed?.perHour).toBeCloseTo(26.67, 2)
		expect(mixedDaysSpeed([days[0]!])).toBeNull()
	})
})

describe('rangeSpeed', () => {
	it('divides the summed results by the summed time', () => {
		expect(rangeSpeed([day(100, [[[], 60]]), day(20, [[[], 60]])])).toBe(60)
		expect(rangeSpeed([])).toBeNull()
	})
})

describe('speedHistory', () => {
	const note = (date: Date, result: number) => ({
		date,
		tasks: tasksOf(
			[
				'- [ ] Anki',
				`      goal: cards ${result}/100`,
				'      clock: 08:00 - 09:00',
			],
			date
		),
	})

	it('takes the 30 days before the day, the day itself left out', () => {
		const notes = [
			note(new Date(2026, 11, 7), 999),
			note(new Date(2026, 11, 6), 40),
			note(new Date(2026, 10, 7), 80),
			note(new Date(2026, 10, 6), 999),
		]
		expect(
			speedHistory(
				notes,
				'Anki',
				metric('cards /100'),
				ruleOf,
				new Date(2026, 11, 7),
				now
			)
		).toEqual({
			contexts: [{ context: [], perHour: 60, days: 2 }],
			mixed: null,
		})
	})
})

describe('formatSpeed', () => {
	it('writes whole numbers from 10 up and one decimal below, per hour', () => {
		expect(formatSpeed(60, metric('cards 60'))).toBe('60 cards/h')
		expect(formatSpeed(12.4, metric('distance 10 km'))).toBe('12 km/h')
		expect(formatSpeed(4.46, metric('pages 30'))).toBe('4.5 pages/h')
		expect(formatSpeed(4.46, metric('pages 30,5'))).toBe('4,5 pages/h')
	})
})

describe('formatShortSpeed', () => {
	it('leaves out the unit its result shows, rounded alike', () => {
		expect(formatShortSpeed(60.4, metric('cards 60'))).toBe('60/h')
		expect(formatShortSpeed(4.46, metric('pages 30,5'))).toBe('4,5/h')
	})
})

describe('describeDaySpeed', () => {
	it('gives the day split and the history by how the days were spent', () => {
		const speed = day(60, [
			[[], 40],
			[['Walk dog'], 20],
		])
		const history = {
			contexts: [
				{ context: [], perHour: 100, days: 12 },
				{ context: ['Podcast', 'Walk dog'], perHour: 50, days: 1 },
			],
			mixed: { perHour: 70, days: 3 },
		}
		expect(
			describeDaySpeed(metric('cards 60'), speed, history, now, now).map(
				plainLine
			)
		).toEqual([
			'60 cards in 1h 00m of tracked time',
			'Today:',
			'40m alone',
			'20m alongside "Walk dog"',
			'Last 30 days:',
			'100 cards/h on days you focused on this task alone (12 days)',
			'50 cards/h on days you mainly did it alongside "Podcast" and "Walk dog" (1 day)',
			'70 cards/h on other days (3 days)',
		])
	})

	it("keeps a history of a single figure, which is not the day's own", () => {
		const history = {
			contexts: [{ context: [], perHour: 100, days: 5 }],
			mixed: null,
		}
		expect(
			describeDaySpeed(
				metric('cards 60'),
				day(60, [[[], 60]]),
				history,
				now,
				now
			)
				.slice(3)
				.map(plainLine)
		).toEqual([
			'Last 30 days:',
			'100 cards/h on days you focused on this task alone (5 days)',
		])
	})

	it('names the day when it is not today, and leaves out an empty history', () => {
		const lines = describeDaySpeed(
			metric('cards 60'),
			day(60, [[[], 60]]),
			{ contexts: [], mixed: null },
			new Date(2026, 11, 3),
			now
		)
		expect(lines.map(plainLine).slice(1)).toEqual([
			expect.stringMatching(/^On .*3.*:$/),
			'1h 00m alone',
		])
	})
})

describe('cardSpeed', () => {
	const run = (day: number, distance: number, end: string, per = '') => {
		const date = new Date(2026, 11, day)
		return {
			date,
			tagGoals: [],
			tasks: tasksOf(
				[
					'- [ ] Run',
					`      goal: distance ${distance}/30 km${per}`,
					`      clock: 07:00 - ${end}`,
				],
				date
			),
		}
	}
	// Monday the 7th starts the week of Wednesday the 9th.
	const notes = [run(6, 99, '08:00'), run(7, 12, '08:00'), run(10, 99, '08:00')]
	const wednesday = run(9, 6, '08:00', ' @week')
	const periods = { ...MONDAY_WEEKS, date: wednesday.date, notes }
	const speedOf = (text: string, name: string) => {
		const goal = metric(text)
		const speed = cardSpeed(
			wednesday.tasks,
			{ goal, key: goalKey('Run', goal) },
			periods,
			now
		)
		return speed && { speed, text: describeCardSpeed(speed, name) }
	}

	it("takes a period goal's days so far, results over time", () => {
		// 12 km and 6 km in an hour each; neither the Sunday before nor the
		// day after counts.
		const shown = speedOf('distance /30 km @week', 'this week')
		expect(shown?.text).toBe('9 km/h · this week')
		expect(describePeriodSpeed(shown!.speed).map(plainLine)).toEqual([
			'18 km in 2h 00m of tracked time (2 days)',
		])
	})

	it("takes a day goal's own day", () => {
		expect(speedOf('distance /30 km', 'today')?.text).toBe('6 km/h')
	})

	it('has none for a metric that averages', () => {
		expect(speedOf('pace /<5 min/km @week', 'this week')).toBeNull()
	})

	it('splits a period by how its days were spent', () => {
		const speed = {
			goal: metric('distance /30 km @week'),
			days: [day(10, [[[], 60]]), day(5, [[['Walk dog'], 60]])],
			perHour: 7.5,
		}
		expect(describePeriodSpeed(speed).map(plainLine)).toEqual([
			'15 km in 2h 00m of tracked time (2 days)',
			'10 km/h on days you focused on this task alone (1 day)',
			'5 km/h on days you mainly did it alongside "Walk dog" (1 day)',
		])
	})
})

describe('recordedSpeed', () => {
	const tasks = tasksOf([
		'- [ ] Anki',
		'      goal: cards 60/100',
		'      goal: mood 7',
		'      clock: 08:00 - 09:00',
	])
	const averaged = metricRuleOf({ mood: { rule: 'average' } })
	const speedOf = (text: string) =>
		recordedSpeed(tasks, 'Anki', metric(text), averaged, NOTE_DAY, now)

	it('ends the notice of a summed metric', () => {
		const goal = metric('cards 60/100')
		expect(
			plainNoticeText(
				describeGoalRecorded('Anki', goal, speedOf('cards 60/100'))
			)
		).toBe('🎯 Recorded "Anki" · cards 60/100 · 60 cards/h.')
	})

	it('has none for a metric without a speed', () => {
		expect(speedOf('mood 7')).toBeNull()
	})
})
