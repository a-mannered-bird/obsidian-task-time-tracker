import { describe, expect, it } from 'vitest'
import {
	ignoredOn,
	ignoreSuggestions,
	isIgnoredSuggestion,
	resetIgnored,
} from './ignored'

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
