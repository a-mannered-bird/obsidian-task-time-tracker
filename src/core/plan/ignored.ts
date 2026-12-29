import type { PlanWarning } from './warnings'

/**
 * A Plan tab suggestion set aside for a day (`YYYY-MM-DD`). Saved in the
 * settings, synced, so one ignored on a device is ignored on the others;
 * only the current day's are kept.
 */
export type IgnoredSuggestion = { day: string; name: string }

/** The names ignored on the day. */
export function ignoredOn(
	ignored: readonly IgnoredSuggestion[],
	day: string
): Set<string> {
	return new Set(
		ignored.filter((entry) => entry.day === day).map(({ name }) => name)
	)
}

/** Ignore the suggestions of these names on `today`, older days dropped. */
export function ignoreSuggestions(
	ignored: readonly IgnoredSuggestion[],
	today: string,
	names: readonly string[]
): IgnoredSuggestion[] {
	const kept = ignored.filter((entry) => entry.day >= today)
	const known = ignoredOn(kept, today)
	return [
		...kept,
		...[...new Set(names)]
			.filter((name) => !known.has(name))
			.map((name) => ({ day: today, name })),
	]
}

/**
 * Bring back every suggestion, or warning, ignored on `today`, older days
 * dropped.
 */
export function resetIgnored<T extends { day: string }>(
	ignored: readonly T[],
	today: string
): T[] {
	return ignored.filter((entry) => entry.day > today)
}

/**
 * The entries after a rename or merge: those of the sources follow the
 * target, once per day.
 */
export function renameIgnored(
	ignored: readonly IgnoredSuggestion[],
	isSource: (name: string) => boolean,
	targetName: string
): IgnoredSuggestion[] {
	const seen = new Set<string>()
	return ignored.flatMap((entry) => {
		const name = isSource(entry.name) ? targetName : entry.name
		const id = `${entry.day}\n${name}`
		if (seen.has(id)) return []
		seen.add(id)
		return [{ day: entry.day, name }]
	})
}

export function isIgnoredSuggestion(
	value: unknown
): value is IgnoredSuggestion {
	return (
		typeof value === 'object' &&
		value !== null &&
		'day' in value &&
		'name' in value &&
		typeof value.day === 'string' &&
		typeof value.name === 'string'
	)
}

/**
 * A Plan tab warning set aside for a day, kept as IgnoredSuggestion is. It
 * stays so when its figures change: they follow the clock and the estimates.
 */
export type IgnoredWarning = {
	day: string
	kind: PlanWarning['kind']
	/** What it is about, see warningSubject; null for the whole day. */
	name: string | null
}

const WARNING_KINDS: Record<PlanWarning['kind'], true> = {
	over: true,
	'tag-short': true,
	'daily-short': true,
	'no-estimate': true,
	'metric-short': true,
	'over-limit': true,
	'period-behind': true,
	'check-behind': true,
}

/**
 * What a warning is about, one of a kind each: its task's name, or a tag
 * and its goal's period; null for the whole day.
 */
export function warningSubject(warning: PlanWarning): string | null {
	if (warning.kind === 'tag-short') {
		const { tag, period } = warning.need.goal
		return `${tag} ${period}`
	}
	return 'name' in warning ? warning.name : null
}

export function isWarningIgnored(
	ignored: readonly IgnoredWarning[],
	day: string,
	warning: PlanWarning
): boolean {
	return ignored.some(
		(entry) =>
			entry.day === day &&
			entry.kind === warning.kind &&
			entry.name === warningSubject(warning)
	)
}

/** Ignore the warning on `today`, older days dropped. */
export function ignoreWarning(
	ignored: readonly IgnoredWarning[],
	today: string,
	warning: PlanWarning
): IgnoredWarning[] {
	const kept = ignored.filter((entry) => entry.day >= today)
	return isWarningIgnored(kept, today, warning)
		? kept
		: [
				...kept,
				{ day: today, kind: warning.kind, name: warningSubject(warning) },
			]
}

/** As renameIgnored: once per day and kind. */
export function renameIgnoredWarnings(
	ignored: readonly IgnoredWarning[],
	isSource: (name: string) => boolean,
	targetName: string
): IgnoredWarning[] {
	const seen = new Set<string>()
	return ignored.flatMap((entry) => {
		const name =
			entry.name !== null && isSource(entry.name) ? targetName : entry.name
		const id = JSON.stringify([entry.day, entry.kind, name])
		if (seen.has(id)) return []
		seen.add(id)
		return [{ ...entry, name }]
	})
}

export function isIgnoredWarning(value: unknown): value is IgnoredWarning {
	return (
		typeof value === 'object' &&
		value !== null &&
		'day' in value &&
		'kind' in value &&
		'name' in value &&
		typeof value.day === 'string' &&
		typeof value.kind === 'string' &&
		Object.keys(WARNING_KINDS).includes(value.kind) &&
		(value.name === null || typeof value.name === 'string')
	)
}
