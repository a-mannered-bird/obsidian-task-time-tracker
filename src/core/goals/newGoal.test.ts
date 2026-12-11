import { describe, expect, it } from 'vitest'
import {
	checkGoalFrom,
	newGoalFrom,
	newGoalRuleChoices,
	type NewGoalForm,
} from './newGoal'

const form = (fields: Partial<NewGoalForm>): NewGoalForm => ({
	name: 'distance',
	kind: 'metric',
	targetUnit: '',
	period: 'day',
	rule: null,
	avoid: false,
	times: '',
	...fields,
})

describe('checkGoalFrom', () => {
	it('makes a yes/no goal on a metric in use, slips allowed to avoid it', () => {
		expect(
			checkGoalFrom({ avoid: true, period: 'week', times: '1' }, 'snacks')
		).toEqual({
			goal: {
				kind: 'check',
				metric: 'snacks',
				achieved: null,
				target: false,
				period: 'week',
				times: 1,
			},
		})
		expect(
			checkGoalFrom({ avoid: false, period: 'day', times: 'oops' }, 'stretch')
		).toEqual({
			goal: {
				kind: 'check',
				metric: 'stretch',
				achieved: null,
				target: true,
				period: 'day',
				times: null,
			},
		})
	})

	it('refuses days that are no count', () => {
		expect(
			checkGoalFrom({ avoid: false, period: 'week', times: 'oops' }, 'stretch')
		).toHaveProperty('error')
	})
})

describe('newGoalFrom', () => {
	it('makes a number goal with the rule chosen', () => {
		expect(
			newGoalFrom(form({ targetUnit: '<5,5 km', rule: 'max' }), [])
		).toEqual({
			goal: {
				kind: 'metric',
				metric: 'distance',
				achieved: null,
				target: 5.5,
				atMost: true,
				unit: 'km',
				decimalComma: true,
				period: 'day',
			},
			rule: 'max',
		})
	})

	it('takes a period typed after the target over the one chosen', () => {
		const result = newGoalFrom(form({ targetUnit: '30 km @week' }), [])
		expect('goal' in result && result.goal.period).toBe('week')
	})

	it('makes a yes/no goal from yes or no typed as the target, without a rule', () => {
		const result = newGoalFrom(
			form({ name: 'snacks', targetUnit: 'no', rule: 'sum' }),
			[]
		)
		expect(result).toEqual({
			goal: {
				kind: 'check',
				metric: 'snacks',
				achieved: null,
				target: false,
				period: 'day',
				times: null,
			},
			rule: null,
		})
	})

	it('makes a yes/no goal to avoid with its slips allowed', () => {
		const result = newGoalFrom(
			form({
				name: 'snacks',
				kind: 'check',
				avoid: true,
				period: 'week',
				times: '2',
			}),
			[]
		)
		expect('goal' in result && result.goal).toEqual({
			kind: 'check',
			metric: 'snacks',
			achieved: null,
			target: false,
			period: 'week',
			times: 2,
		})
	})

	it('ignores the count of a yes/no goal judged every day', () => {
		const result = newGoalFrom(
			form({ kind: 'check', name: 'stretch', times: 'oops' }),
			[]
		)
		expect('goal' in result && result.goal).toMatchObject({ times: null })
	})

	it('reports every field in error at once', () => {
		expect(newGoalFrom(form({ name: 'km/h', targetUnit: '<' }), [])).toEqual({
			errors: {
				name: 'A name cannot hold :, /, < or brackets',
				targetUnit: 'Type a target and a unit, like 10 km or <3 cups',
			},
		})
		expect(
			newGoalFrom(form({ name: '', kind: 'check', period: 'month' }), [])
		).toEqual({
			errors: {
				name: 'Type a name, like distance',
				times: 'Type a whole number',
			},
		})
	})

	it('refuses a name already used by a goal', () => {
		expect(newGoalFrom(form({ name: ' distance ' }), ['distance'])).toEqual({
			errors: { name: '"distance" is already a goal: pick it in the list' },
		})
	})
})

describe('newGoalRuleChoices', () => {
	it('names the default after the unit typed so far', () => {
		expect(newGoalRuleChoices('5 min/km @week')[0]?.label).toBe(
			'Default (average)'
		)
		expect(newGoalRuleChoices('')[0]?.label).toBe('Default (sum)')
	})
})
