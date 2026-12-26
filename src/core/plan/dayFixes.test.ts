import { describe, expect, it } from 'vitest'
import { plainNoticeText } from 'core/model/noticeText'
import { parseTasks } from 'core/model/parser'
import type { DayBound } from './capacity'
import { dayFixes, describeDayFix, describeDayFixed } from './dayFixes'
import { planTasks } from './planTasks'

const DAY = new Date(2026, 11, 17)
const NOW = new Date(2026, 11, 17, 14)
const start: DayBound = { minutes: 9 * 60, source: 'note' }

const rowsOf = (lines: string[]) => planTasks(parseTasks(lines, DAY), NOW)

/** At 14:00: 1h30m left of the report, 30m of the email. */
const rows = rowsOf([
	'- [ ] Write report',
	'      estimate: 2h30m',
	'      clock: 13:00 - now',
	'- [x] Walk dog',
	'      estimate: 45m',
	'- [ ] Email',
	'      estimate: 30m',
	'- [ ] Groceries',
])
const at = (left: number) => ({ start, gone: 5 * 60, left })

describe('dayFixes', () => {
	it('has nothing to fix when the estimates fit', () => {
		expect(dayFixes(rows, at(120))).toEqual([])
	})

	it('takes the same share off what is left of each, 5m under the limit', () => {
		// 2h left to do in 1h05m: an hour is kept, half of each.
		expect(dayFixes(rows, at(65))[0]).toEqual({
			kind: 'shorten',
			estimates: [
				{ name: 'Write report', minutes: 60 + 45 },
				{ name: 'Email', minutes: 15 },
			],
			by: 60,
		})
	})

	it.each([7, 8, 23, 64, 100, 119])(
		'fits to the minute with %im left, no estimate raised or emptied',
		(left) => {
			const [fix] = dayFixes(rows, at(left))
			if (fix?.kind !== 'shorten') throw new Error('not shortened')
			const after = rows.map((row) => {
				const minutes = fix.estimates.find(({ name }) => name === row.name)
				return minutes ? minutes.minutes - row.spent : row.remaining
			})
			expect(after.reduce((sum, minutes) => sum + minutes, 0)).toBe(left - 5)
			for (const [index, row] of rows.entries()) {
				expect(after[index]).toBeLessThanOrEqual(row.remaining)
				if (row.remaining > 0) expect(after[index]).toBeGreaterThan(0)
			}
		}
	)

	it('only offers a later end without the time to keep every task', () => {
		expect(dayFixes(rows, at(6)).map(({ kind }) => kind)).toEqual(['end-later'])
	})

	it('ends the day 5m after the estimates, past an end already gone too', () => {
		expect(dayFixes(rows, at(65))[1]).toEqual({
			kind: 'end-later',
			end: 16 * 60 + 5,
		})
		expect(dayFixes(rows, at(0))).toEqual([
			{ kind: 'end-later', end: 16 * 60 + 5 },
		])
	})

	it('never makes a day longer than 24 hours', () => {
		const long = rowsOf(['- [ ] Write report', '      estimate: 19h'])
		expect(dayFixes(long, at(65)).map(({ kind }) => kind)).toEqual(['shorten'])
	})

	it('says what each does, then what it did', () => {
		const fixes = dayFixes(rows, at(65))
		expect(fixes.map(describeDayFix)).toEqual([
			'Shorten estimates by 1h 00m',
			'End day later, at 16:05',
		])
		expect(fixes.map((fix) => plainNoticeText(describeDayFixed(fix)))).toEqual([
			expect.stringContaining('Shortened 2 estimates by 1h 00m in all.'),
			expect.stringContaining('End of day planned at 16:05.'),
		])
	})
})
