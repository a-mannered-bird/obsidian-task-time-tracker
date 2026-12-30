import { isRangeSpec } from './ranges'
import {
	isMeasure,
	isShow,
	MEASURE_INFO,
	MEASURES,
	otherShows,
	type MeasureId,
	type Show,
} from './measures'
import type { When } from './dayFacts'
import { parseEach, parseSubject } from './subjects'
import { formatStepSize, parseStepSize, type StepSize } from './steps'

export const STATS_LANGUAGE = 'task-stats'

const CHARTS = ['column', 'line', 'number', 'table'] as const
export type ChartType = (typeof CHARTS)[number]

const COMPARISONS = ['previous', 'usual', 'last-year', 'none'] as const
export type CompareMode = (typeof COMPARISONS)[number]

export const LEVELS = ['target', 'average', 'median', 'highest'] as const
export type Level = (typeof LEVELS)[number]

const STYLES = ['stacked', 'grouped', 'straight', 'smooth'] as const
export type ChartStyle = (typeof STYLES)[number]

/** The styles of each chart, its usual one first. */
export const CHART_STYLES: Record<ChartType, readonly ChartStyle[]> = {
	column: ['stacked', 'grouped'],
	line: ['straight', 'smooth'],
	number: [],
	table: [],
}

/** One set of data of a chart; `of` with several entries draws several. */
export type SeriesOptions = {
	measure: MeasureId
	/** Tasks, tags, goals or `each …`, as written; empty is everything. */
	of: string[]
	when: When | null
	show: Show | null
	/** `0..3h`, read once the unit is known. */
	scale: string | null
	color: string | null
}

/** The column a table is sorted by, as its header names it. */
export type SortOrder = { column: string; descending: boolean }

/** A `task-stats` block, read and with its defaults. */
export type BlockOptions = {
	title: string | null
	chart: ChartType
	range: string
	/** The step of a chart over time; null follows the range's length. */
	by: StepSize | null
	/** Whether a table shows its steps as rows. */
	timeSheet: boolean
	series: SeriesOptions[]
	style: ChartStyle | null
	/** Series of different units each on a graph of their own. */
	panels: boolean
	/** Null is the chart's usual one: `usual` for a number or a table. */
	compare: CompareMode | null
	levels: Level[]
	/** Series drawn before folding the rest; null is the chart's own. */
	top: number | 'all' | null
	skipEmptyDays: boolean
	sort: SortOrder | null
}

const DEFAULT_RANGE = 'this-week'
const DEFAULT_TOP = 7

export function defaultSeries(measure: MeasureId): SeriesOptions {
	return {
		measure,
		of: [],
		when: null,
		show: null,
		scale: null,
		color: null,
	}
}

export function defaultBlock(chart: ChartType): BlockOptions {
	return {
		title: null,
		chart,
		range: DEFAULT_RANGE,
		by: null,
		timeSheet: false,
		series: [{ ...defaultSeries('time'), of: ['each task'] }],
		style: null,
		panels: false,
		compare: null,
		levels: [],
		top: null,
		skipEmptyDays: false,
		sort: null,
	}
}

/** Charts whose steps run along an axis. */
export function isOverTime(options: BlockOptions): boolean {
	return (
		options.chart === 'column' ||
		options.chart === 'line' ||
		(options.chart === 'table' && options.timeSheet)
	)
}

export function compareMode({
	chart,
	compare,
	timeSheet,
}: Pick<BlockOptions, 'chart' | 'compare' | 'timeSheet'>): CompareMode {
	if (chart === 'table' && timeSheet) return 'none'
	return compare ?? (chart === 'number' || chart === 'table' ? 'usual' : 'none')
}

/** Series kept before Other; null keeps them all. */
export function seriesLimit({
	chart,
	top,
}: Pick<BlockOptions, 'chart' | 'top'>): number | null {
	if (top === 'all') return null
	return top ?? (chart === 'table' ? null : DEFAULT_TOP)
}

export type ReadBlock =
	| { status: 'ok'; options: BlockOptions }
	/** `options` holds what could be read, for the editor to start from. */
	| { status: 'errors'; errors: string[]; options: BlockOptions }
	/** A block of the format before 2026-12-30. */
	| { status: 'old' }
	/** Nothing written in it yet. */
	| { status: 'empty' }

const OLD_KEYS = ['groupBy', 'filter', 'metrics', 'compareWith']

const SERIES_KEYS = ['measure', 'of', 'when', 'show', 'scale', 'color']

const HASH_HINT = 'put a tag or a color starting with # in quotes'

type Raw = Record<string, unknown>

/**
 * Read the parsed YAML of a block. Every wrong key or value is told with what
 * is accepted, so the note shows what to fix.
 */
export function readBlock(raw: unknown): ReadBlock {
	if (raw === null || raw === undefined) return { status: 'empty' }
	if (!isRecord(raw))
		return {
			status: 'errors',
			errors: ['Expected `key: value` lines.'],
			options: defaultBlock('column'),
		}
	if (OLD_KEYS.some((key) => key in raw)) return { status: 'old' }
	if (!('chart' in raw) && !('measure' in raw) && !('series' in raw))
		return { status: 'old' }

	const errors: string[] = []
	const reader = new Fields(raw, errors)
	const chart = reader.oneOf('chart', CHARTS) ?? 'column'
	const options: BlockOptions = {
		...defaultBlock(chart),
		title: reader.text('title'),
		range: readRange(reader) ?? DEFAULT_RANGE,
		style: reader.oneOf('style', STYLES),
		panels: reader.flag('panels'),
		compare: reader.oneOf('compare', COMPARISONS),
		levels: readLevels(reader),
		top: readTop(reader),
		skipEmptyDays: reader.flag('skipEmptyDays'),
		sort: readSort(reader),
		series: readAllSeries(raw, reader, errors),
	}
	const by = reader.text('by')
	if (by !== null) {
		options.by = by === 'auto' ? null : parseStepSize(by)
		options.timeSheet = chart === 'table'
		if (by !== 'auto' && options.by === null)
			errors.push(
				`by: "${by}" is not a step. Write day, week, month or year, or a number of them, like 2 days.`
			)
		if (chart === 'number')
			errors.push('by: a number shows the whole range, so it has no steps.')
	}
	if (options.style && !CHART_STYLES[chart].includes(options.style)) {
		const styles = CHART_STYLES[chart]
		errors.push(
			styles.length
				? `style: expected ${listed(styles)} on a ${chart} chart.`
				: `style: a ${chart} has none.`
		)
	}
	errors.push(...measureProblems(options))
	const known = [
		'title',
		'chart',
		'range',
		'by',
		'series',
		'style',
		'panels',
		'compare',
		'lines',
		'top',
		'skipEmptyDays',
		'sort',
		...SERIES_KEYS,
	]
	for (const key of Object.keys(raw)) {
		if (!known.includes(key)) errors.push(`Unknown option "${key}".`)
	}
	if (errors.length === 0) return { status: 'ok', options }
	const readable =
		options.series.length > 0
			? options
			: { ...options, series: defaultBlock(chart).series }
	return { status: 'errors', errors: [...new Set(errors)], options: readable }
}

/** What the measures of the block cannot go with. */
function measureProblems({
	chart,
	timeSheet,
	series,
	style,
}: BlockOptions): string[] {
	return series.flatMap(({ measure }) => {
		const { tableOnly, adds } = MEASURE_INFO[measure]
		if (tableOnly && (chart !== 'table' || timeSheet))
			return [`measure: ${measure} is only a column of a table without steps.`]
		return style === 'stacked' && !adds
			? [`style: ${measure} cannot be stacked, as it does not add up.`]
			: []
	})
}

function isRecord(value: unknown): value is Raw {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function listed(values: readonly string[]): string {
	return values.length < 2
		? values.join('')
		: `${values.slice(0, -1).join(', ')} or ${values[values.length - 1]}`
}

/** The fields of a block or a series, their problems collected. */
class Fields {
	constructor(
		private readonly raw: Raw,
		private readonly errors: string[],
		private readonly where = ''
	) {}

	has(key: string): boolean {
		return key in this.raw
	}

	value(key: string): unknown {
		return this.raw[key]
	}

	problem(key: string, text: string): null {
		this.errors.push(`${this.where}${key}: ${text}`)
		return null
	}

	/** A single value as text; YAML reads `2026` or `5` as numbers. */
	text(key: string): string | null {
		if (!this.has(key)) return null
		const value = this.value(key)
		if (value === null) return this.problem(key, `empty; ${HASH_HINT}.`)
		return typeof value === 'string' || typeof value === 'number'
			? String(value).trim()
			: this.problem(key, 'expected a single value.')
	}

	oneOf<T extends string>(key: string, values: readonly T[]): T | null {
		const text = this.text(key)
		if (text === null) return null
		const found = values.find((value) => value === text)
		return (
			found ?? this.problem(key, `expected ${listed(values)}, got "${text}".`)
		)
	}

	flag(key: string): boolean {
		if (!this.has(key)) return false
		const value = this.value(key)
		if (typeof value === 'boolean') return value
		this.problem(key, 'expected true or false.')
		return false
	}

	/** A list, or a single value as a list of one. */
	list(key: string): string[] | null {
		if (!this.has(key)) return null
		const value = this.value(key)
		const items: unknown[] = Array.isArray(value) ? value : [value]
		if (items.some((item) => item === null))
			return this.problem(key, `empty; ${HASH_HINT}.`)
		if (
			items.every(
				(item) => typeof item === 'string' || typeof item === 'number'
			)
		)
			return items.map((item) => String(item).trim())
		return this.problem(key, 'expected a name or a list of names.')
	}
}

function readRange(reader: Fields): string | null {
	const range = reader.text('range')
	if (range === null || isRangeSpec(range)) return range
	return reader.problem(
		'range',
		`"${range}" is not today, yesterday, this-week, last-week, this-month, last-month, this-year, last-year, all, a window like last-30-days, nor two dates like 2026-08-01..2026-08-16.`
	)
}

function readLevels(reader: Fields): Level[] {
	return (reader.list('lines') ?? []).flatMap((name) => {
		const level = LEVELS.find((value) => value === name)
		if (!level)
			reader.problem('lines', `expected ${listed(LEVELS)}, got "${name}".`)
		return level ?? []
	})
}

function readTop(reader: Fields): number | 'all' | null {
	const text = reader.text('top')
	if (text === null || text === 'all') return text
	const count = Number(text)
	return Number.isInteger(count) && count > 0
		? count
		: reader.problem('top', 'expected a whole number, or all.')
}

const SORT = /^(.+?)(?:,\s*(highest|lowest) first)?$/

function readSort(reader: Fields): SortOrder | null {
	const text = reader.text('sort')
	const match = text === null ? null : SORT.exec(text)
	return match
		? { column: match[1]!.trim(), descending: match[2] !== 'lowest' }
		: null
}

/**
 * The series: those of `series`, each taking what it does not say from the
 * block, or the block's own fields as the only one.
 */
function readAllSeries(
	raw: Raw,
	reader: Fields,
	errors: string[]
): SeriesOptions[] {
	if (!reader.has('series')) {
		const series = readSeries(reader)
		return series ? [series] : []
	}
	const list = reader.value('series')
	if (!Array.isArray(list) || list.length === 0 || !list.every(isRecord)) {
		reader.problem('series', 'expected a list of `- measure: …` entries.')
		return []
	}
	return list.flatMap((entry: Raw, index) => {
		const where = `series ${index + 1}, `
		for (const key of Object.keys(entry)) {
			if (!SERIES_KEYS.includes(key))
				errors.push(`${where}unknown option "${key}".`)
		}
		const fields = { ...sharedFields(raw, entry), ...entry }
		return readSeries(new Fields(fields, errors, where)) ?? []
	})
}

/** What an entry takes from the block: nothing its measure has no use for. */
function sharedFields(raw: Raw, entry: Raw): Raw {
	const measure = entry.measure ?? raw.measure
	const info = isMeasure(measure) ? MEASURE_INFO[measure] : null
	return Object.fromEntries(
		Object.entries(raw).filter(
			([key]) =>
				SERIES_KEYS.includes(key) &&
				!(key === 'of' && info?.on === 'day') &&
				!(key === 'when' && info?.when === false)
		)
	)
}

function readSeries(reader: Fields): SeriesOptions | null {
	const name = reader.text('measure') ?? 'time'
	if (!isMeasure(name))
		return reader.problem(
			'measure',
			`expected ${listed(MEASURES)}, got "${name}".`
		)
	const info = MEASURE_INFO[name]
	const show = reader.text('show')
	if (show !== null && show !== info.natural) {
		const shows = otherShows(name)
		if (!isShow(show) || !shows.includes(show))
			reader.problem(
				'show',
				shows.length
					? `expected ${listed(info.natural ? [info.natural, ...shows] : shows)} for ${name}, got "${show}".`
					: `${name} has a single figure.`
			)
	}
	const of = reader.list('of') ?? []
	if (info.on === 'day' && reader.has('of') && of.length)
		reader.problem('of', `${name} is about the whole day, not a task or a tag.`)
	if (info.on === 'goal') {
		if (of.length === 0)
			reader.problem('of', `name a goal for ${name}, like Run / distance.`)
		for (const entry of of) checkGoal(reader, name, entry)
	}
	if (info.on === 'work') {
		for (const entry of of) {
			if (parseEach(entry)?.each === 'goal')
				reader.problem('of', `${name} is of tasks or tags, not goals.`)
		}
	}
	const when = readWhen(reader)
	if (when && !info.when) reader.problem('when', `${name} cannot be limited.`)
	return {
		measure: name,
		of,
		when,
		show: isShow(show) && show !== info.natural ? show : null,
		scale: reader.text('scale'),
		color: reader.text('color'),
	}
}

function checkGoal(reader: Fields, measure: MeasureId, entry: string): void {
	const each = parseEach(entry)
	if (each) {
		if (each.each !== 'goal')
			reader.problem('of', `${measure} is of goals: write each goal.`)
		return
	}
	const subject = parseSubject(entry, 'goal')
	if (subject === null) {
		reader.problem(
			'of',
			`"${entry}" is not a goal. Write the task, a slash and the goal, like Run / distance.`
		)
	} else if (
		subject.kind === 'perfect-days' &&
		!MEASURE_INFO[measure].perfectDays
	) {
		reader.problem('of', `perfect days are only met or a streak.`)
	}
}

const WITH = /^with (.+)$/

function readWhen(reader: Fields): When | null {
	const text = reader.text('when')
	if (text === null || text === 'any') return null
	if (text === 'alone' || text === 'shared') return { kind: text }
	const name = WITH.exec(text)?.[1]
	return name
		? { kind: 'with', name: name.trim() }
		: reader.problem(
				'when',
				`expected alone, shared, or with and a task or tag, got "${text}".`
			)
}

export function formatWhen(when: When): string {
	return when.kind === 'with' ? `with ${when.name}` : when.kind
}

// Read as something else than text by YAML when written bare.
const NOT_TEXT = /^(?:true|false|yes|no|on|off|null|~|[-+.]?\d[\d_.,:eE+-]*|)$/i
const SPECIAL_START = /^[-?:,[\]{}#&*!|>'"%@`\s]/

/** A YAML scalar, quoted only when it must be. */
function scalar(text: string, inList = false): string {
	const bare =
		!NOT_TEXT.test(text) &&
		!SPECIAL_START.test(text) &&
		!/:(\s|$)|\s#|\s$|\n/.test(text) &&
		!(inList && /[,[\]{}]/.test(text))
	return bare ? text : `'${text.replace(/'/g, "''")}'`
}

function listValue(items: string[]): string {
	return items.length === 1
		? scalar(items[0]!)
		: `[${items.map((item) => scalar(item, true)).join(', ')}]`
}

type Line = [key: string, value: string]

function seriesLines(series: SeriesOptions, omit: string[] = []): Line[] {
	const { measure, of, when, show, scale, color } = series
	const lines: Line[] = [['measure', measure]]
	if (of.length) lines.push(['of', listValue(of)])
	if (when) lines.push(['when', scalar(formatWhen(when))])
	if (show) lines.push(['show', show])
	if (scale) lines.push(['scale', scalar(scale)])
	if (color) lines.push(['color', scalar(color)])
	return lines.filter(([key]) => !omit.includes(key))
}

/**
 * The block's YAML in its shortest form: nothing that is a default, no
 * `series` for a single one, and what all series share written once above
 * them. Reading it back gives the same options.
 */
export function formatBlock(options: BlockOptions): string {
	const { series } = options
	const head: Line[] = [
		...(options.title ? [['title', scalar(options.title)] as Line] : []),
		['chart', options.chart],
		['range', options.range],
	]
	if (options.by) head.push(['by', formatStepSize(options.by)])
	else if (options.timeSheet) head.push(['by', 'auto'])

	const tail: Line[] = []
	if (options.style) tail.push(['style', options.style])
	if (options.panels) tail.push(['panels', 'true'])
	if (options.compare) tail.push(['compare', options.compare])
	if (options.levels.length) tail.push(['lines', listValue(options.levels)])
	if (options.top !== null) tail.push(['top', String(options.top)])
	if (options.skipEmptyDays) tail.push(['skipEmptyDays', 'true'])
	if (options.sort) {
		const { column, descending } = options.sort
		tail.push([
			'sort',
			scalar(`${column}, ${descending ? 'highest' : 'lowest'} first`),
		])
	}
	const write = (lines: Line[]) =>
		lines.map(([key, value]) => `${key}: ${value}`)

	if (series.length <= 1) {
		return write([
			...head,
			...series.flatMap((s) => seriesLines(s)),
			...tail,
		]).join('\n')
	}
	const all = series.map((entry) => seriesLines(entry))
	// A field only some series have must stay on them: shared, the others
	// would take it too.
	const shared = all[0]!.filter(([key, value]) =>
		all.every((lines) => lines.some(([k, v]) => k === key && v === value))
	)
	const sharedKeys = shared.map(([key]) => key)
	const entries = series.flatMap((entry) => {
		const own = seriesLines(entry, sharedKeys)
		// An entry must hold something; its measure says what it is.
		const lines = own.length ? own : seriesLines(entry).slice(0, 1)
		return write(lines).map((line, i) => `${i === 0 ? '  - ' : '    '}${line}`)
	})
	return [
		...write(head),
		...write(shared),
		'series:',
		...entries,
		...write(tail),
	].join('\n')
}

/** Whether the block holds YAML comments, which rewriting it would lose. */
export function hasComments(source: string): boolean {
	return source.split('\n').some((line) => {
		const unquoted = line.replace(/'(?:[^']|'')*'|"(?:[^"\\]|\\.)*"/g, '')
		return /(?:^|\s)#/.test(unquoted)
	})
}

/** The first line a block of the format before 2026-12-30 shows. */
export const OLD_BLOCK_MESSAGE =
	'This block uses the old statistics format. Pick a new chart to replace it.'
