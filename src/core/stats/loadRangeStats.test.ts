import type { TFile } from 'obsidian'
import { describe, expect, it } from 'vitest'
import type { DailyLog } from 'core/notes/dailyLogs'
import { latestTaskTags, loadRangeStats } from './loadRangeStats'
import { DEFAULT_STATS_OPTIONS } from './statsOptions'
import { parseTasks } from 'core/model/parser'

const log = (day: number, lines: string[]): DailyLog => ({
	date: new Date(2026, 7, day),
	file: { path: `2026-08-${day}.md` } as TFile,
	tasks: parseTasks(lines, new Date(2026, 7, day)),
	dayStart: null,
	dayEnd: null,
	tagGoals: [],
})

describe('latestTaskTags', () => {
	it("takes each task's tags from its latest note, first line there", () => {
		expect(
			latestTaskTags([
				log(17, ['- [ ] Write #work', '- [ ] Write #draft', '- [ ] Email']),
				log(16, ['- [ ] Write #old', '- [ ] Run #sport']),
			])
		).toEqual({ Write: ['#work'], Email: [], Run: ['#sport'] })
	})
})

describe('loadRangeStats', () => {
	it('reads the whole periods of the period goals set in the range', async () => {
		const logs = [
			log(3, ['- [ ] Read', '      goal: pages 40/100 @month']),
			log(11, ['- [ ] Read', '      goal: pages 30/100 @month']),
			log(28, ['- [ ] Read', '      goal: pages 50/100 @month']),
		]
		const loaded = await loadRangeStats(
			{
				loadRange: async (from, to) =>
					logs.filter((l) => l.date >= from && l.date <= to),
				earliestDate: () => logs[0]!.date,
				latestDate: () => Promise.resolve(logs[2]!.date),
			},
			{ ...DEFAULT_STATS_OPTIONS, range: 'this-week' },
			0,
			new Date(2026, 7, 12, 12, 0),
			{ weekStart: 'monday' }
		)
		// This week is the 10th to the 16th; August is read whole: 40 + 30 + 50.
		expect(loaded?.stats.goals[0]).toMatchObject({ achieved: 120, daysMet: 1 })
		expect(loaded?.taskTags).toEqual({ Read: [] })
	})
})
