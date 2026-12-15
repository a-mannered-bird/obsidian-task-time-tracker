import { describe, expect, it } from 'vitest'
import type { Goal } from 'core/model/types/goals'
import {
	aggregate,
	BARE_NUMBER_PROBLEM,
	defaultAggregation,
	describeTaskGoals,
	formatGoal,
	parseGoal,
	planGoalMerge,
	targetOnly,
	type AggregationRuleOf,
	type GoalMergeOutput,
} from './goals'
import { parseTasks } from './parser'

const NOTE_DAY = new Date(2026, 7, 16)

describe('parseGoal', () => {
	it.each([
		['1h', { kind: 'time', minutes: 60, atMost: false, period: 'day' }],
		['1h30m', { kind: 'time', minutes: 90, atMost: false, period: 'day' }],
		['1h 30m', { kind: 'time', minutes: 90, atMost: false, period: 'day' }],
		['90m', { kind: 'time', minutes: 90, atMost: false, period: 'day' }],
		['1.5h', { kind: 'time', minutes: 90, atMost: false, period: 'day' }],
		['1,5h', { kind: 'time', minutes: 90, atMost: false, period: 'day' }],
		['<30m', { kind: 'time', minutes: 30, atMost: true, period: 'day' }],
	])('reads the time goal %s', (text, goal) => {
		expect(parseGoal(text)).toEqual({ goal })
	})

	it.each([
		[
			'distance 8/10 km',
			{ metric: 'distance', achieved: 8, target: 10, unit: 'km' },
		],
		[
			'speed /12 km/h',
			{ metric: 'speed', achieved: null, target: 12, unit: 'km/h' },
		],
		[
			'calories 650 kcal',
			{ metric: 'calories', achieved: 650, target: null, unit: 'kcal' },
		],
		[
			'flash cards 140/200',
			{ metric: 'flash cards', achieved: 140, target: 200, unit: '' },
		],
		[
			'5k pace: 5,2/5 min/km',
			{
				metric: '5k pace',
				achieved: 5.2,
				target: 5,
				unit: 'min/km',
				decimalComma: true,
			},
		],
		['meditation', { metric: 'meditation', achieved: null, target: null }],
	])('reads the metric goal %s', (text, expected) => {
		expect(parseGoal(text)).toEqual({
			goal: {
				kind: 'metric',
				atMost: false,
				unit: '',
				decimalComma: false,
				period: 'day',
				...expected,
			},
		})
	})

	it('reads a target starting with < as at most', () => {
		expect(parseGoal('weight 81.4/<80 kg')).toMatchObject({
			goal: { metric: 'weight', achieved: 81.4, target: 80, atMost: true },
		})
	})

	it('reads a target of 0 as no target, and writes it without one', () => {
		const parsed = parseGoal('distance 8/0 km')
		expect(parsed).toMatchObject({ goal: { target: null, atMost: false } })
		expect('goal' in parsed && formatGoal(parsed.goal)).toBe('distance 8 km')
	})

	it('keeps a limit of 0', () => {
		expect(parseGoal('snacks 1/<0')).toMatchObject({
			goal: { achieved: 1, target: 0, atMost: true },
		})
	})

	it.each([
		['stretched /yes', { metric: 'stretched', achieved: null, target: true }],
		[
			'stretched yes/yes',
			{ metric: 'stretched', achieved: true, target: true },
		],
		[
			'stretched no/yes',
			{ metric: 'stretched', achieved: false, target: true },
		],
		['snacks /no', { metric: 'snacks', achieved: null, target: false }],
		['snacks yes/no', { metric: 'snacks', achieved: true, target: false }],
		['stretched yes', { metric: 'stretched', achieved: true, target: null }],
		[
			'Stretched YES/Yes',
			{ metric: 'Stretched', achieved: true, target: true },
		],
		['5k run: no/yes', { metric: '5k run', achieved: false, target: true }],
	])('reads the yes/no goal %s', (text, expected) => {
		expect(parseGoal(text)).toEqual({
			goal: { kind: 'check', period: 'day', times: null, ...expected },
		})
	})

	it('reads a number goal whose unit is yes, its name holding a digit', () => {
		expect(parseGoal('distance 8 yes')).toMatchObject({
			goal: { kind: 'metric', metric: 'distance', achieved: 8, unit: 'yes' },
		})
	})

	it('no longer reads yes or no after the slash as a unit', () => {
		expect(parseGoal('distance /yes')).toMatchObject({
			goal: { kind: 'check', metric: 'distance', target: true },
		})
	})

	it.each([
		['90', BARE_NUMBER_PROBLEM],
		['<90', BARE_NUMBER_PROBLEM],
		['1h30', BARE_NUMBER_PROBLEM],
		['8/10 km', 'Add a metric name before the numbers'],
		['screen <2 h', 'Put < after the /, as in /<10'],
		['distance 8 10', 'Write it as: metric achieved/target unit'],
		['distance 8/< km', 'Write it as: metric achieved/target unit'],
	])('explains what is wrong with %s', (text, problem) => {
		expect(parseGoal(text)).toEqual({ problem })
	})
})

describe('parseGoal with a period', () => {
	it.each([
		['10h @week', { kind: 'time', minutes: 600, period: 'week' }],
		['<3h @Month', { kind: 'time', atMost: true, period: 'month' }],
		['distance 8/30 km @week', { achieved: 8, unit: 'km', period: 'week' }],
		['pages /5000 @year', { target: 5000, unit: '', period: 'year' }],
		// A full-width ＠ from a Chinese or Japanese input method.
		['distance /30 km ＠week', { unit: 'km', period: 'week' }],
		['stretched /yes @week', { kind: 'check', period: 'week', times: null }],
		['stretched yes/yes 3x @week', { achieved: true, times: 3 }],
		['snacks /no 2X @month', { target: false, times: 2, period: 'month' }],
	])('reads %s', (text, expected) => {
		expect(parseGoal(text)).toMatchObject({ goal: expected })
	})

	it('keeps an @ inside the unit, and a count on a daily number goal, as written', () => {
		expect(parseGoal('mail 3 msg@home')).toMatchObject({
			goal: { unit: 'msg@home', period: 'day' },
		})
		expect(parseGoal('laps /4 pool 3x')).toMatchObject({
			goal: { kind: 'metric', unit: 'pool 3x', period: 'day' },
		})
	})

	it.each([
		[
			'distance /30 km @fortnight',
			'Write the period as @week, @month or @year',
		],
		['10h @day', 'Write the period as @week, @month or @year'],
		['distance /5 km 3x @week', 'Counts like 3x are for yes/no goals'],
		['2h 3x @week', 'Counts like 3x are for yes/no goals'],
		['stretched /yes 3x', 'Add @week, @month or @year after the count'],
		['stretched /yes 0x @week', 'Write a count of 1 or more'],
	])('explains what is wrong with %s', (text, problem) => {
		expect(parseGoal(text)).toEqual({ problem })
	})
})

describe('formatGoal', () => {
	it.each([
		'1h',
		'1h30m',
		'45m',
		'<30m',
		'distance 8/10 km',
		'speed /12 km/h',
		'calories 650 kcal',
		'weight 81.4/<80 kg',
		'5k pace: 5,2/5 min/km',
		'stretched /yes',
		'stretched no/yes',
		'snacks yes/no',
		'stretched yes',
		'5k run: /no',
		'10h @week',
		'<3h @month',
		'distance 8/30 km @week',
		'5k pace: /5 min/km @year',
		'stretched yes/yes 3x @week',
		'snacks /no @month',
	])('writes %s back as read', (text) => {
		const parsed = parseGoal(text)
		expect('goal' in parsed && formatGoal(parsed.goal)).toBe(text)
	})

	it('writes durations in hours and minutes', () => {
		const parsed = parseGoal('1.5h')
		expect('goal' in parsed && formatGoal(parsed.goal)).toBe('1h30m')
	})

	it("drops a yes/no goal's answer for a new day, keeping its target", () => {
		const parsed = parseGoal('snacks yes/no')
		expect('goal' in parsed && formatGoal(targetOnly(parsed.goal))).toBe(
			'snacks /no'
		)
	})

	it('writes the period in ASCII and lowercase', () => {
		const parsed = parseGoal('stretched /yes 3X ＠Week')
		expect('goal' in parsed && formatGoal(parsed.goal)).toBe(
			'stretched /yes 3x @week'
		)
	})

	it('keeps the slash when nothing is achieved nor targeted', () => {
		const parsed = parseGoal('calories 650 kcal')
		expect('goal' in parsed && formatGoal(targetOnly(parsed.goal))).toBe(
			'calories / kcal'
		)
	})
})

describe('describeTaskGoals', () => {
	it('lists the goal lines in note order, malformed ones as written', () => {
		const [task] = parseTasks(
			[
				'- [ ] Run #sport',
				'      goal: 1h',
				'      goal: 90',
				'      goal: distance 8/10 km',
			],
			NOTE_DAY
		)
		expect(describeTaskGoals(task!)).toBe('Run · 1h, 90, distance 8/10 km')
	})
})

describe('aggregate', () => {
	it.each([
		['sum', [0.1, 0.2], 0.3],
		['average', [5, 6], 5.5],
		['average', [5.2, 5.1, 5.15], 5.15],
		['last', [3, 1, 2], 2],
		['min', [3, 1, 2], 1],
		['max', [3, 1, 2], 3],
	] as const)('%s of %j is %s', (rule, values, result) => {
		expect(aggregate(rule, [...values])).toBe(result)
	})

	it('is null without values', () => {
		expect(aggregate('sum', [])).toBeNull()
	})

	it('averages rates by default, adds up the rest', () => {
		expect(defaultAggregation('km/h')).toBe('average')
		expect(defaultAggregation('km')).toBe('sum')
	})
})

describe('planGoalMerge', () => {
	const goal = (text: string): Goal => {
		const parsed = parseGoal(text)
		if (!('goal' in parsed)) throw new Error(parsed.problem)
		return parsed.goal
	}
	/** Each line's goals as written; malformed ones as `!text`. */
	const plan = (groups: string[][], survivor = 0, ruleOf?: AggregationRuleOf) =>
		planGoalMerge(
			groups,
			survivor,
			(text) => (text.startsWith('!') ? null : goal(text)),
			ruleOf
		).map((output: GoalMergeOutput<string>) =>
			output.kind === 'keep' ? output.item : formatGoal(output.goal)
		)

	it('moves a metric found on one side only, unchanged', () => {
		expect(plan([['distance 8/10 km'], ['calories 650 kcal']])).toEqual([
			'distance 8/10 km',
			'calories 650 kcal',
		])
	})

	it('combines the same metric with its rule, achieved and targets alike', () => {
		expect(plan([['distance 3/5 km'], ['distance 5/5 km']])).toEqual([
			'distance 8/10 km',
		])
		// A rate averages: (10 + 12) / 2.
		expect(plan([['speed 10/12 km/h'], ['speed 12/12 km/h']])).toEqual([
			'speed 11/12 km/h',
		])
		expect(plan([['distance /5 km'], ['distance 4 km']])).toEqual([
			'distance 4/5 km',
		])
	})

	it('keeps both lines when the units differ', () => {
		expect(plan([['distance 3/5 km'], ['distance 2/3 mi']])).toEqual([
			'distance 3/5 km',
			'distance 2/3 mi',
		])
	})

	it('adds up two minimum time goals', () => {
		expect(plan([['1h'], ['30m']])).toEqual(['1h30m'])
	})

	it("keeps the survivor's time goal when a limit is involved", () => {
		expect(plan([['1h'], ['<30m']], 1)).toEqual(['<30m'])
		expect(plan([['<30m'], ['1h']])).toEqual(['<30m'])
	})

	it("keeps the survivor's target when the directions differ", () => {
		expect(
			plan([['weight 82/<80 kg'], ['weight 81/85 kg']], 1, () => 'last')
		).toEqual(['weight 81/85 kg'])
	})

	it('lists the survivor first, the others in note order, malformed lines kept', () => {
		expect(
			plan(
				[
					['!90', 'pages 2/5'],
					['1h', 'pages 1/5'],
				],
				1
			)
		).toEqual(['1h', 'pages 3/10', '!90'])
	})

	it('combines yes/no goals as yes if either says yes', () => {
		// Stretched on one line is stretched; a snack on either is a slip.
		expect(plan([['stretched no/yes'], ['stretched yes/yes']])).toEqual([
			'stretched yes/yes',
		])
		expect(plan([['snacks no/no'], ['snacks yes/no']])).toEqual([
			'snacks yes/no',
		])
		expect(plan([['snacks /no'], ['snacks no']])).toEqual(['snacks no/no'])
	})

	it("keeps the survivor's target on yes/no goals of both directions", () => {
		expect(plan([['snacks /no'], ['snacks /yes']], 1)).toEqual(['snacks /yes'])
	})

	it('keeps a yes/no goal apart from a number goal of the same name', () => {
		expect(plan([['snacks /no'], ['snacks 2/<0']])).toEqual([
			'snacks /no',
			'snacks 2/<0',
		])
	})

	it('keeps goals of different periods apart, combining each period', () => {
		expect(
			plan([
				['distance 8/5 km', 'distance /30 km @week'],
				['distance 2/3 km', 'distance /20 km @week', '2h @month'],
			])
		).toEqual(['distance 10/8 km', 'distance /50 km @week', '2h @month'])
	})

	it("keeps the survivor's count on yes/no period goals", () => {
		expect(
			plan([['stretched yes/yes 2x @week'], ['stretched /yes 3x @week']], 1)
		).toEqual(['stretched yes/yes 3x @week'])
	})

	it("keeps periods apart and puts the day's results on the shortest line", () => {
		expect(
			plan([
				['distance 3/5 km', 'distance /30 km @week'],
				['distance 4/30 km @week'],
			])
		).toEqual(['distance 7/5 km', 'distance /60 km @week'])
		expect(plan([['stretched /yes 3x @week'], ['stretched yes/yes']])).toEqual([
			'stretched /yes 3x @week',
			'stretched yes/yes',
		])
		expect(
			plan([
				['stretched no/yes 3x @week'],
				['stretched no/yes', 'stretched /yes 3x @month'],
			])
		).toEqual([
			'stretched /yes 3x @week',
			'stretched no/yes',
			'stretched /yes 3x @month',
		])
	})

	it('leaves duplicates within one line alone', () => {
		expect(plan([['pages 1/5', 'pages 2/5'], []])).toEqual([
			'pages 1/5',
			'pages 2/5',
		])
	})
})
