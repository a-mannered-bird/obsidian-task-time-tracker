import { describe, expect, it } from 'vitest'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { parseTasks } from 'core/model/parser'
import { plainNoticeText } from 'core/model/noticeText'
import { periodShare, type PlanContext } from './estimates'
import { planFit, planTasks } from './planTasks'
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
		new Set(['Stretch'])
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
				const { why, time } = describeSuggestion(suggestion, 'Thursday')
				return [why.text, time.note, time.hint]
			})
		).toEqual([
			['In the note', 'its daily goal', 'From a goal'],
			['In the note', null, 'No usual time yet'],
			[
				'Weekly goal behind pace',
				'its share of the period goal',
				'From a goal',
			],
			['Usual on Thursdays', '20m to 30m', 'Usual time'],
		])
	})

	it('no longer says where the time comes from once another is typed', () => {
		const time = (typed: number) =>
			describeSuggestion(suggestions[0]!, 'Thursday', typed).time
		expect(time(20)).toMatchObject({ note: null, hint: 'Your estimate' })
		expect(time(15)).toMatchObject({ note: 'its daily goal' })
	})

	it('keeps the usual range beside a typed time', () => {
		expect(
			describeSuggestion(suggestions[3]!, 'Thursday', 50).time
		).toMatchObject({ note: '20m to 30m', hint: 'Your estimate' })
	})

	it('tells a task whose goals are reached by the time it took, not its usual one', () => {
		const lines = ['      goal: 30m', '      clock: 08:00 - 08:42']
		const done = parseTasks(['- [ ] Spanish', ...lines], DAY)
		const [spanish] = planSuggestions(
			context,
			done,
			planTasks(done, NOW),
			new Set()
		)
		expect(spanish!.estimate.minutes).toBe(45)
		expect(describeSuggestion(spanish!, 'Thursday').time.note).toBe(
			'the time it took'
		)
	})

	it('marks what was ignored, and carries the tags and goals of other days', () => {
		expect(suggestions[0]!.ignored).toBe(true)
		expect(suggestions[2]!.goals).toMatchObject([
			{ kind: 'time', minutes: 120, period: 'week' },
		])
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
		const list = planSuggestions(context, done, planTasks(done, NOW), new Set())
		expect(
			list
				.filter(({ source }) => source.kind === 'note')
				.map(({ name, estimate }) => [name, estimate.minutes])
		).toEqual([
			['Groceries', 30],
			['Run', 45],
		])
	})
})

describe('planWarnings', () => {
	const suggestions = planSuggestions(
		context,
		today,
		rows,
		new Set(['Stretch'])
	)
	const warnings = planWarnings(
		context,
		today,
		rows,
		planFit(rows, { left: 60 }),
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
		])
	})

	it('gives each the estimate its action writes', () => {
		expect(
			warnings.flatMap((warning) => ('fix' in warning ? [warning.fix] : []))
		).toEqual([
			180,
			// 40m so far, then 70 cards at 90 cards/h (135 cards in 90m on
			// earlier Thursdays): 86m 40s, rounded up.
			90, 60, 45, 15,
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
				capped,
				capRows,
				planFit(capRows, { left: 600 }),
				[]
			)
		).toEqual([])
	})

	it('reads as the tab shows it', () => {
		expect(
			warnings.map((warning) =>
				plainNoticeText(
					Object.values(describePlanWarning(warning, DAY)).join(' | ')
				)
			)
		).toEqual([
			// Left to do: 20m of cards, 45m of Gym, 1h of Email (the report is
			// over its estimate already).
			'Over capacity by 1h 05m | 2h 05m left to do, 1h 00m left in the day | ',
			'Write report: daily goal of 3h 00m won’t be reached | Estimated 2h 30m | Top up to 3h 00m',
			'Study cards: 120 cards needs about 1h 30m | 70 cards to go at your usual 90 cards/h on Thursdays | Top up to 1h 30m',
			'Gym: falling behind its weekly goal | Today’s share is 1h 00m, estimated 45m | Top up to 1h 00m',
			'Email: estimate over its limit of 45m | Estimated 1h 00m | Lower to 45m',
			'Stretch: daily goal with no estimate | Its suggestion was ignored | Add with 15m',
		])
	})
})
