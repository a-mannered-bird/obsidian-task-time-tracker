import { describe, expect, it } from 'vitest'
import {
	canAlwaysIgnore,
	describeIgnoredWarning,
	ignoredOn,
	ignoreSuggestion,
	ignoreWarning,
	isIgnoredSuggestion,
	isIgnoredWarning,
	resetIgnored,
	restoreSuggestion,
	restoreWarning,
	warningIgnoredFor,
	warningKey,
	type IgnoredWarning,
} from './ignored'
import type { PlanWarning } from './warnings'

const NOW = new Date(2026, 11, 17, 21, 0)
const TODAY = '2026-12-17'
const TOMORROW = '2026-12-18'

const stored = [
	{ day: '2026-12-15', name: 'Spanish' },
	{ day: '2026-12-17', name: 'Stretch' },
]

describe('ignored suggestions', () => {
	it('adds today’s once and drops earlier days', () => {
		const once = ignoreSuggestion(stored, TODAY, 'Spanish', 'day', NOW)
		const ignored = ignoreSuggestion(once, TODAY, 'Spanish', 'day', NOW)
		expect(ignored).toEqual([
			{ day: TODAY, name: 'Stretch' },
			{ day: TODAY, name: 'Spanish' },
		])
		expect(ignoredOn(ignored, TODAY)).toEqual(
			new Map([
				['Stretch', 'day'],
				['Spanish', 'day'],
			])
		)
		expect(ignoredOn(ignored, TOMORROW).size).toBe(0)
	})

	it('keeps one always ignored on the next days, through a reset', () => {
		const always = ignoreSuggestion(stored, TODAY, 'Stretch', 'always', NOW)
		expect(always).toEqual([{ day: null, name: 'Stretch' }])
		const later = resetIgnored(
			ignoreSuggestion(always, TOMORROW, 'Spanish', 'day', NOW),
			TOMORROW,
			NOW
		)
		expect(ignoredOn(later, TOMORROW)).toEqual(new Map([['Stretch', 'always']]))
	})

	it('keeps those of the day going on and of the days planned ahead apart', () => {
		const ahead = ignoreSuggestion(stored, TOMORROW, 'Gym', 'day', NOW)
		expect([...ignoredOn(ahead, TODAY).keys()]).toEqual(['Stretch'])
		expect([...ignoredOn(ahead, TOMORROW).keys()]).toEqual(['Gym'])

		const reset = resetIgnored(ahead, TOMORROW, NOW)
		expect([...ignoredOn(reset, TODAY).keys()]).toEqual(['Stretch'])
		// Past midnight, the day before may still go on.
		const night = new Date(2026, 11, 18, 0, 30)
		const later = ignoreSuggestion(ahead, TOMORROW, 'Email', 'day', night)
		expect(ignoredOn(later, TODAY).size).toBe(1)
	})

	it('brings back one, ignored for the day or always', () => {
		const ignored = ignoreSuggestion(stored, TODAY, 'Spanish', 'always', NOW)
		expect(restoreSuggestion(ignored, TODAY, 'Spanish', NOW)).toEqual([
			{ day: TODAY, name: 'Stretch' },
		])
		expect(restoreSuggestion(ignored, TODAY, 'Stretch', NOW)).toEqual([
			{ day: null, name: 'Spanish' },
		])
	})

	it('brings back today’s on a reset', () => {
		expect(resetIgnored(stored, '2026-12-17', NOW)).toEqual([])
	})

	it('reads only well-formed entries from the settings', () => {
		expect(
			[
				...stored,
				{ day: null, name: 'Gym' },
				{ day: 3, name: 'Gym' },
				null,
				'Gym',
			].filter(isIgnoredSuggestion)
		).toEqual([...stored, { day: null, name: 'Gym' }])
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
		{ day: '2026-12-15', kind: 'over', name: null },
	]

	const ignore = (
		ignored: IgnoredWarning[],
		warning: PlanWarning,
		until: 'day' | 'always' = 'day'
	) => ignoreWarning(ignored, TODAY, warningKey(warning), until, NOW)
	const ignoredOnDay = (
		ignored: IgnoredWarning[],
		warning: PlanWarning,
		day = TODAY
	) => warningIgnoredFor(ignored, day, warningKey(warning))

	it('sets a warning aside for the day, whatever its figures become', () => {
		const ignored = ignore(ignore(earlier, over), { ...over, over: 30 })
		expect(ignored).toEqual([{ day: TODAY, kind: 'over', name: null }])
		expect(ignoredOnDay(ignored, { ...over, over: 90 })).toBe('day')
		expect(ignoredOnDay(ignored, over, TOMORROW)).toBeNull()
	})

	it('sets a warning aside always, until it is brought back', () => {
		const always = ignore(ignore([], limit), limit, 'always')
		expect(always).toEqual([{ day: null, kind: 'over-limit', name: 'Email' }])
		expect(
			ignoredOnDay(resetIgnored(always, TODAY, NOW), limit, TOMORROW)
		).toBe('always')
		expect(restoreWarning(always, TOMORROW, warningKey(limit), NOW)).toEqual([])
	})

	it('keeps the day over capacity from being always ignored', () => {
		expect(canAlwaysIgnore(warningKey(over))).toBe(false)
		expect(canAlwaysIgnore(warningKey(limit))).toBe(true)
	})

	const tagShort = (period: 'day' | 'week'): PlanWarning => ({
		kind: 'tag-short',
		need: {
			goal: { tag: '#sport', minutes: 120, atMost: false, period },
			target: 120,
			tracked: 0,
			planned: 60,
		},
	})

	it('tells the tag goals of a tag apart by their period', () => {
		const ignored = ignore([], tagShort('day'))
		expect(ignoredOnDay(ignored, tagShort('day'))).toBe('day')
		expect(ignoredOnDay(ignored, tagShort('week'))).toBeNull()
		expect(describeIgnoredWarning(warningKey(tagShort('week')))).toBe(
			'#sport: weekly goal not reached'
		)
	})

	it('leaves the other warnings, of the task and of others', () => {
		const ignored = ignore([], limit)
		const shown: PlanWarning[] = [
			limit,
			{ ...limit, name: 'Gym' },
			{
				kind: 'no-estimate',
				name: 'Email',
				period: 'day',
				behind: false,
				fix: 30,
			},
			over,
		]
		expect(shown.map((warning) => ignoredOnDay(ignored, warning))).toEqual([
			'day',
			null,
			null,
			null,
		])
	})

	it('brings back today’s on a reset', () => {
		expect(resetIgnored(ignore(earlier, limit), TODAY, NOW)).toEqual([])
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
