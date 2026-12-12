import type { TFile } from 'obsidian'
import { describe, expect, it } from 'vitest'
import { buildDailyLog, isDayGoingOn } from './dailyLogs'

const file = { path: 'Journal/2026-08-03.md' } as TFile

describe('buildDailyLog', () => {
	it('reads the tasks from the content and the day and tag goals from the frontmatter', () => {
		const log = buildDailyLog(
			file,
			new Date(2026, 7, 3),
			[
				'- [ ] Email #work',
				'\t- [clock::2026-08-03T09:00:00--2026-08-03T09:30:00]',
			].join('\n'),
			{
				day_start: '2026-08-03T08:45:00',
				day_end: 'not a time',
				tag_goals: ['#work 6h', 'oops'],
			}
		)

		expect(log.tasks.map((task) => task.name)).toEqual(['Email'])
		expect(log.dayStart).toEqual(new Date(2026, 7, 3, 8, 45))
		expect(log.dayEnd).toBeNull()
		expect(log.tagGoals).toHaveLength(1)
	})
})

describe('isDayGoingOn', () => {
	const day = new Date(2026, 7, 3)
	const log = (lines: string[], frontmatter: Record<string, unknown> = {}) =>
		buildDailyLog(file, day, lines.join('\n'), frontmatter)

	it('goes on with a clock, a goal or a tag goal', () => {
		expect(
			isDayGoingOn(
				log([
					'- [ ] Email',
					'      [clock::2026-08-03T23:30:00--2026-08-04T00:10:00]',
				])
			)
		).toBe(true)
		expect(
			isDayGoingOn(log(['- [ ] Run', '      [goal::distance /5 km]']))
		).toBe(true)
		expect(isDayGoingOn(log([], { tag_goals: ['#work 6h'] }))).toBe(true)
	})

	it('ends with an end of day', () => {
		expect(
			isDayGoingOn(
				log(['- [ ] Run', '      [goal::distance /5 km]'], {
					day_end: '2026-08-03T23:15:00',
				})
			)
		).toBe(false)
	})

	it('does not with tasks alone, or only a start of day', () => {
		expect(
			isDayGoingOn(
				log(['- [ ] Email', '- [x] Laundry'], {
					day_start: '2026-08-03T08:45:00',
				})
			)
		).toBe(false)
	})
})
