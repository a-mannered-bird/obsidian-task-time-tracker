import { describe, expect, it } from 'vitest'
import { august } from 'test/statsNotes'
import {
	automaticStep,
	formatStepSize,
	parseStepSize,
	stepLabel,
	stepsOf,
	stepTitle,
	type StepSize,
} from './steps'

const on = (year: number, month: number, day: number) =>
	new Date(year, month - 1, day)

const bounds = (
	range: { start: Date; end: Date },
	size: StepSize,
	today = on(2030, 1, 1)
) =>
	stepsOf(range, size, 'monday', today).map(({ start, end }) => [
		start.toLocaleDateString('en-CA'),
		end.toLocaleDateString('en-CA'),
	])

describe('step sizes', () => {
	it('reads one unit or several', () => {
		expect(parseStepSize('week')).toEqual({ count: 1, unit: 'week' })
		expect(parseStepSize('2 days')).toEqual({ count: 2, unit: 'day' })
		expect(parseStepSize('0 days')).toBeNull()
		expect(parseStepSize('fortnight')).toBeNull()
	})

	it('writes them back', () => {
		expect(formatStepSize({ count: 1, unit: 'week' })).toBe('week')
		expect(formatStepSize({ count: 3, unit: 'month' })).toBe('3 months')
	})

	it('follows the length of the range on its own', () => {
		const step = (days: number) => formatStepSize(automaticStep(days))
		expect([7, 31, 56, 184, 366, 1096, 1826, 5000].map(step)).toEqual([
			'day',
			'day',
			'week',
			'week',
			'month',
			'month',
			'3 months',
			'year',
		])
	})
})

describe('stepsOf', () => {
	it('starts weeks on the first day of the week, cut to the range', () => {
		expect(
			bounds({ start: august(5), end: august(18) }, { count: 1, unit: 'week' })
		).toEqual([
			['2026-08-05', '2026-08-09'],
			['2026-08-10', '2026-08-16'],
			['2026-08-17', '2026-08-18'],
		])
	})

	it('counts several days from the start of the range', () => {
		expect(
			bounds({ start: august(1), end: august(5) }, { count: 2, unit: 'day' })
		).toEqual([
			['2026-08-01', '2026-08-02'],
			['2026-08-03', '2026-08-04'],
			['2026-08-05', '2026-08-05'],
		])
	})

	it("lines quarters up with the year's", () => {
		expect(
			bounds(
				{ start: on(2026, 2, 10), end: on(2026, 7, 31) },
				{ count: 3, unit: 'month' }
			)
		).toEqual([
			['2026-02-10', '2026-03-31'],
			['2026-04-01', '2026-06-30'],
			['2026-07-01', '2026-07-31'],
		])
	})

	it('keeps whole days across a change of clocks', () => {
		expect(
			bounds(
				{ start: on(2026, 3, 28), end: on(2026, 3, 30) },
				{ count: 1, unit: 'day' }
			)
		).toHaveLength(3)
	})

	it('marks the step still running, not one the range cuts', () => {
		const unfinished = (today: Date) =>
			stepsOf(
				{ start: august(3), end: august(12) },
				{ count: 1, unit: 'week' },
				'monday',
				today
			).map((step) => step.unfinished)
		expect(unfinished(august(12, 9, 0))).toEqual([false, true])
		expect(unfinished(august(30))).toEqual([false, false])
	})
})

describe('the names of steps', () => {
	const steps = (start: Date, end: Date, size: StepSize) =>
		stepsOf({ start, end }, size, 'monday', on(2030, 1, 1))
	const month: StepSize = { count: 1, unit: 'month' }
	const year: StepSize = { count: 1, unit: 'year' }
	const week: StepSize = { count: 1, unit: 'week' }

	it('gives the year of a month only when the chart spans several', () => {
		const within = steps(on(2026, 1, 1), on(2026, 3, 31), month)
		expect(stepLabel(within[0]!, month, within)).not.toMatch(/26/)
		const across = steps(on(2025, 11, 1), on(2026, 1, 31), month)
		expect(stepLabel(across[2]!, month, across)).toMatch(/26/)
	})

	it('names years, and days by their date', () => {
		const years = steps(on(2025, 1, 1), on(2026, 12, 31), year)
		expect(years.map((step) => stepLabel(step, year, years))).toEqual([
			'2025',
			'2026',
		])
		const weeks = steps(on(2026, 8, 3), on(2026, 8, 9), week)
		expect(stepLabel(weeks[0]!, week, weeks)).toMatch(/3/)
	})

	it('titles a step in full', () => {
		const title = (start: Date, end: Date, size: StepSize, withYear = true) =>
			stepTitle(steps(start, end, size)[0]!, size, withYear)
		expect(title(on(2026, 8, 3), on(2026, 8, 9), week)).toMatch(
			/3.* – .*9.*2026/
		)
		expect(title(on(2026, 8, 3), on(2026, 8, 9), week, false)).not.toMatch(
			/2026/
		)
		// Across New Year, each end needs its own.
		expect(title(on(2025, 12, 29), on(2026, 1, 4), week)).toMatch(
			/2025 – .*2026/
		)
		expect(title(on(2026, 8, 1), on(2026, 8, 31), month)).toMatch(/2026/)
		expect(title(on(2026, 1, 1), on(2026, 12, 31), year)).toBe('2026')
		const day: StepSize = { count: 1, unit: 'day' }
		expect(title(august(3), august(3), day, false)).not.toMatch(/2026/)
	})
})
