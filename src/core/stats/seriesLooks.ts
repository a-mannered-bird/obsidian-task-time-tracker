import { seriesColor } from 'core/model/chartColors'

/**
 * How a series is drawn beside others of its color: solid, as an outline or
 * dashes for what was expected, hatched or dotted for another variant.
 */
export type Pattern = 'solid' | 'expected' | 'variant'

export type SeriesLook = { color: string; pattern: Pattern }

/** What the look of a series depends on, the biggest series first. */
export type LookRequest = {
	id: string
	/** The same for the series of one task, tag or goal. */
	subject: string
	/** The color chosen on the series itself. */
	chosen: string | null
	/** The color of its task, tag or goal. */
	own: string | undefined
	/** An estimate or a target. */
	expected: boolean
}

export const OTHER_COLOR = 'var(--text-faint)'

/** Shares of the color left in each shade, and what the rest is. */
const SHADES: { share: number; towards: string }[] = [
	{ share: 55, towards: 'var(--background-primary)' },
	{ share: 65, towards: 'var(--text-normal)' },
	{ share: 32, towards: 'var(--background-primary)' },
	{ share: 40, towards: 'var(--text-normal)' },
	{ share: 18, towards: 'var(--background-primary)' },
]

/** The color itself, then paler and deeper versions of it. */
export function shadeOf(color: string, index: number): string {
	if (index === 0) return color
	const { share, towards } = SHADES[(index - 1) % SHADES.length]!
	return `color-mix(in srgb, ${color} ${share}%, ${towards})`
}

/**
 * The look of each series. One subject keeps one color, its series told apart
 * by their patterns. Subjects sharing a color get shades of it, the first
 * keeping the exact one. Those without a color take the theme's palette, its
 * colors already used left out. `known` holds the looks given before, kept so
 * that stepping to another period changes no color.
 */
export function seriesLooks(
	requests: LookRequest[],
	known: ReadonlyMap<string, SeriesLook> = new Map()
): Map<string, SeriesLook> {
	const taken = new Set([
		...requests.flatMap(({ own }) => own ?? []),
		...[...known.values()].map(({ color }) => color),
	])
	let next = 0
	const paletteColor = () => {
		while (next < 100) {
			const color = seriesColor(next++)
			if (!taken.has(color)) return color
		}
		return seriesColor(next)
	}

	const colorOf = new Map<string, string>()
	const shadesUsed = new Map<string, number>()
	for (const { id, subject } of requests) {
		const before = known.get(id)
		if (before && !colorOf.has(subject)) colorOf.set(subject, before.color)
	}
	for (const { subject, own } of requests) {
		if (colorOf.has(subject)) continue
		if (own === undefined) {
			colorOf.set(subject, paletteColor())
			continue
		}
		let shade = shadesUsed.get(own) ?? 0
		const used = new Set(colorOf.values())
		while (shade < SHADES.length && used.has(shadeOf(own, shade))) shade++
		colorOf.set(subject, shadeOf(own, shade))
		shadesUsed.set(own, shade + 1)
	}

	const looks = new Map<string, SeriesLook>()
	const variants = new Map<string, number>()
	for (const { id, subject, chosen, expected } of requests) {
		const color = colorOf.get(subject)!
		const before = known.get(id)
		if (before && !chosen) {
			looks.set(id, before)
			if (!expected) variants.set(subject, (variants.get(subject) ?? 0) + 1)
			continue
		}
		if (expected) {
			const alone = !requests.some((r) => r.subject === subject && !r.expected)
			looks.set(id, {
				color: chosen ?? color,
				pattern: alone ? 'solid' : 'expected',
			})
			continue
		}
		const variant = variants.get(subject) ?? 0
		variants.set(subject, variant + 1)
		looks.set(id, {
			// Beyond two, a pattern alone no longer tells them apart.
			color: chosen ?? shadeOf(color, Math.max(0, variant - 1)),
			pattern: variant === 0 || chosen ? 'solid' : 'variant',
		})
	}
	return looks
}
