import { describe, expect, it } from 'vitest'
import { describeNoSuggestions, describeNoWarnings } from './planText'
import type { PlanTask } from './planTasks'
import type { Suggestion } from './suggestions'

const planned: PlanTask = {
	name: 'Read',
	done: false,
	running: false,
	estimate: 60,
	spent: 0,
	remaining: 60,
	overBy: 0,
}
const unplanned: PlanTask = {
	...planned,
	name: 'Email',
	estimate: null,
	remaining: 0,
}
const suggested: Suggestion = {
	name: 'Email',
	source: { kind: 'note', reached: false },
	estimate: { minutes: 30, rule: 'new', usual: null, capped: false },
	ignored: null,
	tags: [],
	goals: [],
}

describe('describeNoSuggestions', () => {
	it('tells an empty note from a planned one and from ignored suggestions', () => {
		expect(describeNoSuggestions([], [])).toBe('Nothing to suggest yet.')
		expect(describeNoSuggestions([], [planned])).toBe('Nothing left to plan.')
		expect(
			describeNoSuggestions([{ ...suggested, ignored: 'day' }], [unplanned])
		).toBe('No other suggestions.')
	})
})

describe('describeNoWarnings', () => {
	const fits = {
		anyIgnored: false,
		tasks: [planned],
		suggestions: [],
		hasGoals: false,
	}

	it('does not say an empty plan fits', () => {
		expect(describeNoWarnings({ ...fits, tasks: [] })).toBe(
			'Nothing planned yet.'
		)
		expect(
			describeNoWarnings({
				...fits,
				tasks: [unplanned],
				suggestions: [suggested],
				hasGoals: true,
			})
		).toBe('Nothing planned yet.')
	})

	it('names the goals only when there are some', () => {
		expect(describeNoWarnings(fits)).toBe('The plan fits your day.')
		expect(describeNoWarnings({ ...fits, hasGoals: true })).toBe(
			'The plan fits your day and your goals.'
		)
	})

	it('says so far while a task of the note is still to plan', () => {
		const partial = {
			...fits,
			tasks: [planned, unplanned],
			hasGoals: true,
		}
		expect(describeNoWarnings({ ...partial, suggestions: [suggested] })).toBe(
			'The plan fits your day so far.'
		)
		expect(
			describeNoWarnings({
				...partial,
				suggestions: [{ ...suggested, ignored: 'day' }],
			})
		).toBe('The plan fits your day and your goals.')
		expect(
			describeNoWarnings({
				...partial,
				suggestions: [{ ...suggested, source: { kind: 'usual' } }],
			})
		).toBe('The plan fits your day and your goals.')
	})

	it('says so far while something is left of the day before', () => {
		const left = {
			...suggested,
			source: {
				kind: 'left' as const,
				day: new Date(2026, 11, 28),
				estimate: 60,
			},
		}
		expect(describeNoWarnings({ ...fits, suggestions: [left] })).toBe(
			'The plan fits your day so far.'
		)
	})

	it('tells of ignored warnings first', () => {
		expect(describeNoWarnings({ ...fits, anyIgnored: true })).toBe(
			'No other warnings.'
		)
	})
})
