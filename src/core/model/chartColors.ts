import type { TagMapping } from 'core/model/types/tags'

/**
 * Fixed assignment order, validated for color-vision separation on the
 * default themes (see PLAN); the user's theme provides the actual colors.
 */
export const CHART_COLORS = [
	'var(--color-blue)',
	'var(--color-orange)',
	'var(--color-purple)',
	'var(--color-green)',
	'var(--color-red)',
	'var(--color-cyan)',
	'var(--color-yellow)',
	'var(--color-pink)',
]

/** The same palette with names, for color pickers offering the presets. */
export const CHART_COLOR_PRESETS = [
	{ name: 'Blue', value: 'var(--color-blue)' },
	{ name: 'Orange', value: 'var(--color-orange)' },
	{ name: 'Purple', value: 'var(--color-purple)' },
	{ name: 'Green', value: 'var(--color-green)' },
	{ name: 'Red', value: 'var(--color-red)' },
	{ name: 'Cyan', value: 'var(--color-cyan)' },
	{ name: 'Yellow', value: 'var(--color-yellow)' },
	{ name: 'Pink', value: 'var(--color-pink)' },
]

/**
 * Without red, which on a goal's ring or bar reads as over the limit. Goals
 * and tags (a tag goal takes its tag's color) offer these; red stays possible
 * as a custom color.
 */
export const GOAL_COLOR_PRESETS = CHART_COLOR_PRESETS.filter(
	(preset) => preset.value !== 'var(--color-red)'
)

/**
 * Beyond the theme colors, cycle the same hue order through deterministic
 * variants: paler (mixed with the surface), then deeper (mixed with the
 * ink), mixing harder on each round. Adapts to light and dark themes.
 */
export function seriesColor(index: number): string {
	const base = CHART_COLORS[index % CHART_COLORS.length]!
	const round = Math.floor(index / CHART_COLORS.length)
	if (round === 0) return base
	const towards =
		round % 2 === 1 ? 'var(--background-primary)' : 'var(--text-normal)'
	const amount = Math.min(35 + Math.floor((round - 1) / 2) * 15, 70)
	return `color-mix(in srgb, ${base} ${100 - amount}%, ${towards})`
}

/**
 * Color of a chart series: its own color (see taskColor, tagColor) when it
 * has one, otherwise the rank-based cycle. Own colors may collide with
 * cycled ones; accepted for now.
 */
export function resolveSeriesColor(
	color: string | undefined,
	index: number
): string {
	return color ?? seriesColor(index)
}

/** The tag's color set in its tag mapping, if any. */
export function tagColor(
	tag: string,
	mappings: TagMapping[]
): string | undefined {
	return mappings.find((mapping) => mapping.tag === tag)?.color || undefined
}

/**
 * The tag standing for a task's color: the first with one, in line order,
 * else the first tag.
 */
export function mainTag(
	tags: string[],
	mappings: TagMapping[]
): string | undefined {
	return tags.find((tag) => tagColor(tag, mappings)) ?? tags[0]
}

/** Where the color of a task, tag or metric comes from. */
export type ColorOrigin = {
	/** The color set on it. */
	own?: string
	/** What shows without one: a tag's color, or a default when `tag` is unset. */
	fallback?: { color: string; tag?: string }
}

/**
 * A task's color: its own (set in the task manager), else that of its first
 * tag, in line order, that has one.
 */
export function taskColorOrigin(
	name: string,
	tags: string[],
	taskColors: Record<string, string>,
	mappings: TagMapping[]
): ColorOrigin {
	const tag = mainTag(tags, mappings)
	const color = tag === undefined ? undefined : tagColor(tag, mappings)
	return {
		own: taskColors[name],
		fallback: color === undefined ? undefined : { color, tag },
	}
}

export function taskColor(
	name: string,
	tags: string[],
	taskColors: Record<string, string>,
	mappings: TagMapping[]
): string | undefined {
	const { own, fallback } = taskColorOrigin(name, tags, taskColors, mappings)
	return own ?? fallback?.color
}

/** The color's origin in words, for the tooltip of its swatch. */
export function describeColorOrigin({ own, fallback }: ColorOrigin): string {
	if (own !== undefined) {
		return fallback?.tag === undefined
			? 'Own color'
			: `Own color, replaces ${fallback.tag}'s`
	}
	if (!fallback) return 'No color'
	const name =
		CHART_COLOR_PRESETS.find((preset) => preset.value === fallback.color)
			?.name ?? fallback.color
	return fallback.tag === undefined
		? `${name}, by default`
		: `${name}, from ${fallback.tag}`
}

/** What a color menu starts from. */
export type ColorChoices = {
	current?: string
	/** The palette offered, when not the whole of it. */
	presets?: typeof CHART_COLOR_PRESETS
	/** The entry going back to no own color; null when there is none to clear. */
	clear: { title: string; checked: boolean } | null
}

export function colorChoices({ own, fallback }: ColorOrigin): ColorChoices {
	const title = !fallback
		? 'No color'
		: fallback.tag === undefined
			? 'Use default color'
			: `Use ${fallback.tag}'s color`
	return { current: own, clear: { title, checked: own === undefined } }
}

/** For several items at once, whose fallbacks may differ. */
export function bulkColorChoices(own: (string | undefined)[]): ColorChoices {
	return {
		clear: own.some((color) => color !== undefined)
			? { title: 'Remove own colors', checked: false }
			: null,
	}
}

/** The choices for a color showing on goals: a metric's or a tag's. */
export function forGoals(choices: ColorChoices): ColorChoices {
	return { ...choices, presets: GOAL_COLOR_PRESETS }
}

/** The menu entry for a tag's color, saying how far it reaches. */
export function tagColorTitle(tag: string, taskHasOwnColor = false): string {
	return taskHasOwnColor
		? `Color of ${tag} (this task keeps its own)…`
		: `Color of ${tag} (all its tasks)…`
}
