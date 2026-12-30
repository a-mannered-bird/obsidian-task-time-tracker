import type { TFile } from 'obsidian'
import { DEFAULT_WEEK_START } from 'core/notes/periods'
import { defaultAggregationRuleOf } from 'core/model/goals'
import { parseTasks } from 'core/model/parser'
import { readTagGoals } from 'core/model/tagGoals'
import type { DailyLog, DailyLogSource } from 'core/notes/dailyLogs'
import type { StatsContext } from 'core/stats/loadStats'

/** August 2026: Monday the 3rd, the 10th and the 17th start weeks. */
export const august = (day: number, h = 0, m = 0) =>
	new Date(2026, 7, day, h, m)

type DayTimes = { start?: Date; end?: Date; tagGoals?: string[] }

/** The note of a day of August 2026. */
export function dayNote(
	day: number,
	lines: string[],
	{ start, end, tagGoals = [] }: DayTimes = {}
): DailyLog {
	return noteOn(august(day), lines, { start, end, tagGoals })
}

export function noteOn(
	date: Date,
	lines: string[],
	{ start, end, tagGoals = [] }: DayTimes = {}
): DailyLog {
	return {
		date,
		file: { path: `${date.toDateString()}.md` } as TFile,
		tasks: parseTasks(lines, date),
		dayStart: start ?? null,
		dayEnd: end ?? null,
		tagGoals: readTagGoals(tagGoals),
	}
}

export function noteSource(logs: DailyLog[]): DailyLogSource {
	const byDate = [...logs].sort((a, b) => a.date.valueOf() - b.date.valueOf())
	return {
		loadRange: (from, to) =>
			Promise.resolve(byDate.filter((l) => l.date >= from && l.date <= to)),
		earliestDate: () => byDate[0]?.date ?? null,
		latestDate: () => Promise.resolve(byDate[byDate.length - 1]?.date ?? null),
	}
}

export function statsContext(now: Date): StatsContext {
	return {
		now,
		weekStart: DEFAULT_WEEK_START,
		ruleOf: defaultAggregationRuleOf,
		leftOut: [],
		skipMissing: true,
		colors: { taskColors: {}, tagMappings: [], metricSettings: {} },
	}
}
