import type { TFile } from 'obsidian'
import { describe, expect, it } from 'vitest'
import { buildDailyLog } from './dailyLogs'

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
