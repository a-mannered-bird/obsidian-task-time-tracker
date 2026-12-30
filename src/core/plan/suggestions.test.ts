import { describe, expect, it } from 'vitest'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { parseTasks } from 'core/model/parser'
import { plainNoticeText } from 'core/model/noticeText'
import { periodShare } from './estimates'
import type { PlanContext } from './planContext'
import { planTasks } from './planTasks'
import { planSuggestions } from './suggestions'
import { describeSuggestion } from './planText'
import { describePlanWarning, planWarnings } from './warnings'
import { usualTime, usualWeekdays, weekdaySpeed } from './usual'

// Thursday 17 December 2026, 14:30; weeks start on Monday 14th.
const DAY = new Date(2026, 11, 17)
const NOW = new Date(2026, 11, 17, 14, 30)

const note = (date: Date, lines: string[]) => ({
	date,
	tasks: parseTasks(lines, date),
	tagGoals: [],
})

const notes = [
	note(new Date(2026, 11, 15), [
		'- [ ] Gym',
		'      clock: 18:00 - 19:00',
		'- [ ] Plan week',
		'      goal: 2h @week',
	]),
	note(new Date(2026, 11, 14), [
		'- [ ] Gym',
		'      goal: 4h @week',
		'      clock: 18:00 - 19:00',
	]),
	note(new Date(2026, 11, 12), ['- [ ] Gym', '      clock: 10:00 - 11:00']),
	note(new Date(2026, 11, 11), ['- [ ] Gym', '      clock: 18:00 - 19:00']),
	note(new Date(2026, 11, 10), [
		'- [ ] Write report',
		'      clock: 09:00 - 11:00',
		'- [ ] Study cards',
		'      goal: cards 90/120',
		'      clock: 14:00 - 15:00',
		'- [ ] Spanish',
		'      clock: 18:00 - 18:30',
	]),
	note(new Date(2026, 11, 3), [
		'- [ ] Write report',
		'      clock: 09:00 - 10:20',
		'- [ ] Spanish',
		'      clock: 18:00 - 18:20',
	]),
	note(new Date(2026, 10, 26), [
		'- [ ] Write report',
		'      clock: 09:00 - 12:00',
		'- [ ] Study cards',
		'      goal: cards 45/120',
		'      clock: 14:00 - 14:30',
	]),
	note(new Date(2026, 10, 19), ['- [ ] Email', '      clock: 08:00 - 08:20']),
]

const context: PlanContext = {
	day: DAY,
	now: NOW,
	notes,
	periods: {
		date: DAY,
		weekStart: 'monday',
		notes,
		ruleOf: defaultAggregationRuleOf,
	},
	between: [],
}

const today = parseTasks(
	[
		'- [ ] Write report',
		'      goal: 3h',
		'      estimate: 2h30m',
		'      clock: 09:00 - 11:10',
		'      clock: 14:00 - now',
		'- [ ] Study cards',
		'      goal: cards 50/120',
		'      estimate: 1h',
		'      clock: 13:00 - 13:40',
		'- [ ] Gym',
		'      goal: 4h @week',
		'      estimate: 45m',
		'- [ ] Email',
		'      goal: <45m',
		'      estimate: 1h',
		'- [ ] Groceries',
		'- [ ] Stretch',
		'      goal: 15m',
		'- [x] Walk dog',
	],
	DAY
)
const rows = planTasks(today, NOW)

describe('usual time and weekdays', () => {
	it('is the median of the task’s time on the days it was tracked', () => {
		const thursdays = notes.filter((n) => n.date.getDay() === 4)
		expect(usualTime(thursdays, 'Write report', NOW)).toEqual({
			median: 120,
			low: 80,
			high: 180,
			days: 3,
		})
	})

	it('leaves out the days a task ran alongside others over a fifth of it', () => {
		const podcast = (walk: string) =>
			note(new Date(2026, 11, 10), [
				'- [ ] Podcast',
				'      clock: 09:00 - 10:00',
				'- [ ] Walk dog',
				`      clock: ${walk}`,
			])
		const alone = podcast('09:48 - 10:30')
		const shared = podcast('09:47 - 10:30')
		expect(usualTime([alone], 'Podcast', NOW)?.median).toBe(60)
		expect(usualTime([shared], 'Podcast', NOW)).toBeNull()
		expect(usualTime([shared, alone], 'Podcast', NOW)?.days).toBe(1)
	})

	it('goes by the speed of the days done mostly alone', () => {
		const cards = (date: Date, achieved: number, other: string[]) =>
			note(date, [
				'- [ ] Study cards',
				`      goal: cards ${achieved}/120`,
				'      clock: 14:00 - 15:00',
				...other,
			])
		const history = [
			cards(new Date(2026, 11, 10), 30, [
				'- [ ] Podcast',
				'      clock: 14:00 - 15:00',
			]),
			cards(new Date(2026, 11, 3), 90, []),
		]
		const goal = history[0]!.tasks[0]!.goals[0]!
		if (goal.kind !== 'metric') throw new Error('not a metric goal')
		const speed = weekdaySpeed(
			history,
			'Study cards',
			goal,
			defaultAggregationRuleOf,
			NOW
		)
		expect(speed).toBe(90)
	})

	it('names the weekdays a task was tracked on at least half the time', () => {
		expect([...usualWeekdays(notes, 'Gym', DAY, NOW)].sort()).toEqual([
			1, 2, 5, 6,
		])
	})
})

describe('periodShare', () => {
	it('spreads what is left of the target over the usual days left', () => {
		// 4h this week, 2h done on Monday and Tuesday; of Thursday to
		// Sunday, Gym is usual on Friday and Saturday.
		const share = periodShare(context, 'Gym', {
			kind: 'time',
			minutes: 240,
			atMost: false,
			period: 'week',
		})
		expect(share).toMatchObject({ done: 120, daysLeft: 2, minutes: 60 })
	})
})

describe('planSuggestions', () => {
	const suggestions = planSuggestions(
		context,
		today,
		rows,
		new Map([['Stretch', 'day']])
	)

	it('orders the note’s tasks, then period goals behind, then usual tasks', () => {
		expect(suggestions.map(({ name, source }) => [name, source.kind])).toEqual([
			['Stretch', 'note'],
			['Groceries', 'note'],
			['Plan week', 'period'],
			['Spanish', 'usual'],
		])
	})

	it('suggests each with its estimate and why', () => {
		expect(
			suggestions.map(({ estimate }) => [estimate.minutes, estimate.rule])
		).toEqual([
			[15, 'daily'],
			[30, 'new'],
			// 2h this week, nothing done, no usual day: all of it today.
			[120, 'period'],
			// Usually 30m and 20m on Thursdays.
			[25, 'usual'],
		])
	})

	it('reads as the tab shows it', () => {
		expect(
			suggestions.map((suggestion) => {
				const { why, note } = describeSuggestion(suggestion, 'Thursday', DAY)
				return [why.text, note]
			})
		).toEqual([
			['In the note', 'its daily goal'],
			['In the note', null],
			['Weekly goal behind pace', 'its share of the period goal'],
			['Usual on Thursdays', '20m to 30m'],
		])
	})

	it('no longer says where the time comes from once another is typed', () => {
		const note = (typed: number) =>
			describeSuggestion(suggestions[0]!, 'Thursday', DAY, typed).note
		expect(note(20)).toBeNull()
		expect(note(15)).toBe('its daily goal')
	})

	it('keeps the usual range beside a typed time', () => {
		expect(describeSuggestion(suggestions[3]!, 'Thursday', DAY, 50).note).toBe(
			'20m to 30m'
		)
	})

	it('tells a task whose goals are reached by the time it took, not its usual one', () => {
		const lines = ['      goal: 30m', '      clock: 08:00 - 08:42']
		const done = parseTasks(['- [ ] Spanish', ...lines], DAY)
		const [spanish] = planSuggestions(
			context,
			done,
			planTasks(done, NOW),
			new Map()
		)
		expect(spanish!.estimate.minutes).toBe(42)
		expect(describeSuggestion(spanish!, 'Thursday', DAY).note).toBe(
			'the time it took'
		)
	})

	it('marks what was ignored, and carries the tags and goals of other days', () => {
		expect(suggestions[0]!.ignored).toBe('day')
		expect(suggestions[2]!.goals).toMatchObject([
			{ kind: 'time', minutes: 120, period: 'week' },
		])
	})

	it('does not take an earlier day’s result for the day’s own', () => {
		// 60 cards/h on Thursdays, and 60 of 300 done on Monday: the 240 left
		// are the day's, the only usual one of the week left.
		const lines = [
			'- [ ] Study cards',
			'      goal: cards 60/300 @week',
			'      clock: 09:00 - 10:00',
		]
		const earlier = [
			note(new Date(2026, 11, 14), lines.slice(0, 2)),
			note(new Date(2026, 11, 10), lines),
		]
		const [cards] = planSuggestions(
			{
				...context,
				notes: earlier,
				periods: { ...context.periods, notes: earlier },
			},
			[],
			[],
			new Map()
		)
		expect(cards!.estimate).toMatchObject({ minutes: 240, rule: 'metric' })
	})

	it('puts a task whose daily goals are reached last, at the time it took', () => {
		const done = parseTasks(
			[
				'- [ ] Run',
				'      goal: 30m',
				'      clock: 08:00 - 08:42',
				'- [ ] Groceries',
			],
			DAY
		)
		const list = planSuggestions(context, done, planTasks(done, NOW), new Map())
		expect(
			list
				.filter(({ source }) => source.kind === 'note')
				.map(({ name, estimate }) => [name, estimate.minutes])
		).toEqual([
			['Groceries', 30],
			['Run', 42],
		])
	})
})

describe('planWarnings', () => {
	const at = (left: number): Parameters<typeof planWarnings>[3] => ({
		start: { minutes: 9 * 60, source: 'note' },
		gone: 5 * 60,
		left,
	})
	const suggestions = planSuggestions(
		context,
		today,
		rows,
		new Map([['Stretch', 'day']])
	)
	const warnings = planWarnings(
		context,
		{ tasks: today, tagGoals: [] },
		rows,
		at(60),
		suggestions
	)

	it('warns of the day first, then of each task in the note’s order', () => {
		expect(warnings.map(({ kind }) => kind)).toEqual([
			'over',
			'daily-short',
			'metric-short',
			'period-behind',
			'over-limit',
			'no-estimate',
			// Plan week, not in the note.
			'no-estimate',
		])
	})

	it('gives each the estimate its action writes', () => {
		expect(
			warnings.flatMap((warning) => ('fix' in warning ? [warning.fix] : []))
		).toEqual([
			180,
			// 40m so far, then 70 cards at 90 cards/h (135 cards in 90m on
			// earlier Thursdays): 86m 40s, a whole minute up.
			87, 60, 45, 15, 120,
		])
	})

	it('never tops up over an "at most" limit', () => {
		const capped = parseTasks(
			[
				'- [ ] Run',
				'      goal: 1h',
				'      goal: <45m',
				'      estimate: 45m',
			],
			DAY
		)
		const capRows = planTasks(capped, NOW)
		expect(
			planWarnings(
				context,
				{ tasks: capped, tagGoals: [] },
				capRows,
				at(600),
				[]
			)
		).toEqual([])
	})

	it('reads as the tab shows it', () => {
		expect(
			warnings.map((warning) => {
				const { text, detail, actions } = describePlanWarning(warning, DAY)
				const labels = actions.map(({ label }) => label)
				return plainNoticeText([text, detail, ...labels].join(' | '))
			})
		).toEqual([
			// Left to do: 20m of cards, 45m of Gym, 1h of Email (the report is
			// over its estimate already).
			'Over capacity by 1h 05m | 2h 05m left to do, 1h 00m left in the day | Shorten estimates by 1h 10m | End day later, at 16:10',
			'Write report: daily goal of 3h 00m won’t be reached | Estimated 2h 30m | Top up to 3h 00m',
			'Study cards: 120 cards needs about 1h 27m | 70 cards to go at your usual 90 cards/h on Thursdays | Top up to 1h 27m',
			'Gym: falling behind its weekly goal | Today’s share is 1h 00m, estimated 45m | Top up to 1h 00m',
			'Email: estimate over its limit of 45m | Estimated 1h 00m | Lower to 45m',
			'Stretch: daily goal with no estimate | Its suggestion was ignored | Add with 15m',
			'Plan week: weekly goal behind pace | No estimate for the day | Add with 2h 00m',
		])
	})
})

describe('what is left of the day before', () => {
	const TOMORROW = new Date(2026, 11, 18)
	const ahead: PlanContext = {
		...context,
		day: TOMORROW,
		periods: { ...context.periods, date: TOMORROW },
	}
	const left = (lines: string[], before = { date: DAY, tasks: today }) => {
		const tasks = parseTasks(lines, TOMORROW)
		return planSuggestions(
			ahead,
			tasks,
			planTasks(tasks, NOW),
			new Map(),
			before
		)
	}
	const carried = (suggestions: ReturnType<typeof left>) =>
		suggestions.filter(({ source }) => source.kind === 'left')

	it('comes first, at the time left, with the tags and goals of its lines', () => {
		const suggestions = left(['- [ ] Email'])
		// Write report took 2h40 of 2h30 and is not among them.
		expect(
			suggestions
				.slice(0, 3)
				.map(({ name, source, estimate }) => [
					name,
					source.kind,
					estimate.minutes,
				])
		).toEqual([
			['Study cards', 'left', 20],
			['Gym', 'left', 45],
			['Email', 'left', 60],
		])
		expect(suggestions[1]!.goals).toMatchObject([{ minutes: 240 }])
		// In the note already: its own line keeps its tags and goals.
		expect(suggestions[2]!.goals).toEqual([])
		expect(suggestions.filter(({ name }) => name === 'Email')).toHaveLength(1)
	})

	it('leaves out what the day has planned or done', () => {
		const names = carried(
			left(['- [ ] Study cards', '      estimate: 2h', '- [x] Gym'])
		).map(({ name }) => name)
		expect(names).toEqual(['Email'])
	})

	it('says which day it comes from, and of how much', () => {
		const [cards, gym] = left([])
		const texts = (currentDay: Date) =>
			[cards!, gym!].map((suggestion) => {
				const { why, note } = describeSuggestion(
					suggestion,
					'Friday',
					currentDay
				)
				return [why.text, note]
			})
		expect(texts(DAY)).toEqual([
			['Not done today', 'left of 1h'],
			['Not done today', null],
		])
		expect(texts(TOMORROW)[0]![0]).toBe('Not done yesterday')
		// Planned from two days before, the day has yet to come.
		expect(texts(new Date(2026, 11, 16))[0]![0]).toBe('Planned tomorrow')
	})
})
