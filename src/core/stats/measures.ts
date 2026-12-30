/** What a measure is measured on. */
export type MeasuredOn =
	/** A task, a tag, or everything. */
	| 'work'
	/** A goal, or perfect days where `perfectDays` says so. */
	| 'goal'
	/** The day itself, whatever ran in it. */
	| 'day'

/** How the days become one figure. */
export const SHOWS = [
	'total',
	'average',
	'median',
	'highest',
	'lowest',
] as const
export type Show = (typeof SHOWS)[number]

export const MEASURES = [
	'time',
	'estimate',
	'accuracy',
	'active days',
	'result',
	'target',
	'progress',
	'speed',
	'met',
	'streak',
	'unlogged',
	'off time',
	'day length',
	'day start',
	'day end',
	'share',
	'overlap',
] as const
export type MeasureId = (typeof MEASURES)[number]

type MeasureInfo = {
	label: string
	on: MeasuredOn
	/** What it is, for the editor. */
	help: string
	/**
	 * The figure shown without `show`: one of SHOWS, or null when the measure
	 * has a way of its own (a goal's "Total shows", a ratio of totals).
	 */
	natural: Show | null
	/** The other figures it can show. */
	shows: readonly Show[]
	/** Whether series of it add up: what stacked columns need. */
	adds: boolean
	/** Whether `when` can limit it to time alone or shared. */
	when: boolean
	/** Whether it can also be taken on perfect days. */
	perfectDays?: boolean
	/** Only a column of a table. */
	tableOnly?: boolean
}

const EVERY_SHOW: readonly Show[] = SHOWS
/** Ratios come from totals: an average of each day's would mislead. */
const RATIO_SHOWS: readonly Show[] = ['median', 'highest', 'lowest']

export const MEASURE_INFO: Record<MeasureId, MeasureInfo> = {
	time: {
		label: 'Time',
		on: 'work',
		help: 'Time tracked. Tasks running at once count once.',
		natural: 'total',
		shows: EVERY_SHOW,
		adds: true,
		when: true,
	},
	estimate: {
		label: 'Estimate',
		on: 'work',
		help: 'Time estimated.',
		natural: 'total',
		shows: EVERY_SHOW,
		adds: true,
		when: false,
	},
	accuracy: {
		label: 'Accuracy',
		on: 'work',
		help: 'Time tracked as a share of the estimate, over completed tasks that had one.',
		natural: null,
		shows: RATIO_SHOWS,
		adds: false,
		when: false,
	},
	'active days': {
		label: 'Active days',
		on: 'work',
		help: 'Days with any time tracked.',
		natural: 'total',
		shows: [],
		adds: false,
		when: true,
	},
	result: {
		label: 'Result',
		on: 'goal',
		help: 'What you recorded, combined as "Total shows" says in Manage goals.',
		natural: null,
		shows: EVERY_SHOW,
		adds: false,
		when: false,
	},
	target: {
		label: 'Target',
		on: 'goal',
		help: 'What you aimed for.',
		natural: null,
		shows: [],
		adds: false,
		when: false,
	},
	progress: {
		label: 'Progress',
		on: 'goal',
		help: 'Result as a share of the target.',
		natural: null,
		shows: RATIO_SHOWS,
		adds: false,
		when: false,
	},
	speed: {
		label: 'Speed',
		on: 'goal',
		help: 'Results per hour tracked, for goals whose results add up.',
		natural: null,
		shows: RATIO_SHOWS,
		adds: false,
		when: true,
	},
	met: {
		label: 'Met',
		on: 'goal',
		help: 'How often the target was reached.',
		natural: 'total',
		shows: [],
		adds: false,
		when: false,
		perfectDays: true,
	},
	streak: {
		label: 'Streak',
		on: 'goal',
		help: 'Times in a row the target was reached, or the longest with "highest".',
		natural: null,
		shows: ['highest'],
		adds: false,
		when: false,
		perfectDays: true,
	},
	unlogged: {
		label: 'Unlogged',
		on: 'day',
		help: 'Time inside your day with no clock running.',
		natural: 'total',
		shows: EVERY_SHOW,
		adds: true,
		when: false,
	},
	'off time': {
		label: 'Off time',
		on: 'day',
		help: 'Time between the end of a day and the start of the next.',
		natural: 'average',
		shows: EVERY_SHOW,
		adds: true,
		when: false,
	},
	'day length': {
		label: 'Day length',
		on: 'day',
		help: 'Time between the start and the end of your day.',
		natural: 'average',
		shows: EVERY_SHOW,
		adds: true,
		when: false,
	},
	'day start': {
		label: 'Day start',
		on: 'day',
		help: 'When your day started.',
		natural: 'average',
		shows: ['average', 'median', 'highest', 'lowest'],
		adds: false,
		when: false,
	},
	'day end': {
		label: 'Day end',
		on: 'day',
		help: 'When your day ended.',
		natural: 'average',
		shows: ['average', 'median', 'highest', 'lowest'],
		adds: false,
		when: false,
	},
	share: {
		label: 'Share',
		on: 'work',
		help: 'Part of all the time you logged.',
		natural: null,
		shows: [],
		adds: false,
		when: false,
		tableOnly: true,
	},
	overlap: {
		label: 'Overlap',
		on: 'work',
		help: 'Part of its time shared with other tasks.',
		natural: null,
		shows: [],
		adds: false,
		when: false,
		tableOnly: true,
	},
}

export function isMeasure(value: unknown): value is MeasureId {
	return MEASURES.some((measure) => measure === value)
}

export function isShow(value: unknown): value is Show {
	return SHOWS.some((show) => show === value)
}

/** The same, starting a menu's row. */
export function showName(measure: MeasureId, show: Show): string {
	const label = showLabel(measure, show)
	return label.charAt(0).toUpperCase() + label.slice(1)
}

/** The figures `show` can name for the measure, its natural one left out. */
export function otherShows(measure: MeasureId): Show[] {
	const { shows, natural } = MEASURE_INFO[measure]
	return shows.filter((show) => show !== natural)
}

/** A figure's name beside its measure: an early start is no "lowest" one. */
export function showLabel(measure: MeasureId, show: Show): string {
	if (measure === 'day start' || measure === 'day end') {
		if (show === 'highest') return 'latest'
		if (show === 'lowest') return 'earliest'
	}
	if (measure === 'streak' && show === 'highest') return 'longest'
	return show === 'highest' || show === 'lowest' ? `${show} day` : show
}
