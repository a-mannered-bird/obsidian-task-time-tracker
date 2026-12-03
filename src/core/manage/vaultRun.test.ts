import { describe, expect, it } from 'vitest'
import {
	consolidationTitle,
	deletionTitle,
	describeCrash,
	describeFailures,
	progressText,
	remainingDisplay,
	retagTitle,
} from './vaultRun'

describe('remainingDisplay', () => {
	it('does not hold a run that never showed', () => {
		expect(remainingDisplay(null)).toBe(0)
	})

	it('completes the minimum display of a short run', () => {
		expect(remainingDisplay(100)).toBe(1400)
	})

	it('leaves a long run the time for its last facets to land', () => {
		expect(remainingDisplay(1200)).toBe(600)
		expect(remainingDisplay(60000)).toBe(600)
	})
})

describe('titles', () => {
	it('tells a rename from a merge', () => {
		expect(consolidationTitle('task', ['Emial'], 'Email')).toBe(
			'Renaming "Emial" to "Email"'
		)
		expect(consolidationTitle('tag', ['#job', '#work'], '#work')).toBe(
			'Merging 2 tags into #work'
		)
	})

	it('names one item and counts several', () => {
		expect(deletionTitle('tag', ['#work'])).toBe('Deleting #work')
		expect(deletionTitle('goal', ['pages', 'pace'])).toBe('Deleting 2 goals')
		expect(retagTitle(['Email'])).toBe('Changing the tags of "Email"')
	})
})

describe('progressText', () => {
	it('counts the notes once their number is known', () => {
		expect(progressText(0, 0)).toBe('Starting…')
		expect(progressText(1, 1)).toBe('1 of 1 note')
		expect(progressText(37, 121)).toBe('37 of 121 notes')
	})
})

describe('problems', () => {
	it('has nothing to say when every note went through', () => {
		expect(describeFailures([], 'updated')).toBeNull()
	})

	it('says how many notes are left and how to finish', () => {
		const failures = [{ path: '2026-12-01.md', message: 'File not found' }]
		expect(describeFailures(failures, 'moved')).toEqual({
			message:
				'1 note could not be moved. Run the operation again to finish it.',
			failures,
		})
	})

	it('gives the reason of a crash', () => {
		expect(describeCrash(new Error('Disk full')).message).toBe(
			'The operation stopped before the end: Disk full'
		)
		expect(describeCrash('no idea').message).toContain('no idea')
	})
})
