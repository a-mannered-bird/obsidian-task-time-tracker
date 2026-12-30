import {
	CHART_STYLES,
	compareMode,
	defaultSeries,
	isOverTime,
	type BlockOptions,
	type ChartStyle,
	type ChartType,
	type SeriesOptions,
} from './blockOptions'
import type { KnownData } from './gallery'
import {
	MEASURE_INFO,
	MEASURES,
	otherShows,
	type MeasureId,
	type MeasuredOn,
} from './measures'
import { isRangePreset } from './ranges'
import { parseEach } from './subjects'

/** A choice of the editor, and why it cannot be made. */
export type Choice<T> = { value: T; label: string; off: string | null }

export const CHART_CHOICES: {
	value: ChartType
	label: string
	icon: string
}[] = [
	{ value: 'column', label: 'Columns', icon: 'lucide-chart-column' },
	{ value: 'line', label: 'Line', icon: 'lucide-chart-line' },
	{ value: 'number', label: 'Number', icon: 'lucide-hash' },
	{ value: 'table', label: 'Table', icon: 'lucide-table' },
]

const STYLE_LABELS: Record<ChartStyle, string> = {
	stacked: 'Stacked',
	grouped: 'Side by side',
	straight: 'Straight lines',
	smooth: 'Smooth curves',
}

/** The measures an entry can take on the block's chart. */
export function measureChoices(block: BlockOptions): Choice<MeasureId>[] {
	return MEASURES.map((value) => ({
		value,
		label: MEASURE_INFO[value].label,
		off:
			MEASURE_INFO[value].tableOnly &&
			(block.chart !== 'table' || block.timeSheet)
				? 'Only as a column of a table'
				: null,
	}))
}

/** The styles of the chart; none for a chart that has none. */
export function styleChoices(block: BlockOptions): Choice<ChartStyle>[] {
	const unstackable = block.series.find(
		({ measure }) => !MEASURE_INFO[measure].adds
	)
	return CHART_STYLES[block.chart].map((value) => ({
		value,
		label: STYLE_LABELS[value],
		off:
			value === 'stacked' && unstackable
				? `${MEASURE_INFO[unstackable.measure].label} does not add up`
				: null,
	}))
}

/** What a measure starts on: every task, every goal, or the day. */
export function defaultOf(measure: MeasureId, known: KnownData): string[] {
	const { on } = MEASURE_INFO[measure]
	if (on !== 'goal') return []
	const goal =
		(measure === 'speed' ? known.speedGoals : known.goals)[0] ?? known.goals[0]
	return [goal ?? 'each goal']
}

const sameKind = (a: MeasuredOn, b: MeasuredOn) => a === b

/**
 * The entry with another measure: what it follows stays while the new one can
 * be measured on it, and so do its condition and figure.
 */
export function withMeasure(
	series: SeriesOptions,
	measure: MeasureId,
	known: KnownData
): SeriesOptions {
	const before = MEASURE_INFO[series.measure]
	const info = MEASURE_INFO[measure]
	const show = series.show && otherShows(measure).includes(series.show)
	const speedless = measure === 'speed' && !followsSpeed(series.of, known)
	return {
		...series,
		measure,
		of:
			sameKind(before.on, info.on) && !speedless
				? series.of
				: defaultOf(measure, known),
		when: info.when ? series.when : null,
		show: show ? series.show : null,
		// A scale is written in the unit of what it was for.
		scale: null,
	}
}

function followsSpeed(of: string[], known: KnownData): boolean {
	return of.every(
		(entry) => parseEach(entry) !== null || known.speedGoals.includes(entry)
	)
}

/**
 * The block on another chart, its data kept: options the new chart has no use
 * for are dropped, and so are measures only a table can show, unless nothing
 * would be left.
 */
export function withChart(block: BlockOptions, chart: ChartType): BlockOptions {
	if (chart === block.chart) return block
	const next = { ...block, chart, timeSheet: false }
	const series = block.series.filter(
		({ measure }) => chart === 'table' || !MEASURE_INFO[measure].tableOnly
	)
	const overTime = isOverTime(next)
	return withoutMisfits({
		...next,
		series: series.length ? series : [defaultSeries('time')],
		by: overTime ? block.by : null,
		style:
			block.style && CHART_STYLES[chart].includes(block.style)
				? block.style
				: null,
		panels: chart === 'line' || chart === 'column' ? block.panels : false,
		levels: chart === 'line' || chart === 'column' ? block.levels : [],
		sort: null,
	})
}

/** The table by subject or, as a time sheet, by step. */
export function withTimeSheet(
	block: BlockOptions,
	timeSheet: boolean
): BlockOptions {
	const series = block.series.filter(
		({ measure }) => !timeSheet || !MEASURE_INFO[measure].tableOnly
	)
	return {
		...block,
		timeSheet,
		series: series.length ? series : [defaultSeries('time')],
		by: timeSheet ? block.by : null,
		sort: null,
	}
}

export function withSeries(
	block: BlockOptions,
	series: SeriesOptions[]
): BlockOptions {
	return withoutMisfits({ ...block, series })
}

/** A style its series no longer allow goes back to the chart's own. */
function withoutMisfits(block: BlockOptions): BlockOptions {
	const style = styleChoices(block).find(({ value }) => value === block.style)
	return style?.off ? { ...block, style: null } : block
}

/** One more entry: the next measure of the same thing, to compare with. */
export function withAddedSeries(
	block: BlockOptions,
	known: KnownData
): BlockOptions {
	const last = block.series[block.series.length - 1]
	if (!last) return withSeries(block, [defaultSeries('time')])
	const used = block.series.map(({ measure }) => measure)
	const { on } = MEASURE_INFO[last.measure]
	const next =
		measureChoices(block).find(
			({ value, off }) =>
				off === null &&
				MEASURE_INFO[value].on === on &&
				!used.includes(value) &&
				(value !== 'speed' || followsSpeed(last.of, known))
		)?.value ?? last.measure
	return withSeries(block, [
		...block.series,
		{ ...withMeasure(last, next, known), color: null },
	])
}

/** Which options the chart has, for the editor to show only those. */
export function editorFields(block: BlockOptions): {
	by: boolean
	compare: boolean
	levels: boolean
	panels: boolean
	top: boolean
	scale: boolean
} {
	const drawn = block.chart === 'column' || block.chart === 'line'
	return {
		by: isOverTime(block),
		compare: !(block.chart === 'table' && block.timeSheet),
		levels: drawn,
		panels: drawn && block.series.length > 1,
		top: block.series.some(({ of }) => of.some((name) => parseEach(name))),
		scale: drawn,
	}
}

export const COMPARE_CHOICES = [
	{ value: 'none', label: 'Nothing' },
	{ value: 'usual', label: 'Usual level' },
	{ value: 'previous', label: 'Previous period' },
	{ value: 'last-year', label: 'Last year' },
] as const

/** The comparison as written: null when it is the chart's own already. */
export function withCompare(
	block: BlockOptions,
	compare: (typeof COMPARE_CHOICES)[number]['value']
): BlockOptions {
	const own = compareMode({ ...block, compare: null })
	return { ...block, compare: compare === own ? null : compare }
}

/** How the editor shows a range: a named one, a window, or two dates. */
export type RangeKind = 'last' | 'dates' | 'preset'

export function rangeKind(range: string): RangeKind {
	if (isRangePreset(range)) return 'preset'
	return range.includes('..') ? 'dates' : 'last'
}

export function lastRange(
	count: number,
	unit: 'day' | 'week' | 'month' | 'year'
): string {
	return `last-${count}-${unit}${count === 1 ? '' : 's'}`
}

/** What can be typed after `of`: the `each` entries, then the names known. */
export function ofChoices(measure: MeasureId, known: KnownData): string[] {
	const { on, perfectDays } = MEASURE_INFO[measure]
	if (on === 'day') return []
	if (on === 'goal')
		return [
			'each goal',
			...(perfectDays ? ['perfect days'] : []),
			...known.tags.map((tag) => `each goal in ${tag}`),
			...(measure === 'speed' ? known.speedGoals : known.goals),
		]
	return [
		'each task',
		'each tag',
		...known.tags,
		...known.tasks,
		...known.tags.map((tag) => `each task in ${tag}`),
		...known.tasks.map((task) => `each tag in ${task}`),
	]
}
