import { addDays } from 'core/notes/dailyNotes'
import type { DailyLogSource } from 'core/notes/dailyLogs'
import type { PeriodSpan } from 'core/notes/periods'
import {
	compareMode,
	isOverTime,
	type BlockOptions,
	type CompareMode,
} from './blockOptions'
import { chartModel, type ChartModel } from './chartModel'
import { drawnSeries, type ColorSettings, type Drawn } from './drawnSeries'
import { StatsReader, type StatsRules } from './evaluate'
import {
	numberTiles,
	subjectTable,
	timeSheet,
	type Baseline,
	type NumberTile,
	type TableModel,
} from './figures'
import { judgedRange } from './goalRecords'
import { MEASURE_INFO } from './measures'
import {
	countDays,
	describePeriods,
	earlierRange,
	lastYearRange,
	shiftRange,
} from './ranges'
import type { SeriesLook } from './seriesLooks'

/** The periods averaged into the usual level: enough to smooth one odd week. */
const USUAL_PERIODS = 4

export type StatsContext = Omit<StatsRules, 'skipEmptyDays' | 'latestNote'> & {
	colors: ColorSettings
}

/** The notes of a block's period, ready to be read. */
export type LoadedPeriod = {
	range: PeriodSpan
	reader: StatsReader
	/** Days of the period with something logged. */
	loggedDays: number
}

export type StatsContent =
	| { kind: 'chart'; chart: ChartModel }
	| { kind: 'number'; tiles: NumberTile[] }
	| { kind: 'table'; table: TableModel }

export type StatsView = {
	range: PeriodSpan
	content: StatsContent
	drawn: Drawn
	/** Nothing to show in the period. */
	empty: boolean
	/** What the period holds no data for: subjects, or whole series. */
	missing: string[]
}

/**
 * Load the period shown `offset` periods away from the block's range: its
 * notes, the day before (an off time starts there), whole periods of its
 * weekly, monthly and yearly goals, and all notes before for a streak. Null
 * when it holds no note at all.
 */
export async function loadPeriod(
	source: DailyLogSource,
	block: BlockOptions,
	offset: number,
	context: StatsContext
): Promise<LoadedPeriod | null> {
	const { now, weekStart } = context
	const resolved = shiftRange(block.range, offset, now, weekStart)
	const start = resolved && (resolved.start ?? source.earliestDate())
	return resolved && start
		? loadRange(source, block, { start, end: resolved.end }, context)
		: null
}

async function loadRange(
	source: DailyLogSource,
	block: BlockOptions,
	range: PeriodSpan,
	context: StatsContext
): Promise<LoadedPeriod> {
	const measures = block.series.map(({ measure }) => measure)
	const ofGoals = measures.some(
		(measure) => MEASURE_INFO[measure].on === 'goal'
	)
	const loaded = { start: addDays(range.start, -1), end: range.end }
	let logs = await source.loadRange(loaded.start, loaded.end)
	if (ofGoals) {
		const inRange = logs.filter(({ date }) => date >= range.start)
		const judged = judgedRange(
			range,
			inRange.flatMap(({ tasks, tagGoals }) => [
				...tasks.flatMap((task) => task.goals),
				...tagGoals.map((goal) => ({ ...goal, kind: 'time' as const })),
			]),
			context.weekStart
		)
		const from = measures.includes('streak')
			? (source.earliestDate() ?? judged.start)
			: judged.start
		logs = [
			...(from < loaded.start
				? await source.loadRange(from, addDays(loaded.start, -1))
				: []),
			...logs,
			...(judged.end > loaded.end
				? await source.loadRange(addDays(loaded.end, 1), judged.end)
				: []),
		]
	}
	const reader = new StatsReader(logs, {
		...context,
		skipEmptyDays: block.skipEmptyDays,
		latestNote: await source.latestDate(context.now),
	})
	return {
		range,
		reader,
		loggedDays: reader.daysIn(range).filter(({ covered }) => covered > 0)
			.length,
	}
}

/** What the block is compared with, or why it cannot be. */
export type Comparison =
	| { status: 'ready'; baseline: Baseline }
	| { status: 'unavailable'; reason: string }

/**
 * Load the periods the block compares with. The usual level skips those
 * without any logged time; the previous one is compared with as it was.
 * Null when it compares with nothing.
 */
export async function loadComparison(
	source: DailyLogSource,
	block: BlockOptions,
	offset: number,
	shown: PeriodSpan,
	context: StatsContext
): Promise<Comparison | null> {
	const mode = compareMode(block)
	if (mode === 'none') return null
	const { now, weekStart } = context
	const earliest = source.earliestDate()
	const days = countDays(shown)
	if (!earliest) return NO_EARLIER_DATA
	if (mode === 'last-year') {
		const range = lastYearRange(block.range, shown)
		if (range.end < earliest) return NO_EARLIER_DATA
		return ready(
			mode,
			[await loadRange(source, block, range, context)],
			'a year earlier'
		)
	}
	if (block.range.trim() === 'all')
		return { status: 'unavailable', reason: 'Nothing to compare all with' }

	const wanted = mode === 'usual' ? USUAL_PERIODS : 1
	const periods: LoadedPeriod[] = []
	for (let back = 1; periods.length < wanted; back++) {
		const range = earlierRange(block.range, offset, back, now, weekStart)
		if (!range || range.end < earliest) break
		const period = await loadRange(source, block, range, context)
		if (mode === 'previous' || period.loggedDays > 0) periods.push(period)
	}
	if (periods.length === 0) return NO_EARLIER_DATA
	return ready(
		mode,
		periods,
		mode === 'usual'
			? `the average of ${describePeriods(block.range, days, periods.length)}`
			: 'the period before'
	)
}

const NO_EARLIER_DATA: Comparison = {
	status: 'unavailable',
	reason: 'No earlier data',
}

function ready(
	mode: Exclude<CompareMode, 'none'>,
	periods: LoadedPeriod[],
	description: string
): Comparison {
	return { status: 'ready', baseline: { mode, periods, description } }
}

/** What the block draws from its period, with the comparison once loaded. */
export function statsView(
	block: BlockOptions,
	{ range, reader }: LoadedPeriod,
	baseline: Baseline | null,
	{ now, weekStart, ruleOf, colors }: StatsContext,
	known?: ReadonlyMap<string, SeriesLook>
): StatsView {
	const drawn = drawnSeries(block, reader, range, ruleOf, colors, known)
	const { series } = drawn
	const content = ((): StatsContent => {
		if (block.chart === 'number')
			return {
				kind: 'number',
				tiles: numberTiles(series, reader, range, baseline),
			}
		if (block.chart === 'table')
			return {
				kind: 'table',
				table: isOverTime(block)
					? timeSheet(block, series, reader, range, weekStart, now)
					: subjectTable(block, series, reader, range, baseline),
			}
		const usual = baseline?.mode === 'usual'
		return {
			kind: 'chart',
			chart: chartModel({
				block,
				reader,
				range,
				drawn: series,
				weekStart,
				now,
				before: baseline && {
					previous: usual ? null : (baseline.periods[0] ?? null),
					usual: usual ? baseline.periods : [],
				},
			}),
		}
	})()
	const blank =
		content.kind === 'chart'
			? content.chart.series.filter(({ values }) =>
					values.every((value) => value === null)
				)
			: []
	const empty = isEmpty(content, series.length)
	return {
		range,
		content,
		drawn,
		empty,
		missing: [
			...drawn.missing,
			...(empty ? [] : blank.map(({ label }) => label)),
		],
	}
}

function isEmpty(content: StatsContent, series: number): boolean {
	if (series === 0) return true
	return (
		content.kind === 'chart' &&
		content.chart.series.every(({ values }) => values.every((v) => !v))
	)
}
