import { plural } from 'core/model/plural'
import type { PeriodSpan } from 'core/notes/periods'
import { strong, type RichLine } from 'core/model/richText'
import { type BlockOptions, type SortOrder } from './blockOptions'
import {
	COMPARED_WITH,
	describeChange,
	type Change,
	type Direction,
} from './change'
import { chartSteps, readDrawn } from './chartModel'
import { coveredMinutes, partnerMinutes } from './dayFacts'
import { measureLabel, OTHER, type DrawnSeries } from './drawnSeries'
import { lessIsBetter, type StatsReader, type Value } from './evaluate'
import { MEASURE_INFO } from './measures'
import type { WeekStart } from 'core/notes/periods'
import { subjectLabel, type Subject } from './subjects'
import { formatValue, type Unit } from './units'

/** The periods a figure is compared with: one, or the several of `usual`. */
export type Baseline = {
	mode: Exclude<BlockOptions['compare'], null | 'none'>
	periods: { reader: StatsReader; range: PeriodSpan }[]
	/** `the week before`, `average of 4 weeks`, for tooltips. */
	description: string
}

/** The figure before: that of the one period, or the average of several. */
function baselineValue(baseline: Baseline, entry: DrawnSeries): number | null {
	const values = baseline.periods.flatMap(
		({ reader, range }) => readDrawn(reader, entry.readings, range, range) ?? []
	)
	return values.length
		? values.reduce((sum, value) => sum + value, 0) / values.length
		: null
}

/** Which way a goal calls the figure better. */
function directionOf(
	{ options, subject }: DrawnSeries,
	reader: StatsReader
): Direction {
	const { measure } = options
	if (measure === 'met' || measure === 'streak') return 'more'
	const goal: Subject | null =
		subject.kind === 'goal'
			? subject
			: measure === 'time' &&
				  (subject.kind === 'task' || subject.kind === 'tag')
				? {
						kind: 'goal',
						owner: subject.kind === 'task' ? subject.name : subject.tag,
						metric: null,
						period: null,
					}
				: null
	const record = goal?.kind === 'goal' ? reader.goal(goal) : null
	if (!record || measure === 'target') return null
	return measure !== 'speed' && lessIsBetter(record.goal) ? 'less' : 'more'
}

function changeOf(
	entry: DrawnSeries,
	current: number | null,
	baseline: Baseline | null,
	reader: StatsReader
): (Change & { before: number }) | null {
	const before = baseline && baselineValue(baseline, entry)
	if (current === null || before === null) return null
	return {
		...describeChange(entry.unit, current, before, directionOf(entry, reader)),
		before,
	}
}

/** `5 of 7 days`, or the value with its unit. */
function formatFigure(unit: Unit, { value, outOf }: Value): string {
	return outOf === undefined || value === null || unit.kind !== 'count'
		? formatValue(unit, value)
		: `${value} of ${plural(outOf, unit.noun)}`
}

export type NumberTile = {
	id: string
	label: string
	value: string
	/** `▲ 3h 20m · +18% vs usual`. */
	change: (Change & { tooltip: RichLine[] }) | null
	color: string
}

export function numberTiles(
	drawn: DrawnSeries[],
	reader: StatsReader,
	range: PeriodSpan,
	baseline: Baseline | null
): NumberTile[] {
	return drawn.map((entry) => {
		const [reading] = entry.readings
		const figure: Value =
			entry.readings.length === 1 && reading
				? reader.read(reading, range)
				: { value: readDrawn(reader, entry.readings, range, range) }
		const change = changeOf(entry, figure.value, baseline, reader)
		return {
			id: entry.id,
			label: entry.label,
			value: formatFigure(entry.unit, figure),
			change:
				change && baseline
					? {
							tone: change.tone,
							text: `${change.text} vs ${COMPARED_WITH[baseline.mode]}`,
							tooltip: [
								[
									{
										text: `${formatValue(entry.unit, change.before)}, ${baseline.description}`,
									},
								],
							],
						}
					: null,
			color: entry.look.color,
		}
	})
}

export type TableCell = {
	text: string
	tooltip?: RichLine[]
	tone?: 'good' | 'neutral'
	/** What the column sorts by; null goes last either way. */
	sortBy: number | string | null
}

export type TableColumn = {
	/** What `sort` calls it. */
	id: string
	label: string
	numeric: boolean
	tooltip?: RichLine[]
}

export type TableRow = {
	id: string
	/** The row's color, for the mark before its name. */
	color: string | null
	cells: TableCell[]
	faded?: boolean
}

export type TableModel = {
	columns: TableColumn[]
	rows: TableRow[]
	footer: TableCell[] | null
	sort: SortOrder | null
}

const EMPTY: TableCell = { text: '–', sortBy: null }
const NAME_COLUMN = 'name'
const STEP_COLUMN = 'date'
const TREND_COLUMN = 'trend'

const COLUMN_HELP: Partial<Record<string, string>> = {
	share:
		'Part of all the time you logged. Tasks that ran at the same time each count their full time, so shares can add up to more than 100%.',
	overlap: "Time shared with another task, out of the task's time.",
	accuracy:
		'Time tracked as a share of the estimate, over completed tasks that had one.',
	progress: 'The result as a share of the target.',
	speed:
		"Results per hour of the task's tracked time, over the days with both.",
	met: 'Days met, or weeks, months or years for a goal over one, out of those with a target.',
	streak: 'Times in a row the target was reached, as it stands at the end.',
}

function rowNameLabel(drawn: DrawnSeries[]): string {
	const kinds = new Set(
		drawn
			.filter(({ readings }) => readings.length === 1)
			.map(({ subject }) => subject.kind)
	)
	const [only] = kinds
	if (kinds.size !== 1) return 'Name'
	return only === 'task'
		? 'Task'
		: only === 'tag'
			? 'Tag'
			: only === 'goal'
				? 'Goal'
				: 'Name'
}

/** A table with a row per task, tag or goal, and a column per measure. */
export function subjectTable(
	block: BlockOptions,
	drawn: DrawnSeries[],
	reader: StatsReader,
	range: PeriodSpan,
	baseline: Baseline | null
): TableModel {
	const conditions = [
		...new Map(
			drawn.map((entry) => [measureLabel(entry.options), entry])
		).entries(),
	]
	const measures = conditions.map(([, { options }]) => options.measure)
	const columnOf = conditions.map(([label, { options }]) => ({
		label,
		// The measure's bare name while a single column has it.
		id:
			measures.filter((measure) => measure === options.measure).length === 1
				? options.measure
				: label.toLowerCase(),
		measure: options.measure,
	}))
	const columns: TableColumn[] = [
		{ id: NAME_COLUMN, label: rowNameLabel(drawn), numeric: false },
		...columnOf.map(({ id, label, measure }) => ({
			id,
			label,
			numeric: true,
			...help(COLUMN_HELP[measure]),
		})),
		...(baseline
			? [
					{
						id: TREND_COLUMN,
						label: 'Trend',
						numeric: true,
						...help(
							`Change of ${conditions[0]?.[0].toLowerCase() ?? 'the first column'} against ${baseline.description}.`
						),
					},
				]
			: []),
	]

	const rowNames = [
		...new Map(drawn.map((entry) => [rowName(entry), entry])).keys(),
	]
	const rows = rowNames.map((name): TableRow => {
		const ofRow = drawn.filter((entry) => rowName(entry) === name)
		const [first] = ofRow
		const cells = conditions.map(([label]) => {
			const entry = ofRow.find((e) => measureLabel(e.options) === label)
			return entry ? figureCell(entry, reader, range) : EMPTY
		})
		return {
			id: name,
			color: first?.look.color ?? null,
			cells: [
				{ text: name, sortBy: name.toLowerCase() },
				...cells,
				...(baseline
					? [trendCell(ofRow, conditions[0]?.[0], reader, range, baseline)]
					: []),
			],
		}
	})
	const footer = totalRow(
		drawn,
		conditions.map(([label]) => label),
		reader,
		range
	)
	return {
		columns,
		rows: sortRows(rows, columns, block.sort),
		footer:
			footer && rows.length > 1
				? [...footer, ...(baseline ? [{ text: '', sortBy: null }] : [])]
				: null,
		sort: block.sort,
	}
}

const help = (text: string | undefined) =>
	text ? { tooltip: [[{ text }]] } : {}

function rowName(entry: DrawnSeries): string {
	return entry.readings.length > 1
		? OTHER
		: subjectLabel(entry.subject) || entry.label
}

function figureCell(
	entry: DrawnSeries,
	reader: StatsReader,
	range: PeriodSpan
): TableCell {
	const [reading] = entry.readings
	const figure: Value =
		entry.readings.length === 1 && reading
			? reader.read(reading, range)
			: { value: readDrawn(reader, entry.readings, range, range) }
	const cell: TableCell = {
		text: formatFigure(entry.unit, figure),
		sortBy: figure.value,
	}
	const tooltip = cellTooltip(entry, reader, range)
	return tooltip.length ? { ...cell, tooltip } : cell
}

/** What stands behind an overlap or a speed. */
function cellTooltip(
	{ options, subject }: DrawnSeries,
	reader: StatsReader,
	range: PeriodSpan
): RichLine[] {
	if (options.measure === 'overlap' && subject.kind === 'task')
		return partnerLines(subject.name, reader, range)
	if (options.measure === 'speed' && subject.kind === 'goal')
		return reader.speedSplit(subject, range).map((text) => [{ text }])
	return []
}

const PARTNERS_SHOWN = 6

/** `with **Email** · 30m`, the biggest first. */
function partnerLines(
	name: string,
	reader: StatsReader,
	range: PeriodSpan
): RichLine[] {
	const totals = new Map<string, number>()
	for (const facts of reader.daysIn(range)) {
		for (const [partner, minutes] of Object.entries(
			partnerMinutes(facts, name)
		))
			totals.set(partner, (totals.get(partner) ?? 0) + minutes)
	}
	const sorted = [...totals].sort((a, b) => b[1] - a[1])
	const rest = sorted
		.slice(PARTNERS_SHOWN)
		.reduce((sum, [, minutes]) => sum + minutes, 0)
	return [
		...sorted
			.slice(0, PARTNERS_SHOWN)
			.map(
				([partner, minutes]): RichLine => [
					{ text: 'with ' },
					strong(partner),
					{ text: ` · ${formatValue({ kind: 'duration' }, minutes)}` },
				]
			),
		...(rest > 0
			? [[{ text: `with others · ${formatValue({ kind: 'duration' }, rest)}` }]]
			: []),
	]
}

function trendCell(
	ofRow: DrawnSeries[],
	firstColumn: string | undefined,
	reader: StatsReader,
	range: PeriodSpan,
	baseline: Baseline
): TableCell {
	const entry = ofRow.find((e) => measureLabel(e.options) === firstColumn)
	if (!entry) return EMPTY
	const current = readDrawn(reader, entry.readings, range, range)
	const change = changeOf(entry, current, baseline, reader)
	if (!change || current === null) return EMPTY
	return {
		text: change.text,
		tone: change.tone,
		sortBy: current - change.before,
		tooltip: [
			[strong(rowName(entry))],
			[{ text: `This period · ${formatValue(entry.unit, current)}` }],
			[
				{
					text: `${formatValue(entry.unit, change.before)}, ${baseline.description}`,
				},
			],
		],
	}
}

/**
 * The totals of the columns that have one: time once for tasks running
 * together, other additive figures summed. Null when none does.
 */
function totalRow(
	drawn: DrawnSeries[],
	labels: string[],
	reader: StatsReader,
	range: PeriodSpan
): TableCell[] | null {
	const days = reader.daysIn(range)
	const cells = labels.map((label): TableCell => {
		const column = drawn.filter(
			(entry) => measureLabel(entry.options) === label
		)
		const [first] = column
		const none: TableCell = { text: '', sortBy: null }
		if (!first || !MEASURE_INFO[first.options.measure].adds) return none
		if (first.options.show && first.options.show !== 'total') return none
		const sum = column.reduce(
			(total, entry) =>
				total + (readDrawn(reader, entry.readings, range, range) ?? 0),
			0
		)
		if (first.options.measure !== 'time' || first.options.when)
			return { text: formatValue(first.unit, sum), sortBy: sum }
		const subjects = column.flatMap(({ readings }) =>
			readings.map((r) => r.subject)
		)
		const covered = days.reduce(
			(total, facts) => total + coveredMinutes(facts, subjects),
			0
		)
		return {
			text: formatValue(first.unit, covered),
			sortBy: covered,
			...(sum > covered
				? {
						tooltip: [
							[
								{
									text: `Time at once counts once: the rows add up to ${formatValue(first.unit, sum)}, ${formatValue(first.unit, sum - covered)} of it shared.`,
								},
							],
						],
					}
				: {}),
		}
	})
	return cells.some(({ text }) => text !== '')
		? [{ text: 'Total', sortBy: null }, ...cells]
		: null
}

/** A table with a row per step, and a column per series. */
export function timeSheet(
	block: BlockOptions,
	drawn: DrawnSeries[],
	reader: StatsReader,
	range: PeriodSpan,
	weekStart: WeekStart,
	now: Date
): TableModel {
	const columns: TableColumn[] = [
		{ id: STEP_COLUMN, label: 'Date', numeric: false },
		...drawn.map(({ label }) => ({
			id: label.toLowerCase(),
			label,
			numeric: true,
		})),
	]
	const figure = (entry: DrawnSeries, span: PeriodSpan): TableCell => {
		const [reading] = entry.readings
		const value: Value =
			entry.readings.length === 1 && reading
				? reader.read(reading, span, range)
				: { value: readDrawn(reader, entry.readings, span, range) }
		return { text: formatFigure(entry.unit, value), sortBy: value.value }
	}
	const rows = chartSteps(block, range, weekStart, now).map(
		(step): TableRow => ({
			id: step.title,
			color: null,
			cells: [
				{ text: step.title, sortBy: step.start.valueOf() },
				...drawn.map((entry) => figure(entry, step)),
			],
			...(step.unfinished ? { faded: true } : {}),
		})
	)
	return {
		columns,
		rows: sortRows(rows, columns, block.sort),
		footer:
			rows.length > 1
				? [
						{ text: 'Whole period', sortBy: null },
						...drawn.map((entry) => figure(entry, range)),
					]
				: null,
		sort: block.sort,
	}
}

function sortRows(
	rows: TableRow[],
	columns: TableColumn[],
	sort: SortOrder | null
): TableRow[] {
	const index = columns.findIndex(({ id }) => id === sort?.column)
	if (!sort || index === -1) return rows
	const direction = sort.descending ? -1 : 1
	return [...rows].sort((a, b) => {
		const x = a.cells[index]!.sortBy
		const y = b.cells[index]!.sortBy
		if (x === null || y === null) return Number(x === null) - Number(y === null)
		return typeof x === 'string' && typeof y === 'string'
			? direction * x.localeCompare(y)
			: direction * (Number(x) - Number(y))
	})
}

/** The order after a click on a header: highest first, then lowest first. */
export function nextSort(
	current: SortOrder | null,
	column: TableColumn
): SortOrder {
	return current?.column === column.id
		? { column: column.id, descending: !current.descending }
		: // Names and dates read best from their start.
			{ column: column.id, descending: column.numeric }
}
