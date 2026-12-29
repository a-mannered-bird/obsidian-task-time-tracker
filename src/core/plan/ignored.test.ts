import { describe, expect, it } from 'vitest'
import {
	ignoredOn,
	ignoreSuggestions,
	ignoreWarning,
	isIgnoredSuggestion,
	isIgnoredWarning,
	isWarningIgnored,
	resetIgnored,
	type IgnoredWarning,
} from './ignored'
import type { PlanWarning } from './warnings'

const stored = [
	{ day: '2026-12-16', name: 'Spanish' },
	{ day: '2026-12-17', name: 'Stretch' },
]

describe('ignored suggestions', () => {
	it('adds today’s once and drops earlier days', () => {
		const ignored = ignoreSuggestions(stored, '2026-12-17', [
			'Stretch',
			'Spanish',
			'Spanish',
		])
		expect(ignored).toEqual([
			{ day: '2026-12-17', name: 'Stretch' },
			{ day: '2026-12-17', name: 'Spanish' },
		])
		expect(ignoredOn(ignored, '2026-12-17')).toEqual(
			new Set(['Stretch', 'Spanish'])
		)
		expect(ignoredOn(ignored, '2026-12-18').size).toBe(0)
	})

	it('brings back today’s on a reset', () => {
		expect(resetIgnored(stored, '2026-12-17')).toEqual([])
	})

	it('reads only well-formed entries from the settings', () => {
		expect(
			[...stored, { day: 3, name: 'Gym' }, null, 'Gym'].filter(
				isIgnoredSuggestion
			)
		).toEqual(stored)
	})
})

describe('ignored warnings', () => {
	const over: PlanWarning = {
		kind: 'over',
		over: 5,
		need: 65,
		left: 60,
		fixes: [],
	}
	const limit: PlanWarning = {
		kind: 'over-limit',
		name: 'Email',
		cap: 45,
		estimate: 60,
		fix: 45,
	}
	const earlier: IgnoredWarning[] = [
		{ day: '2026-12-16', kind: 'over', name: null },
	]

	it('sets a warning aside for the day, whatever its figures become', () => {
		const once = ignoreWarning(earlier, '2026-12-17', over)
		const ignored = ignoreWarning(once, '2026-12-17', { ...over, over: 30 })
		expect(ignored).toEqual([{ day: '2026-12-17', kind: 'over', name: null }])
		expect(isWarningIgnored(ignored, '2026-12-17', { ...over, over: 90 })).toBe(
			true
		)
		expect(isWarningIgnored(ignored, '2026-12-18', over)).toBe(false)
	})

	it('tells the tag goals of a tag apart by their period', () => {
		const tagShort = (period: 'day' | 'week'): PlanWarning => ({
			kind: 'tag-short',
			need: {
				goal: { tag: '#sport', minutes: 120, atMost: false, period },
				target: 120,
				tracked: 0,
				planned: 60,
			},
		})
		const ignored = ignoreWarning([], '2026-12-17', tagShort('day'))
		expect(isWarningIgnored(ignored, '2026-12-17', tagShort('day'))).toBe(true)
		expect(isWarningIgnored(ignored, '2026-12-17', tagShort('week'))).toBe(
			false
		)
	})

	it('leaves the other warnings, of the task and of others', () => {
		const ignored = ignoreWarning([], '2026-12-17', limit)
		const shown: PlanWarning[] = [
			limit,
			{ ...limit, name: 'Gym' },
			{ kind: 'no-estimate', name: 'Email', period: 'day', fix: 30 },
			over,
		]
		expect(
			shown.map((warning) => isWarningIgnored(ignored, '2026-12-17', warning))
		).toEqual([true, false, false, false])
	})

	it('brings back today’s on a reset', () => {
		expect(
			resetIgnored(ignoreWarning(earlier, '2026-12-17', limit), '2026-12-17')
		).toEqual([])
	})

	it('reads only well-formed entries from the settings', () => {
		expect(
			[
				...earlier,
				{ day: '2026-12-16', kind: 'over-limit', name: 'Email' },
				{ day: '2026-12-16', kind: 'gone', name: 'Email' },
				{ day: '2026-12-16', kind: 'over', name: 3 },
				{ day: '2026-12-16', kind: 'over' },
				null,
			].filter(isIgnoredWarning)
		).toEqual([
			...earlier,
			{ day: '2026-12-16', kind: 'over-limit', name: 'Email' },
		])
	})
})
