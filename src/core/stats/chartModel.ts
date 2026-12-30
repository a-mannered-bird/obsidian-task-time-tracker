import type { PeriodSpan, WeekStart } from 'core/notes/periods'
import type { BlockOptions, Level } from './blockOptions'
import { coveredMinutes, type When } from './dayFacts'
import type { DrawnSeries } from './drawnSeries'
import type { Reading, StatsReader } from './evaluate'
import { MEASURE_INFO } from './measures'
import { scaleOf, type Scale } from './scales'
import type { SeriesLook } from './seriesLooks'
import {
	automaticStep,
	stepLabel,
	stepsOf,
	stepTitle,
	type Step,
	type StepSize,
} from './steps'
import { countDays } from './ranges'
import { formatValue, parseScale, unitKey, type Unit } from './units'
import { median } from 'core/model/aggregate'

export type ChartStep = Step & { label: string; title: string }

export type ChartSeries = {
	id: string
	label: string
	unit: Unit
	/** Which of the chart's scales it is drawn on. */
	scale: string
	look: SeriesLook
	/** One per step; null where there is nothing to show. */
	values: (number | null)[]
	/** The part of each value shared with other tasks, to hatch. */
	shared: number[] | null
	/** The same steps of the period compared with. */
	before: (number | null)[] | null
}

export type LevelLine = {
	level: Level | 'usual'
	/** The series it is of; null for the whole of a stacked column. */
	seriesId: string | null
	unit: Unit
	scale: string
	value: number
	label: string
}

export type ChartModel = {
	steps: ChartStep[]
	series: ChartSeries[]
	stacked: boolean
	/**
	 * Minutes of each step really covered, tasks at once counting once; null
	 * when no two of the stacked tasks ever ran together.
	 */
	covered: number[] | null
	/**
	 * One per unit, or per series when each has a graph of its own: their
	 * heights are then not compared.
	 */
	scales: Map<string, Scale>
	levels: LevelLine[]
	/** Problems with the scales the block sets. */
	problems: string[]
}

export type ChartSource = {
	block: BlockOptions
	reader: StatsReader
	range: PeriodSpan
	drawn: DrawnSeries[]
	weekStart: WeekStart
	now: Date
	/** The period compared with, once loaded. */
	before: {
		/** Another period's steps, or the usual level of a step. */
		previous: { reader: StatsReader; range: PeriodSpan } | null
		usual: { reader: StatsReader; range: PeriodSpan }[]
	} | null
}

function stepSizeOf(
	{ by }: Pick<BlockOptions, 'by'>,
	range: PeriodSpan
): StepSize {
	return by ?? automaticStep(countDays(range))
}

export function chartSteps(
	block: Pick<BlockOptions, 'by'>,
	range: PeriodSpan,
	weekStart: WeekStart,
	now: Date
): ChartStep[] {
	const size = stepSizeOf(block, range)
	const steps = stepsOf(range, size, weekStart, now)
	const years = new Set(
		steps.flatMap(({ start, end }) => [start.getFullYear(), end.getFullYear()])
	)
	return steps.map((step) => ({
		...step,
		label: stepLabel(step, size, steps),
		title: stepTitle(step, size, years.size > 1),
	}))
}

/** The series' figure over a span, Other adding up those folded into it. */
export function readDrawn(
	reader: StatsReader,
	readings: Reading[],
	span: PeriodSpan,
	range: PeriodSpan
): number | null {
	const [only] = readings
	if (readings.length === 1 && only) return reader.read(only, span, range).value
	const values = readings.flatMap(
		(reading) => reader.read(reading, span, range).value ?? []
	)
	return values.length ? values.reduce((sum, value) => sum + value, 0) : null
}

/**
 * Columns stack by default when they are parts of one thing: the same
 * measure, adding up, of different tasks or tags.
 */
function isStacked(block: BlockOptions, drawn: DrawnSeries[]): boolean {
	if (block.chart !== 'column') return false
	if (block.style) return block.style === 'stacked'
	const conditions = new Set(
		drawn.map(({ options: { measure, when, show } }) =>
			JSON.stringify([measure, when, show])
		)
	)
	return (
		conditions.size === 1 &&
		drawn.every(({ options }) => MEASURE_INFO[options.measure].adds)
	)
}

/** Everything a chart over time draws. */
export function chartModel(source: ChartSource): ChartModel {
	const { block, reader, range, drawn, weekStart, now, before } = source
	const steps = chartSteps(block, range, weekStart, now)
	const stacked = isStacked(block, drawn)
	const problems: string[] = []

	const previousSteps =
		before?.previous &&
		stepsOf(
			before.previous.range,
			stepSizeOf(block, range),
			weekStart,
			before.previous.range.end
		)
	const plainTime = drawn.every(
		({ options: { measure, when, show } }) =>
			measure === 'time' && when === null && show === null
	)
	const showsOverlap = stacked && plainTime
	const apart =
		block.panels && new Set(drawn.map(({ unit }) => unitKey(unit))).size === 1
	const series = drawn.map((entry): ChartSeries => {
		const values = steps.map((step) =>
			readDrawn(reader, entry.readings, step, range)
		)
		return {
			id: entry.id,
			label: entry.label,
			unit: entry.unit,
			scale: apart ? entry.id : unitKey(entry.unit),
			look: entry.look,
			values,
			shared:
				showsOverlap && entry.readings.every((r) => r.subject.kind === 'task')
					? steps.map(
							(step) =>
								readDrawn(
									reader,
									entry.readings.map((r) => ({ ...r, when: SHARED })),
									step,
									range
								) ?? 0
						)
					: null,
			before:
				previousSteps && before?.previous
					? steps.map((_, i) => {
							const step = previousSteps[i]
							return step
								? readDrawn(
										before.previous!.reader,
										entry.readings,
										step,
										before.previous!.range
									)
								: null
						})
					: null,
		}
	})
	const subjects = drawn.flatMap(({ readings }) =>
		readings.map((r) => r.subject)
	)
	const covered =
		showsOverlap && subjects.length > 1
			? steps.map((step) =>
					reader
						.daysIn(step)
						.reduce((sum, facts) => sum + coveredMinutes(facts, subjects), 0)
				)
			: null
	const totals = steps.map((_, i) =>
		series.reduce((sum, { values }) => sum + (values[i] ?? 0), 0)
	)
	const levels = levelLines(source, series, steps, stacked ? totals : null)

	const scales = new Map<string, Scale>()
	for (const { unit, scale } of series) {
		if (scales.has(scale)) continue
		const same = series.filter((entry) => entry.scale === scale)
		const written = drawn.find(
			({ id, options }) =>
				options.scale !== null && same.some((entry) => entry.id === id)
		)?.options.scale
		const chosen = written ? parseScale(unit, written) : null
		if (written && !chosen) problems.push(scaleProblem(unit, written))
		const values = [
			...(stacked
				? [
						...totals,
						...steps.map((_, i) =>
							series.reduce((sum, s) => sum + (s.before?.[i] ?? 0), 0)
						),
					]
				: same.flatMap((entry) => [
						...entry.values.flatMap((value) => value ?? []),
						...(entry.before ?? []).flatMap((value) => value ?? []),
					])),
			...levels.flatMap((line) => (line.scale === scale ? line.value : [])),
		]
		scales.set(scale, scaleOf(unit, values, chosen))
	}
	const overlaps = covered?.some((minutes, i) => minutes < totals[i]!) ?? false
	return {
		steps,
		series,
		stacked,
		covered: overlaps ? covered : null,
		scales,
		levels,
		problems,
	}
}

const SHARED: When = { kind: 'shared' }

function scaleProblem(unit: Unit, written: string): string {
	const example =
		unit.kind === 'duration'
			? '0..3h'
			: unit.kind === 'clock'
				? '06:00..10:00'
				: '0..10'
	return `scale: "${written}" does not fit. Write its two ends, like ${example}.`
}

const LEVEL_LABEL: Record<Level | 'usual', string> = {
	target: 'Target',
	average: 'Average',
	median: 'Median',
	highest: 'Highest',
	usual: 'Usual',
}

function levelLines(
	{ block, reader, range, drawn, weekStart, before }: ChartSource,
	series: ChartSeries[],
	steps: ChartStep[],
	totals: number[] | null
): LevelLine[] {
	const lines: LevelLine[] = []
	const add = (
		level: Level | 'usual',
		of: ChartSeries | null,
		value: number | null
	) => {
		if (value === null) return
		const unit = of?.unit ?? series[0]!.unit
		const name = [
			LEVEL_LABEL[level],
			of && series.length > 1 ? of.label : null,
			formatValue(unit, value),
		]
		lines.push({
			level,
			seriesId: of?.id ?? null,
			unit,
			scale: (of ?? series[0]!).scale,
			value,
			label: name.filter((part) => part !== null).join(' · '),
		})
	}
	if (series.length === 0) return lines
	// A step still running would pull the average down.
	const settled = (values: (number | null)[]) => {
		const past = values.filter((_, i) => !steps[i]!.unfinished)
		return (past.length ? past : values).flatMap((value) => value ?? [])
	}
	for (const level of block.levels) {
		if (level === 'target') {
			for (const [i, entry] of drawn.entries()) {
				const target = targetReading(entry, reader)
				if (!target) continue
				const targets = steps.map(
					(step) => reader.read(target, step, range).value
				)
				const known = settled(targets)
				add(level, series[i]!, known[known.length - 1] ?? null)
			}
			continue
		}
		const of = totals
			? [{ entry: null, values: settled(totals) }]
			: series.map((entry) => ({ entry, values: settled(entry.values) }))
		for (const { entry, values } of of)
			add(level, entry, values.length ? levelOf(level, values) : null)
	}
	if (before?.usual.length) {
		const size = stepSizeOf(block, range)
		const usualOf = (readings: Reading[]) => {
			const values = before.usual.flatMap((period) =>
				stepsOf(period.range, size, weekStart, period.range.end).flatMap(
					(step) => readDrawn(period.reader, readings, step, period.range) ?? []
				)
			)
			return values.length ? levelOf('average', values) : null
		}
		if (totals) add('usual', null, usualOf(drawn.flatMap((d) => d.readings)))
		else
			for (const [i, entry] of drawn.entries())
				add('usual', series[i]!, usualOf(entry.readings))
	}
	return lines
}

function levelOf(level: Exclude<Level, 'target'>, values: number[]): number {
	switch (level) {
		case 'average':
			return values.reduce((sum, value) => sum + value, 0) / values.length
		case 'median':
			return median(values)
		case 'highest':
			return Math.max(...values)
	}
}

/** The target a series is held against: its goal's, or its time goal's. */
function targetReading(
	{ options, subject }: DrawnSeries,
	reader: StatsReader
): Reading | null {
	const goal =
		options.measure === 'result' && subject.kind === 'goal'
			? subject
			: options.measure === 'time' &&
				  options.when === null &&
				  (subject.kind === 'task' || subject.kind === 'tag')
				? ({
						kind: 'goal',
						owner: subject.kind === 'task' ? subject.name : subject.tag,
						metric: null,
						period: null,
					} as const)
				: null
	if (options.show !== null || !goal || !reader.goal(goal)) return null
	return { measure: 'target', subject: goal, when: null, show: null }
}
