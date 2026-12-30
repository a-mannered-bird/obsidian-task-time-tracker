import { addDays } from 'core/notes/dailyNotes'
import type { DailyLog, DailyLogSource } from 'core/notes/dailyLogs'
import {
	buildComparison,
	describePeriods,
	hasLoggedTime,
	NOTHING_TO_COMPARE_ALL_WITH,
	periodsWanted,
	periodValues,
	type Comparison,
	type EarlierPeriod,
} from './progression'
import { countDays, earlierRange, shiftRange } from './ranges'
import { computeRangeStats, type RangeStats, type StatsSettings } from './stats'
import { wholePeriodsSpan } from './goalStats'
import type { WeekStart } from 'core/notes/periods'
import type { StatsBlockOptions } from './statsOptions'

export type LoadedRangeStats = {
	range: { start: Date; end: Date }
	stats: RangeStats
	/** Each task's tags on its latest line in the range, for its color. */
	taskTags: Record<string, string[]>
}

/**
 * Resolve the range (the `all` preset starts at the oldest daily note), load
 * the logs plus the day before (previous end of day) and the rest of the
 * periods its period goals judge whole, and compute the stats.
 * A non-zero `offset` steps that many periods away from the written range
 * (see shiftRange). Returns null when the range cannot be resolved or holds
 * no note at all.
 */
export async function loadRangeStats(
	store: DailyLogSource,
	options: StatsBlockOptions,
	offset: number,
	now: Date,
	settings: StatsSettings
): Promise<LoadedRangeStats | null> {
	const resolved = shiftRange(options.range, offset, now, settings.weekStart)
	if (!resolved) return null

	const start = resolved.start ?? store.earliestDate()
	if (!start) return null
	const range = { start, end: resolved.end }

	const logs = await store.loadRange(addDays(range.start, -1), range.end)
	const stats = computeRangeStats(
		await withWholePeriods(store, logs, range, settings.weekStart),
		{
			range,
			groupBy: options.groupBy,
			filter: options.filter,
			now,
			latestNote: await store.latestDate(now),
			...settings,
		}
	)
	return { range, stats, taskTags: latestTaskTags(logs) }
}

/**
 * The logs of a range (and its day before) with the notes of the period
 * goals' periods outside it.
 */
async function withWholePeriods(
	store: DailyLogSource,
	logs: DailyLog[],
	range: { start: Date; end: Date },
	weekStart: WeekStart
): Promise<DailyLog[]> {
	const whole = wholePeriodsSpan(logs, range, weekStart)
	if (!whole) return logs
	const loadedFrom = addDays(range.start, -1)
	const before =
		whole.start < loadedFrom
			? await store.loadRange(whole.start, addDays(loadedFrom, -1))
			: []
	const after =
		whole.end > range.end
			? await store.loadRange(addDays(range.end, 1), whole.end)
			: []
	return [...before, ...logs, ...after]
}

/**
 * Each task's tags on its latest note, from its first line there (as the
 * vault index takes them).
 */
export function latestTaskTags(logs: DailyLog[]): Record<string, string[]> {
	const tags: Record<string, string[]> = {}
	for (const log of [...logs].sort(
		(a, b) => a.date.valueOf() - b.date.valueOf()
	)) {
		for (const task of [...log.tasks].reverse()) tags[task.name] = task.tags
	}
	return tags
}

/**
 * Load the periods before the one shown at `offset`, most recent first, until
 * enough of them have logged time or the oldest daily note is passed, and
 * compare with them. Null when the block compares with nothing.
 */
export async function loadComparison(
	store: DailyLogSource,
	options: StatsBlockOptions,
	offset: number,
	now: Date,
	settings: StatsSettings
): Promise<Comparison | null> {
	const { compare } = options
	if (compare === 'none') return null
	const shown = shiftRange(options.range, offset, now, settings.weekStart)
	if (!shown) return null
	if (!shown.start) return NOTHING_TO_COMPARE_ALL_WITH

	const earliest = store.earliestDate()
	const wanted = periodsWanted(compare, options.compareWith)
	const earlier: EarlierPeriod[] = []
	let logged = 0
	for (let back = 1; earliest && logged < wanted; back++) {
		const range = earlierRange(
			options.range,
			offset,
			back,
			now,
			settings.weekStart
		)
		if (!range || range.end < earliest) break
		const logs = await store.loadRange(addDays(range.start, -1), range.end)
		const stats = computeRangeStats(
			await withWholePeriods(store, logs, range, settings.weekStart),
			{
				range,
				groupBy: options.groupBy,
				filter: options.filter,
				now,
				...settings,
			}
		)
		const hasData = hasLoggedTime(logs, range)
		if (hasData) logged++
		earlier.push({ values: periodValues(stats), hasData })
	}

	const days = countDays({ start: shown.start, end: shown.end })
	return buildComparison(compare, options.compareWith, earlier, (count) =>
		describePeriods(options.range, days, count)
	)
}
