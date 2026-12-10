import { describe, expect, it } from 'vitest'
import { MONDAY_WEEKS } from 'test/periods'
import { parseTasks } from 'core/model/parser'
import { goalCards } from './goalCards'
import {
	cardName,
	dayAnswer,
	describeDayAnswer,
	describePace,
	periodName,
	periodTitle,
	periodTotalLabel,
	streakSkipLabel,
} from './periodCards'

const today = new Date(2026, 7, 19, 15, 0)
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day)

describe('periodName', () => {
	it('calls the running period this week, this month, this year, today', () => {
		expect(periodName('week', d(2026, 8, 17), today, 'monday')).toBe(
			'this week'
		)
		expect(periodName('month', d(2026, 8, 1), today, 'monday')).toBe(
			'this month'
		)
		expect(periodName('year', d(2026, 1, 1), today, 'monday')).toBe('this year')
		expect(periodName('day', today, today, 'monday')).toBe('today')
	})

	it('names an earlier period by its start, a year apart from it in full', () => {
		const sunday = d(2026, 8, 16)
		expect(periodName('week', sunday, today, 'monday')).toBe(
			`week of ${d(2026, 8, 10).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
		)
		// The same Sunday starts the running week when weeks start on Sunday.
		expect(periodName('week', sunday, today, 'sunday')).toBe('this week')
		expect(periodName('month', d(2026, 7, 3), today, 'monday')).toBe(
			d(2026, 7, 1).toLocaleDateString(undefined, { month: 'long' })
		)
		expect(periodName('month', d(2025, 7, 3), today, 'monday')).toBe(
			d(2025, 7, 1).toLocaleDateString(undefined, {
				month: 'long',
				year: 'numeric',
			})
		)
		expect(periodName('year', d(2025, 3, 3), today, 'monday')).toBe('2025')
		expect(periodName('day', d(2026, 8, 18), today, 'monday')).toBe('that day')
	})
})

describe('describePace', () => {
	// Wednesday, three days of the week gone: an even 30 km is 12.86 by now.
	const card = (line: string) =>
		goalCards(parseTasks(['- [ ] Run', `  ${line}`]), today, false, {
			...MONDAY_WEEKS,
			notes: [],
			date: today,
		})[0]!

	it('says whether a total keeps pace with its target', () => {
		expect(describePace(card('[goal::distance 22/30 km @week]'))).toBe(
			'22 km of 30 km · on pace (expected 12.86 km)'
		)
		expect(describePace(card('[goal::distance 9/30 km @week]'))).toBe(
			'9 km of 30 km · behind pace by 3.86 km'
		)
	})

	it('tells a limit what an even pace would have used', () => {
		expect(describePace(card('[goal::<7h @week]'))).toBe(
			'0m of at most 7h · an even pace would have used 3h'
		)
	})

	it('counts days for a yes/no goal, and has nothing to say on a day', () => {
		expect(describePace(card('[goal::stretched yes/yes 7x @week]'))).toBe(
			'1 day of 7 days · behind pace by 2 days'
		)
		expect(describePace(card('[goal::distance 9/30 km]'))).toBeNull()
	})
})

describe('period card wording', () => {
	const card = (line: string) =>
		goalCards(parseTasks(['- [ ] Run', `  ${line}`]), today, false, {
			...MONDAY_WEEKS,
			notes: [],
			date: today,
		})[0]!

	it('names the period in the title, a yes/no goal counting its days', () => {
		const distance = card('[goal::distance 8/30 km @week]')
		expect(periodTitle('distance', distance, 'this week', false)).toBe(
			'distance · this week'
		)
		expect(periodTitle('distance', distance, 'this week', true)).toBe(
			'distance'
		)
		const stretched = card('[goal::stretched yes/yes 3x @week]')
		expect(periodTitle('stretched', stretched, 'this week', false)).toBe(
			'stretched · 1 of 3 this week'
		)
		expect(
			periodTitle('pages', card('[goal::pages 3/30]'), 'today', false)
		).toBe('pages')
	})

	it("puts the period's total beside the day's field, an average said so", () => {
		expect(
			periodTotalLabel(card('[goal::distance 8/30 km @week]'), 'sum')
		).toBe('week 8')
		expect(
			periodTotalLabel(card('[goal::sleep 7,5/7 h @month]'), 'average')
		).toBe('month avg 7,5')
		expect(periodTotalLabel(card('[goal::<3h @week]'), null)).toBe('week 0m')
		expect(periodTotalLabel(card('[goal::distance 8/30 km]'), 'sum')).toBeNull()
	})

	it("words the day's answer by outcome", () => {
		const done = card('[goal::stretched yes/yes 3x @week]')
		expect(dayAnswer(done)).toBe(true)
		expect(describeDayAnswer(done)).toBe('Done')
		expect(describeDayAnswer(card('[goal::stretched /yes 3x @week]'))).toBe(
			'Not yet'
		)
		expect(describeDayAnswer(card('[goal::snacks no/no 2x @week]'))).toBe(
			'Kept'
		)
		expect(describeDayAnswer(card('[goal::snacks yes/no 2x @week]'))).toBe(
			'Slipped'
		)
		expect(describeDayAnswer(card('[goal::snacks /no @week]'))).toBe('On track')
	})

	it("tells a task's daily and weekly goals of a metric apart by name", () => {
		expect(cardName(card('[goal::distance 8/5 km]'), 'today')).toBe(
			'Run · distance'
		)
		expect(cardName(card('[goal::distance 8/30 km @week]'), 'this week')).toBe(
			'Run · distance (this week)'
		)
	})

	it('words the streak setting by period', () => {
		expect(streakSkipLabel('day')).toBe('Skip days without goal in streaks')
		expect(streakSkipLabel('month')).toBe('Skip months without goal in streaks')
	})
})
