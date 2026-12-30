import type { MetricSettings } from 'core/goals/goalStyle'
import { cardColor } from 'core/goals/goalStyle'
import { hasSpeed } from 'core/goals/goalSpeed'
import { keyPeriod } from 'core/goals/goalEdits'
import { goalLabel } from 'core/goals/goalCards'
import { tagColor, taskColor } from 'core/model/chartColors'
import type { AggregationRuleOf } from 'core/model/goals'
import type { TagMapping } from 'core/model/types/tags'
import type { PeriodSpan } from 'core/notes/periods'
import {
	formatWhen,
	seriesLimit,
	type BlockOptions,
	type SeriesOptions,
} from './blockOptions'
import type { Reading, StatsReader } from './evaluate'
import { rangeLabel } from './ranges'
import type { GoalRecord } from './goalRecords'
import { MEASURE_INFO, showLabel, type MeasureId } from './measures'
import {
	OTHER_COLOR,
	seriesLooks,
	type LookRequest,
	type SeriesLook,
} from './seriesLooks'
import {
	formatSubject,
	isTag,
	parseEach,
	parseSubject,
	subjectLabel,
	type Each,
	type Subject,
} from './subjects'
import type { Unit } from './units'

export const OTHER = 'Other'

/** What was planned or aimed for, drawn as an outline beside the rest. */
const EXPECTED: MeasureId[] = ['estimate', 'target']

/** One set of data as it is drawn. */
export type DrawnSeries = {
	id: string
	label: string
	options: SeriesOptions
	subject: Subject
	/** What it adds up: itself, or every series folded into Other. */
	readings: Reading[]
	unit: Unit
	look: SeriesLook
}

/** What the settings say of colors. */
export type ColorSettings = {
	taskColors: Record<string, string>
	tagMappings: TagMapping[]
	metricSettings: MetricSettings
}

export type Drawn = {
	series: DrawnSeries[]
	/** Series left out: what no longer fits and cannot be added up. */
	hidden: number
	/** Subjects named by the block that the period knows nothing of. */
	missing: string[]
}

type Candidate = { options: SeriesOptions; subject: Subject; unit: Unit }

const subjectId = (subject: Subject, options: SeriesOptions) =>
	subject.kind === 'day'
		? options.measure
		: `${subject.kind} ${formatSubject(subject)}`

/** The tasks, tags or goals of the period that `each …` stands for. */
function eachSubject(
	{ each, in: within }: Each,
	reader: StatsReader,
	range: PeriodSpan,
	ruleOf: AggregationRuleOf,
	options: SeriesOptions
): Subject[] {
	const tasks = reader.daysIn(range).flatMap((facts) => facts.tasks)
	const inside = tasks.filter(
		({ name, tags }) =>
			within === null ||
			(isTag(within) ? tags.includes(within) : name === within)
	)
	if (each === 'task')
		return [...new Set(inside.map(({ name }) => name))].map((name) => ({
			kind: 'task',
			name,
		}))
	if (each === 'tag')
		return [...new Set(inside.flatMap(({ tags }) => tags))].map((tag) => ({
			kind: 'tag',
			tag,
		}))
	const names = new Set(inside.map(({ name }) => name))
	const isInside = ({ key, tag }: GoalRecord) =>
		within === null || (tag === null ? names.has(key.taskName) : tag === within)
	return [...reader.goals().values()]
		.filter(
			(record) =>
				record.setOn.some((day) => day >= range.start && day <= range.end) &&
				isInside(record) &&
				(options.measure !== 'speed' || hasSpeed(record.goal, ruleOf))
		)
		.map((record) => ({
			kind: 'goal',
			owner: record.tag ?? record.key.taskName,
			metric: record.goal.kind === 'time' ? null : goalLabel(record.goal),
			period: keyPeriod(record.key),
		}))
}

function readingOf({ options, subject }: Candidate): Reading {
	const { measure, when, show } = options
	return { measure, subject, when, show }
}

/**
 * The series to draw over the period: each entry of `of` one of its own, the
 * tasks, tags or goals of an `each` the biggest first. Past the limit, those
 * that add up are folded into Other and the rest left out.
 */
export function drawnSeries(
	block: BlockOptions,
	reader: StatsReader,
	range: PeriodSpan,
	ruleOf: AggregationRuleOf,
	colors: ColorSettings,
	known?: ReadonlyMap<string, SeriesLook>
): Drawn {
	const missing: string[] = []
	const limit = seriesLimit(block)
	let order: string[] | null = null
	const rankOf = (candidate: Candidate) =>
		reader.read(readingOf(candidate), range).value ?? 0

	const groups = block.series.map((options) => {
		const { on } = MEASURE_INFO[options.measure]
		const entries = options.of.length ? options.of : ['']
		let expanded = false
		const candidates = entries.flatMap((entry): Candidate[] => {
			const each = parseEach(entry)
			expanded ||= each !== null
			const subjects = each
				? eachSubject(each, reader, range, ruleOf, options)
				: entry === '' && on === 'work'
					? [{ kind: 'all' as const }]
					: [parseSubject(entry, on)]
			return subjects.flatMap((subject) => {
				if (!subject) return []
				const unit = reader.unit({ measure: options.measure, subject })
				if (!unit) {
					missing.push(formatSubject(subject))
					return []
				}
				return [{ options, subject, unit }]
			})
		})
		const unique = [
			...new Map(
				candidates.map((c) => [subjectId(c.subject, options), c])
			).values(),
		]
		if (!expanded) return { kept: unique, folded: [] }
		const inOrder = ({ subject }: Candidate) =>
			order?.includes(subjectId(subject, options)) ?? false
		const ranked = unique
			.map((candidate) => ({ candidate, rank: rankOf(candidate) }))
			.filter(
				({ rank, candidate }) =>
					rank > 0 || candidate.subject.kind === 'goal' || inOrder(candidate)
			)
			.sort((a, b) => b.rank - a.rank)
			.map(({ candidate }) => candidate)
		// Several measures of the same tasks follow the order of the first one.
		const position = (candidate: Candidate) => {
			const at = order!.indexOf(subjectId(candidate.subject, options))
			return at === -1 ? Infinity : at
		}
		if (order) ranked.sort((a, b) => position(a) - position(b))
		order ??= ranked.map(({ subject }) => subjectId(subject, options))
		return limit === null || ranked.length <= limit
			? { kept: ranked, folded: [] }
			: { kept: ranked.slice(0, limit), folded: ranked.slice(limit) }
	})

	const all = groups.flatMap(({ kept }) => kept)
	const labels = seriesLabels(all)
	const ids = all.map(
		({ options, subject }) =>
			`${conditionId(options)} ${subjectId(subject, options)}`
	)
	// One color chosen for several tasks is shared out in shades of it.
	const sharesColor = ({ options }: Candidate) =>
		all.filter((other) => other.options === options).length > 1
	const looks = seriesLooks(
		all.map(
			(candidate, i): LookRequest => ({
				id: ids[i]!,
				subject: subjectId(candidate.subject, candidate.options),
				chosen: sharesColor(candidate) ? null : candidate.options.color,
				own:
					(sharesColor(candidate) ? candidate.options.color : null) ??
					ownColor(candidate.subject, reader, colors),
				expected: EXPECTED.includes(candidate.options.measure),
			})
		),
		known
	)
	const series: DrawnSeries[] = all.map((candidate, i) => ({
		id: ids[i]!,
		label: labels[i]!,
		options: candidate.options,
		subject: candidate.subject,
		readings: [readingOf(candidate)],
		unit: candidate.unit,
		look: looks.get(ids[i]!)!,
	}))
	let hidden = 0
	for (const { folded } of groups) {
		const [first] = folded
		if (!first) continue
		if (!MEASURE_INFO[first.options.measure].adds) {
			hidden += folded.length
			continue
		}
		const alone = groups.length === 1
		series.push({
			id: `${conditionId(first.options)} other`,
			label: alone ? OTHER : `${OTHER} · ${measureLabel(first.options)}`,
			options: first.options,
			subject: { kind: 'all' },
			readings: folded.map(readingOf),
			unit: first.unit,
			look: { color: OTHER_COLOR, pattern: 'solid' },
		})
	}
	return { series, hidden, missing: [...new Set(missing)] }
}

function conditionId({ measure, when, show }: SeriesOptions): string {
	return [measure, when ? formatWhen(when) : '', show ?? ''].join('/')
}

/** The color its task, tag or goal has in the settings, if any. */
function ownColor(
	subject: Subject,
	reader: StatsReader,
	{ taskColors, tagMappings, metricSettings }: ColorSettings
): string | undefined {
	switch (subject.kind) {
		case 'task':
			return taskColor(
				subject.name,
				reader.latestTags(subject.name),
				taskColors,
				tagMappings
			)
		case 'tag':
			return tagColor(subject.tag, tagMappings)
		case 'goal': {
			const record = reader.goal(subject)
			return record ? cardColor(record, metricSettings, tagMappings) : undefined
		}
		default:
			return undefined
	}
}

/** `Time`, `Time · alone`, `Day start · earliest`. */
export function measureLabel(
	{ measure, when, show }: SeriesOptions,
	withMeasure = true
): string {
	return [
		withMeasure ? MEASURE_INFO[measure].label : null,
		when ? formatWhen(when) : null,
		show ? showLabel(measure, show) : null,
	]
		.filter((part) => part !== null)
		.join(' · ')
}

/**
 * Names saying only what tells the series apart: the tasks when all measure
 * the same, the measures when all follow the same task, both otherwise.
 */
function seriesLabels(all: Pick<Candidate, 'options' | 'subject'>[]): string[] {
	const subjects = all.map(({ subject }) => subjectLabel(subject))
	const measures = all.map(({ options }) => measureLabel(options))
	const same = (texts: string[]) => new Set(texts).size === 1
	const capitalized = (text: string) =>
		text.charAt(0).toUpperCase() + text.slice(1)
	return all.map(({ options }, i) => {
		const subject = subjects[i]!
		const measure = measures[i]!
		if (subject === '') return measure
		if (same(measures)) return subject
		// The day's own measures name themselves: they are not followed things.
		if (!same(subjects.filter((name) => name !== '')))
			return `${subject} · ${measure.toLowerCase()}`
		// One measure in several conditions: the condition alone names each.
		const condition = measureLabel(options, false)
		return same(all.map((other) => other.options.measure)) && condition
			? capitalized(condition)
			: measure
	})
}

/** The block's title when it has none: what its series have in common. */
export function defaultTitle({ series, chart, range }: BlockOptions): string {
	const unique = (texts: string[]) => [...new Set(texts)]
	const measures = unique(
		series.map(({ measure }) => MEASURE_INFO[measure].label)
	)
	const conditions = unique(series.map((entry) => measureLabel(entry, false)))
	const what =
		measures.length <= 3
			? listNames(measures.map((name, i) => (i ? name.toLowerCase() : name)))
			: null
	const followed = unique(
		series.flatMap(({ of, measure }) =>
			MEASURE_INFO[measure].on === 'day' ? [] : of.length ? of : ['']
		)
	)
	const [only] = followed
	const each = only === undefined ? null : parseEach(only)
	const where =
		followed.length !== 1 || only === undefined || only === ''
			? null
			: each
				? `per ${each.each}${each.in === null ? '' : ` in ${each.in}`}`
				: subjectLabel(
						parseSubject(only, MEASURE_INFO[series[0]!.measure].on) ?? {
							kind: 'task',
							name: only,
						}
					)
	// Figures with nothing in common but their period.
	if (chart === 'number' && followed.length > 1 && measures.length > 1)
		return rangeLabel(range)
	if (chart === 'table' && where && what === null) return capitalizedEach(where)
	const condition =
		conditions.length === 1 && conditions[0] ? `, ${conditions[0]}` : ''
	const title = what ?? 'Statistics'
	if (where === null) return title + condition
	return each
		? `${title} ${where}${condition}`
		: `${title} · ${where}${condition}`
}

/** `per goal in #sport` heading a table of many measures: `Goals in #sport`. */
function capitalizedEach(where: string): string {
	return where.replace(
		/^per (\w)(\w+)/,
		(_, first: string, rest: string) => `${first.toUpperCase()}${rest}s`
	)
}

function listNames(names: string[]): string {
	return names.length < 2
		? names.join('')
		: `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
