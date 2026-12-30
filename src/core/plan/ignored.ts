import { GOAL_PERIODS } from 'core/model/goals'
import { formatLocalDate } from 'core/model/time'
import { addDays } from 'core/notes/dailyNotes'
import type { GoalPeriod } from 'core/model/types/goals'
import { PERIOD_ADJECTIVE, type PlanWarning } from './warnings'

/** For the day only, or on every day until brought back. */
export type IgnoredFor = 'day' | 'always'

/**
 * A Plan tab suggestion set aside for a day (`YYYY-MM-DD`), or on every day
 * (null). Saved in the settings, synced, so one ignored on a device is
 * ignored on the others. Days gone by are dropped, those planned ahead kept.
 */
export type IgnoredSuggestion = { day: string | null; name: string }

type Entry = { day: string | null }

/**
 * Always ignored, or on a day not over at `now`: yesterday's may go on past
 * midnight, whichever day is being planned.
 */
function withoutPast<T extends Entry>(entries: readonly T[], now: Date): T[] {
	const yesterday = formatLocalDate(addDays(now, -1))
	return entries.filter(({ day }) => day === null || day >= yesterday)
}

function appliesOn({ day }: Entry, date: string): boolean {
	return day === null || day === date
}

function ignoredFor(entries: readonly Entry[], day: string): IgnoredFor | null {
	const active = entries.filter((entry) => appliesOn(entry, day))
	if (active.length === 0) return null
	return active.some((entry) => entry.day === null) ? 'always' : 'day'
}

/** The names ignored on the day, and for how long. */
export function ignoredOn(
	ignored: readonly IgnoredSuggestion[],
	day: string
): Map<string, IgnoredFor> {
	return new Map(
		ignored.flatMap(({ name }) => {
			const until = ignoredFor(
				ignored.filter((entry) => entry.name === name),
				day
			)
			return until ? [[name, until] as const] : []
		})
	)
}

/** Ignore the suggestion on `day`, or always; days gone by dropped. */
export function ignoreSuggestion(
	ignored: readonly IgnoredSuggestion[],
	day: string,
	name: string,
	until: IgnoredFor,
	now: Date
): IgnoredSuggestion[] {
	return [
		...restoreSuggestion(ignored, day, name, now),
		{ day: until === 'always' ? null : day, name },
	]
}

/** Bring one suggestion back, ignored on `day` or always. */
export function restoreSuggestion(
	ignored: readonly IgnoredSuggestion[],
	day: string,
	name: string,
	now: Date
): IgnoredSuggestion[] {
	return withoutPast(ignored, now).filter(
		(entry) => entry.name !== name || !appliesOn(entry, day)
	)
}

/**
 * Bring back every suggestion, or warning, ignored on `day`, days gone
 * by dropped. Those always ignored stay so.
 */
export function resetIgnored<T extends Entry>(
	ignored: readonly T[],
	day: string,
	now: Date
): T[] {
	return withoutPast(ignored, now).filter((entry) => entry.day !== day)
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
		isEntryDay(value.day) &&
		typeof value.name === 'string'
	)
}

function isEntryDay(day: unknown): day is Entry['day'] {
	return day === null || typeof day === 'string'
}

/** What tells a warning from the others, whatever its figures. */
export type WarningKey = {
	kind: PlanWarning['kind']
	/** What it is about, see warningSubject; null for the whole day. */
	name: string | null
}

/**
 * A Plan tab warning set aside, kept as IgnoredSuggestion is. It stays so
 * when its figures change: they follow the clock and the estimates.
 */
export type IgnoredWarning = WarningKey & { day: string | null }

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

export function warningKey(warning: PlanWarning): WarningKey {
	return { kind: warning.kind, name: warningSubject(warning) }
}

/**
 * The day over capacity can only be ignored for the day: with no task to
 * tell it apart, always would switch the warning off altogether.
 */
export function canAlwaysIgnore({ kind }: WarningKey): boolean {
	return kind !== 'over'
}

function isSameWarning(a: WarningKey, b: WarningKey): boolean {
	return a.kind === b.kind && a.name === b.name
}

export function warningIgnoredFor(
	ignored: readonly IgnoredWarning[],
	day: string,
	key: WarningKey
): IgnoredFor | null {
	return ignoredFor(
		ignored.filter((entry) => isSameWarning(entry, key)),
		day
	)
}

/** Ignore the warning on `day`, or always; days gone by dropped. */
export function ignoreWarning(
	ignored: readonly IgnoredWarning[],
	day: string,
	{ kind, name }: WarningKey,
	until: IgnoredFor,
	now: Date
): IgnoredWarning[] {
	return [
		...restoreWarning(ignored, day, { kind, name }, now),
		{ day: until === 'always' ? null : day, kind, name },
	]
}

/** Bring one warning back, ignored on `day` or always. */
export function restoreWarning(
	ignored: readonly IgnoredWarning[],
	day: string,
	key: WarningKey,
	now: Date
): IgnoredWarning[] {
	return withoutPast(ignored, now).filter(
		(entry) => !isSameWarning(entry, key) || !appliesOn(entry, day)
	)
}

/** A tag goal's warning from its subject, see warningSubject. */
function tagSubject(name: string): { tag: string; period: GoalPeriod } | null {
	const period = GOAL_PERIODS.find((period) => name.endsWith(` ${period}`))
	return period ? { tag: name.slice(0, -period.length - 1), period } : null
}

/** An ignored warning without its figures, which no longer matter. */
export function describeIgnoredWarning({ kind, name }: WarningKey): string {
	switch (kind) {
		case 'over':
			return 'Over capacity'
		case 'tag-short': {
			const subject = tagSubject(name ?? '')
			return subject
				? `${subject.tag}: ${PERIOD_ADJECTIVE[subject.period]} goal not reached`
				: `${name}: goal not reached`
		}
		case 'daily-short':
			return `${name}: daily goal not reached`
		case 'no-estimate':
			return `${name}: goal with no estimate`
		case 'metric-short':
			return `${name}: number goal needing more time`
		case 'over-limit':
			return `${name}: estimate over its limit`
		case 'period-behind':
			return `${name}: behind on a time goal`
		case 'check-behind':
			return `${name}: behind on a yes/no goal`
	}
}

/** As renameIgnored: once per day and kind. */
export function renameIgnoredWarnings(
	ignored: readonly IgnoredWarning[],
	isSource: (name: string) => boolean,
	targetName: string
): IgnoredWarning[] {
	return remapWarnings(ignored, (entry) =>
		entry.name !== null && isSource(entry.name) ? targetName : entry.name
	)
}

/** The warnings on tag goals after a rename or merge of tags. */
export function renameIgnoredTags(
	ignored: readonly IgnoredWarning[],
	isSource: (tag: string) => boolean,
	targetTag: string
): IgnoredWarning[] {
	return remapWarnings(ignored, ({ kind, name }) => {
		const subject = kind === 'tag-short' && name ? tagSubject(name) : null
		return subject && isSource(subject.tag)
			? `${targetTag} ${subject.period}`
			: name
	})
}

/** The entries without those on the deleted tag's goals. */
export function forgetIgnoredTag(
	ignored: readonly IgnoredWarning[],
	tag: string
): IgnoredWarning[] {
	return ignored.filter(
		({ kind, name }) =>
			kind !== 'tag-short' || !name || tagSubject(name)?.tag !== tag
	)
}

function remapWarnings(
	ignored: readonly IgnoredWarning[],
	nameOf: (entry: IgnoredWarning) => string | null
): IgnoredWarning[] {
	const seen = new Set<string>()
	return ignored.flatMap((entry) => {
		const name = nameOf(entry)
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
		isEntryDay(value.day) &&
		typeof value.kind === 'string' &&
		Object.keys(WARNING_KINDS).includes(value.kind) &&
		(value.name === null || typeof value.name === 'string')
	)
}
