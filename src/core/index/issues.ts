import type {
	Clock,
	ClockTimes,
	FinishedClockTimes,
	MalformedTimesLine,
	Task,
} from 'core/model/types/tasks'
import type {
	GoalLine,
	MalformedGoalLine,
	NamedGoal,
} from 'core/model/types/goals'
import { median } from 'core/model/aggregate'
import { goalUnit } from 'core/model/goals'
import { isReversed } from 'core/model/intervals'
import { isRunning } from 'core/model/note'
import { isOnlyPlanned } from 'core/notes/dailyLogs'
import { isPastNote } from 'core/notes/dailyNotes'
import {
	formatHoursMinutes,
	formatLocalDateTime,
	getMinutesBetween,
} from 'core/model/time'
import type { VaultTaskIndex, VaultTaskOccurrence } from './vaultTaskIndex'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'

/** A clock line to jump to; `start` identifies the clock across edits. */
type ClockRef = { path: string; lineIndex: number; start: Date }

/** A goal line to jump to. */
type LineRef = { path: string; lineIndex: number }

export type TaskIssue =
	/** Two names a typo apart — the accident the panel exists to catch. */
	| { kind: 'similar-name'; name: string; other: string }
	/** Two tags a typo or a case apart; `name` is the tag (Tags tab only). */
	| { kind: 'similar-tag'; name: string; other: string }
	/** Two metrics a typo or a case apart; `name` is the metric (Metrics tab only). */
	| { kind: 'similar-metric'; name: string; other: string }
	/**
	 * A metric written with several units, `name` being the metric (Metrics
	 * tab only; unit-drift is the same warning on each task using it).
	 */
	| {
			kind: 'metric-units'
			name: string
			/** Goal lines per unit, the most used first. */
			units: { unit: string; count: number }[]
	  }
	/**
	 * A metric with both yes/no and number goal lines, `name` being the
	 * metric (Metrics tab only).
	 */
	| {
			kind: 'metric-kinds'
			name: string
			/** Goal lines of each kind. */
			checkLines: number
			numberLines: number
	  }
	/** A closed session far longer than the task's usual ones, or ≥ 16 h (the relative rule starts at 6 h). */
	| ({ kind: 'long-session'; name: string; minutes: number } & ClockRef)
	/** The task's lines do not all carry the same tags. */
	| { kind: 'tag-drift'; name: string; tagSets: string[][] }
	/** Two clocks of the same task overlap within a note (minutes count twice). */
	| ({ kind: 'clock-overlap'; name: string } & ClockRef)
	/** A clock ending before it starts, which counts no time. */
	| ({ kind: 'reversed-clock'; name: string } & ClockRef)
	/** A clock still running in a past note (see `isPastNote`). */
	| ({ kind: 'stale-clock'; name: string } & ClockRef)
	/** A clock lying entirely before the note's start of day or after its end of day. */
	| ({
			kind: 'outside-day'
			name: string
			side: 'before-start' | 'after-end'
			/** The clock's end; null while running. */
			end: Date | null
			/** The start or end of day the clock falls outside of. */
			boundary: Date
	  } & ClockRef)
	/** A clock line that does not read as a clock, which counts no time. */
	| ({
			kind: 'clock-syntax'
			name: string
			/** What the line holds after `clock:`. */
			text: string
			problem: string
	  } & LineRef)
	/** A plan line that does not read as a planned slot, which plans nothing. */
	| ({
			kind: 'plan-syntax'
			name: string
			/** What the line holds after `plan:`. */
			text: string
			problem: string
	  } & LineRef)
	/** A goal line that does not read as a goal, e.g. a bare number. */
	| ({
			kind: 'goal-syntax'
			name: string
			/** What the line holds after `goal:`. */
			text: string
			problem: string
	  } & LineRef)
	/**
	 * A metric written with several units across the vault; points at the
	 * task's most recent line of it.
	 */
	| ({
			kind: 'unit-drift'
			name: string
			metric: string
			units: string[]
	  } & LineRef)
	/**
	 * A day's result written on several goal lines of one metric (a daily
	 * and a weekly goal): only the shortest period's line should hold it.
	 * Points at the second line holding one.
	 */
	| ({ kind: 'goal-results'; name: string; metric: string } & LineRef)

/**
 * A past note with clocks and no start or end of day. Raised on the day, not
 * on a name: no tab lists it, and it can only be ignored as a whole kind.
 */
export type DayIssue = {
	kind: 'day-marks'
	path: string
	date: Date
	/** What the note lacks, start first. */
	missing: ('start' | 'end')[]
}

export type IssueKind = TaskIssue['kind'] | DayIssue['kind']

/** Every kind, in the order the settings and the panel list them. */
export const ISSUE_KINDS: IssueKind[] = [
	'similar-name',
	'long-session',
	'tag-drift',
	'clock-overlap',
	'reversed-clock',
	'clock-syntax',
	'stale-clock',
	'outside-day',
	'day-marks',
	'plan-syntax',
	'goal-syntax',
	'unit-drift',
	'goal-results',
	'similar-tag',
	'similar-metric',
	'metric-units',
	'metric-kinds',
]

export const ISSUE_TITLES: Record<IssueKind, string> = {
	'similar-name': 'Name close to another task',
	'long-session': 'Unusually long session',
	'tag-drift': 'Tags differ between notes',
	'clock-overlap': 'Overlapping clocks',
	'reversed-clock': 'Clock ending before it starts',
	'clock-syntax': 'Clock line not understood',
	'stale-clock': 'Clock still running in a past note',
	'outside-day': 'Clock outside the start and end of day',
	'day-marks': 'Day without a start or end',
	'plan-syntax': 'Plan line not understood',
	'goal-syntax': 'Goal line not understood',
	'unit-drift': 'Goal written with several units',
	'goal-results': 'Goal result written twice',
	'similar-tag': 'Tag close to another tag',
	'similar-metric': 'Goal close to another goal',
	'metric-units': 'Goal with several units',
	'metric-kinds': 'Goal both yes/no and number',
}

/** What a kind of warning is raised on, hence the manager tab listing it. */
function issueSubjects(kind: IssueKind): 'tasks' | 'tags' | 'goals' | 'days' {
	switch (kind) {
		case 'day-marks':
			return 'days'
		case 'similar-tag':
			return 'tags'
		case 'similar-metric':
		case 'metric-units':
		case 'metric-kinds':
			return 'goals'
		default:
			return 'tasks'
	}
}

/** The menu entry switching off a whole kind of warning. */
export function ignoreKindLabel(kind: IssueKind): string {
	return `Ignore every "${ISSUE_TITLES[kind]}" warning across ${issueSubjects(kind)}`
}

/** What the user chose not to see again (see visibleIssues). */
export type IssueDismissals = {
	ignoredIssueKinds: IssueKind[]
	dismissedIssues: string[]
}

/**
 * Stable identity of a warning, surviving note edits: clock issues are keyed
 * by the clock's start (line indexes shift), similar names by the sorted
 * pair, tag drift by the tag-set signature. A JSON array, so names may hold
 * any character.
 */
export function issueKey(issue: TaskIssue): string {
	switch (issue.kind) {
		case 'similar-name':
		case 'similar-tag':
		case 'similar-metric':
			return JSON.stringify([issue.kind, ...[issue.name, issue.other].sort()])
		case 'metric-units':
			// Without the counts, which change with every goal line written.
			return JSON.stringify([
				issue.kind,
				issue.name,
				issue.units
					.map(({ unit }) => unit)
					.sort()
					.join('|'),
			])
		case 'metric-kinds':
			return JSON.stringify([issue.kind, issue.name])
		case 'tag-drift':
			return JSON.stringify([
				issue.kind,
				issue.name,
				tagSetsSignature(issue.tagSets),
			])
		case 'clock-syntax':
		case 'plan-syntax':
		case 'goal-syntax':
			return JSON.stringify([issue.kind, issue.name, issue.path, issue.text])
		case 'unit-drift':
			return JSON.stringify([
				issue.kind,
				issue.name,
				issue.metric,
				issue.units.join('|'),
			])
		case 'goal-results':
			return JSON.stringify([issue.kind, issue.name, issue.metric, issue.path])
		default:
			return JSON.stringify([
				issue.kind,
				issue.name,
				issue.path,
				formatLocalDateTime(issue.start),
			])
	}
}

function tagSetsSignature(tagSets: string[][]): string {
	return tagSets
		.map((tags) => tags.join(' '))
		.sort()
		.join('|')
}

function parseTagSetsSignature(signature: string): string[][] {
	return signature
		.split('|')
		.map((tags) => tags.split(' ').filter((tag) => tag !== ''))
}

/**
 * The full story behind an outside-day warning, for a notice next to the
 * shown clock: which clock, against which start or end of day — so the user
 * can tell at a glance whether the clock or the time is wrong.
 */
export function explainOutsideDay(
	issue: Extract<TaskIssue, { kind: 'outside-day' }>
): string {
	const clock = issue.end
		? `${formatDateTime(issue.start)}–${formatTime(issue.end)}`
		: `${formatDateTime(issue.start)}, still running`
	const [relation, boundary] =
		issue.side === 'before-start'
			? ['starts before', 'start of day']
			: [issue.end ? 'ends after' : 'starts after', 'end of day']
	return `${NOTICE_ICON.warning} ${noticeTask(issue.name)} clocked ${clock} ${relation} the ${boundary} recorded in ${noteName(issue.path)}, ${formatDateTime(issue.boundary)}. Either the clock belongs to another note, or the ${boundary} is wrong.`
}

function formatDateTime(date: Date): string {
	return formatLocalDateTime(date).slice(0, 16).replace('T', ' ')
}

function formatTime(date: Date): string {
	return formatLocalDateTime(date).slice(11, 16)
}

const METRIC_ISSUE_KINDS: string[] = [
	'similar-metric',
	'metric-units',
	'metric-kinds',
]

/**
 * Task names or tags a dismissal key refers to (one, or both of a similar
 * pair). Metric warnings name metrics, which may read like a task name, so
 * they have their own (metricIssueKeyNames).
 */
export function issueKeyNames(key: string): string[] {
	const parsed = parseIssueKey(key)
	return parsed && !METRIC_ISSUE_KINDS.includes(parsed.kind) ? parsed.names : []
}

/** The metrics a dismissal key of a Metrics tab warning refers to. */
export function metricIssueKeyNames(key: string): string[] {
	const parsed = parseIssueKey(key)
	return parsed && METRIC_ISSUE_KINDS.includes(parsed.kind) ? parsed.names : []
}

/**
 * The dismissal key after its task or tag is renamed or merged into
 * `target`, so the warning stays dismissed. Null for a similar pair whose
 * two names become one: there is nothing left to warn about.
 */
export function moveIssueKey(
	key: string,
	isSource: (name: string) => boolean,
	target: string
): string | null {
	const parsed = parseIssueKey(key)
	if (!parsed || METRIC_ISSUE_KINDS.includes(parsed.kind)) return key
	return moveKeyNames(parsed, isSource, target)
}

/**
 * The dismissal key of a tag drift after `replace` was applied to the tags
 * of every line. Null when the lines no longer differ.
 */
export function moveIssueKeyTags(
	key: string,
	replace: (tags: string[]) => string[]
): string | null {
	const parsed = parseIssueKey(key)
	if (parsed?.kind !== 'tag-drift') return key
	const [name = ''] = parsed.names
	const [signature = ''] = parsed.details
	const drift = tagDrift(name, parseTagSetsSignature(signature).map(replace))
	return drift && issueKey(drift)
}

/**
 * moveIssueKey for a metric: the Metrics tab's warnings name it, a task's
 * unit drift and results written twice mention it.
 */
export function moveIssueKeyMetric(
	key: string,
	isSource: (metric: string) => boolean,
	target: string
): string | null {
	const parsed = parseIssueKey(key)
	if (!parsed) return key
	if (METRIC_ISSUE_KINDS.includes(parsed.kind)) {
		return moveKeyNames(parsed, isSource, target)
	}
	const [metric, ...rest] = parsed.details
	if (
		(parsed.kind !== 'unit-drift' && parsed.kind !== 'goal-results') ||
		metric === undefined ||
		!isSource(metric)
	) {
		return key
	}
	return JSON.stringify([parsed.kind, ...parsed.names, target, ...rest])
}

type ParsedIssueKey = { kind: string; names: string[]; details: string[] }

function moveKeyNames(
	{ kind, names, details }: ParsedIssueKey,
	isSource: (name: string) => boolean,
	target: string
): string | null {
	const moved = names.map((name) => (isSource(name) ? target : name))
	if (new Set(moved).size < moved.length) return null
	return JSON.stringify([kind, ...moved.sort(), ...details])
}

function parseIssueKey(key: string): ParsedIssueKey | null {
	try {
		const parts: unknown = JSON.parse(key)
		if (!Array.isArray(parts) || !parts.every((p) => typeof p === 'string')) {
			return null
		}
		const [kind = '', ...rest] = parts
		const paired =
			kind === 'similar-name' ||
			kind === 'similar-tag' ||
			kind === 'similar-metric'
		const nameCount = paired ? 2 : 1
		return {
			kind,
			names: rest.slice(0, nameCount),
			details: rest.slice(nameCount),
		}
	} catch {
		return null
	}
}

/** The issues left after the switched-off kinds and dismissed warnings. */
export function visibleIssues(
	issues: TaskIssue[],
	dismissals: IssueDismissals
): TaskIssue[] {
	const ignored = new Set(dismissals.ignoredIssueKinds)
	const dismissed = new Set(dismissals.dismissedIssues)
	return issues.filter(
		(issue) => !ignored.has(issue.kind) && !dismissed.has(issueKey(issue))
	)
}

/** A session at least this long is flagged whatever the task's habits. */
export const LONG_SESSION_MINUTES = 16 * 60
/** Below this many sessions the relative outlier rule stays silent. */
export const MIN_SESSIONS_FOR_OUTLIER = 5
/** A session longer than this many times the task's median is flagged... */
export const OUTLIER_MEDIAN_FACTOR = 5
/**
 * ...but only from this long: a day given wholly to a task that usually takes
 * an hour is a plan, not a mistake (2026-12-16).
 */
export const OUTLIER_MIN_MINUTES = 6 * 60

/**
 * Every issue over the vault's tasks, in one pass over the index. The
 * thresholds are fixed on purpose (see PLAN): tuned rather than exposed.
 */
export function detectIssues(index: VaultTaskIndex, now: Date): TaskIssue[] {
	const names = index.snapshot(now).map((info) => info.name)
	const latestNote = latestNoteDate(index, now)
	const issues: TaskIssue[] = [...similarNames(names)]
	const occurrencesByName = new Map(
		names.map((name) => [name, index.occurrences(name)])
	)
	for (const [name, occurrences] of occurrencesByName) {
		const drift = tagDrift(
			name,
			occurrences.map(({ task }) => task.tags)
		)
		issues.push(
			...longSessions(name, occurrences),
			...(drift ? [drift] : []),
			...clockOverlaps(name, occurrences),
			...reversedClocks(name, occurrences),
			...staleClocks(name, occurrences, latestNote, now),
			...outsideDay(name, occurrences),
			...malformedLines('clock-syntax', name, occurrences),
			...malformedLines('plan-syntax', name, occurrences),
			...malformedLines('goal-syntax', name, occurrences),
			...goalResults(name, occurrences)
		)
	}
	issues.push(...unitDrift(occurrencesByName))
	return issues
}

/**
 * The past notes with clocks missing their start or end of day, most recent
 * first. A clock still running leaves the end to the stale clock warning:
 * stopping it asks for the end.
 */
export function detectDayIssues(index: VaultTaskIndex, now: Date): DayIssue[] {
	const latestNote = latestNoteDate(index, now)
	const issues: DayIssue[] = []
	for (const { path, date, tasks, dayStart, dayEnd } of index.notes()) {
		if (!isPastNote(date, latestNote, now)) continue
		if (!tasks.some((task) => task.clocks.length > 0)) continue
		const missing: DayIssue['missing'] = []
		if (!dayStart) missing.push('start')
		if (!dayEnd && !tasks.some(isRunning)) missing.push('end')
		if (missing.length > 0)
			issues.push({ kind: 'day-marks', path, date, missing })
	}
	return issues.sort((a, b) => b.date.valueOf() - a.date.valueOf())
}

/** One line per issue for tooltips and menus; the note is named by its path. */
export function describeIssue(issue: TaskIssue): string {
	switch (issue.kind) {
		case 'similar-name':
			return `Name close to "${issue.other}"`
		case 'similar-tag':
			return `Tag close to ${issue.other}`
		case 'similar-metric':
			return `Goal close to "${issue.other}"`
		case 'metric-units':
			return `"${issue.name}" is written in different units: ${issue.units
				.map(
					({ unit, count }) =>
						`${unitName(unit)} (${count} goal ${count === 1 ? 'line' : 'lines'})`
				)
				.join(', ')}. Its total only counts the latest one.`
		case 'metric-kinds':
			return `"${issue.name}" has yes/no goals (${lineCount(issue.checkLines)}) and number goals (${lineCount(issue.numberLines)}). Fix the lines of one kind in their notes, or rename them.`
		case 'long-session':
			return `${formatHoursMinutes(issue.minutes)} session in ${noteName(issue.path)}`
		case 'tag-drift':
			return `Tags differ across notes: ${issue.tagSets
				.map((tags) => (tags.length ? tags.join(' ') : 'no tag'))
				.join(' | ')}`
		case 'clock-overlap':
			return `Overlapping clocks in ${noteName(issue.path)}`
		case 'reversed-clock':
			return `Ends before it starts in ${noteName(issue.path)}`
		case 'stale-clock':
			return `Still running since ${formatLocalDateTime(issue.start).replace('T', ' ')} in ${noteName(issue.path)}`
		case 'outside-day':
			return `${issue.side === 'before-start' ? 'Before the start of day' : 'After the end of day'} in ${noteName(issue.path)}`
		case 'clock-syntax':
			return `Clock "${issue.text}" in ${noteName(issue.path)}: ${issue.problem}`
		case 'plan-syntax':
			return `Plan "${issue.text}" in ${noteName(issue.path)}: ${issue.problem}`
		case 'goal-syntax':
			return `Goal "${issue.text}" in ${noteName(issue.path)}: ${issue.problem}`
		case 'unit-drift':
			return `"${issue.metric}" is written in different units: ${issue.units.map(unitName).join(', ')}`
		case 'goal-results':
			return `"${issue.metric}" has a result on more than one goal line in ${noteName(issue.path)}. Keep it on the line of the shortest period.`
	}
}

function lineCount(count: number): string {
	return `${count} goal ${count === 1 ? 'line' : 'lines'}`
}

function unitName(unit: string): string {
	return unit || 'no unit'
}

function noteName(path: string): string {
	return path.replace(/^.*\//, '').replace(/\.md$/, '')
}

/** Issues grouped by task name, for the panel's warning column. */
export function issuesByTask(issues: TaskIssue[]): Map<string, TaskIssue[]> {
	const byTask = new Map<string, TaskIssue[]>()
	for (const issue of issues) {
		const list = byTask.get(issue.name) ?? []
		list.push(issue)
		byTask.set(issue.name, list)
	}
	return byTask
}

// ----- similar names -----

/**
 * Pairs whose normalized names are within typo distance: one edit for short
 * names, two otherwise (Damerau-Levenshtein, so a transposition is one).
 * Reported on both names. Names differing by more than two characters in
 * length are skipped before any distance is computed.
 */
export function similarNames(names: string[]): TaskIssue[] {
	return similarPairs(names, normalizeName).flatMap(([name, other]) => [
		{ kind: 'similar-name' as const, name, other },
		{ kind: 'similar-name' as const, name: other, other: name },
	])
}

/**
 * Tags a typo apart, as names are, or differing only by case (tags are
 * case-sensitive here, unlike in Obsidian, so `#Work` is not `#work`).
 */
export function detectTagIssues(tags: string[]): TaskIssue[] {
	return similarPairs(tags, (tag) => normalizeName(tag.slice(1))).flatMap(
		([name, other]) => [
			{ kind: 'similar-tag' as const, name, other },
			{ kind: 'similar-tag' as const, name: other, other: name },
		]
	)
}

/**
 * Metrics a typo or a case apart, as names are, metrics written with
 * several units, and metrics with both yes/no and number lines; the time
 * goals have none of these, so they are left out.
 */
export function detectMetricIssues(
	metrics: {
		metric: string
		units: { unit: string; count: number }[]
		checkLines?: number
	}[]
): TaskIssue[] {
	const similar = similarPairs(
		metrics.map(({ metric }) => metric),
		normalizeName
	).flatMap(([name, other]) => [
		{ kind: 'similar-metric' as const, name, other },
		{ kind: 'similar-metric' as const, name: other, other: name },
	])
	const drifting = metrics
		.filter(({ units }) => units.length > 1)
		.map(({ metric, units }) => ({
			kind: 'metric-units' as const,
			name: metric,
			units,
		}))
	const mixed = metrics.flatMap(({ metric, units, checkLines = 0 }) => {
		const numberLines = units.reduce((sum, { count }) => sum + count, 0)
		return checkLines > 0 && numberLines > 0
			? [
					{
						kind: 'metric-kinds' as const,
						name: metric,
						checkLines,
						numberLines,
					},
				]
			: []
	})
	return [...similar, ...drifting, ...mixed]
}

function similarPairs(
	names: string[],
	normalize: (name: string) => string
): [string, string][] {
	const normalized = names.map(normalize)
	const pairs: [string, string][] = []
	for (let a = 0; a < names.length; a++) {
		for (let b = a + 1; b < names.length; b++) {
			const left = normalized[a]!
			const right = normalized[b]!
			if (Math.abs(left.length - right.length) > 2) continue
			const allowed = Math.min(left.length, right.length) < 6 ? 1 : 2
			if (editDistance(left, right, allowed) <= allowed) {
				pairs.push([names[a]!, names[b]!])
			}
		}
	}
	return pairs
}

function normalizeName(name: string): string {
	return name.toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Optimal string alignment distance (Levenshtein plus adjacent
 * transpositions). Rows past `limit + 1` cannot come back under the limit,
 * so the loop stops early on hopeless pairs.
 */
export function editDistance(a: string, b: string, limit = Infinity): number {
	if (a === b) return 0
	const rows = a.length + 1
	const cols = b.length + 1
	let previous2: number[] = []
	let previous: number[] = Array.from({ length: cols }, (_, j) => j)
	for (let i = 1; i < rows; i++) {
		const current: number[] = [i]
		let rowMin = i
		for (let j = 1; j < cols; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1
			let value = Math.min(
				previous[j]! + 1,
				current[j - 1]! + 1,
				previous[j - 1]! + cost
			)
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
				value = Math.min(value, previous2[j - 2]! + 1)
			}
			current.push(value)
			rowMin = Math.min(rowMin, value)
		}
		if (rowMin > limit) return rowMin
		previous2 = previous
		previous = current
	}
	return previous[cols - 1]!
}

/** The clocks whose length means something: neither running nor reversed. */
function finishedClocks(clocks: Clock[]): (Clock & FinishedClockTimes)[] {
	return clocks.filter(
		(clock): clock is Clock & FinishedClockTimes =>
			clock.end !== null && !isReversed(clock)
	)
}

// ----- long sessions -----

function longSessions(
	name: string,
	occurrences: VaultTaskOccurrence[]
): TaskIssue[] {
	const sessions = occurrences.flatMap(({ path, task }) =>
		finishedClocks(task.clocks).map((clock) => ({
			path,
			lineIndex: clock.lineIndex,
			start: clock.start,
			minutes: getMinutesBetween(clock.start, clock.end),
		}))
	)
	const usual =
		sessions.length >= MIN_SESSIONS_FOR_OUTLIER
			? Math.max(
					median(sessions.map((session) => session.minutes)) *
						OUTLIER_MEDIAN_FACTOR,
					OUTLIER_MIN_MINUTES - 1
				)
			: Infinity
	return sessions
		.filter(
			(session) =>
				session.minutes >= LONG_SESSION_MINUTES || session.minutes > usual
		)
		.map((session) => ({ kind: 'long-session', name, ...session }))
}

// ----- tag drift -----

/** The warning when the lines of a task carry different tags, whatever their order. */
export function tagDrift(
	name: string,
	lineTags: string[][]
): Extract<TaskIssue, { kind: 'tag-drift' }> | null {
	const sets = new Map<string, string[]>()
	for (const tags of lineTags) {
		const sorted = [...tags].sort()
		sets.set(sorted.join(' '), sorted)
	}
	return sets.size > 1
		? { kind: 'tag-drift', name, tagSets: [...sets.values()] }
		: null
}

// ----- clock overlaps -----

/**
 * Within each note, clocks of the task (across all its lines there) that
 * overlap an earlier one. Touching clocks are consecutive sessions, not an
 * overlap; running clocks are measured against nothing.
 */
function clockOverlaps(
	name: string,
	occurrences: VaultTaskOccurrence[]
): TaskIssue[] {
	const byPath = new Map<string, Clock[]>()
	for (const { path, task } of occurrences) {
		byPath.set(path, [...(byPath.get(path) ?? []), ...task.clocks])
	}
	const issues: TaskIssue[] = []
	for (const [path, clocks] of byPath) {
		const closed = finishedClocks(clocks).sort(
			(a, b) => a.start.valueOf() - b.start.valueOf()
		)
		let latestEnd: Date | null = null
		for (const clock of closed) {
			if (latestEnd && clock.start < latestEnd) {
				issues.push({
					kind: 'clock-overlap',
					name,
					path,
					lineIndex: clock.lineIndex,
					start: clock.start,
				})
			}
			if (!latestEnd || clock.end > latestEnd) latestEnd = clock.end
		}
	}
	return issues
}

// ----- reversed clocks -----

function reversedClocks(
	name: string,
	occurrences: VaultTaskOccurrence[]
): TaskIssue[] {
	return occurrences.flatMap(({ path, task }) =>
		task.clocks.filter(isReversed).map(
			({ lineIndex, start }): TaskIssue => ({
				kind: 'reversed-clock',
				name,
				path,
				lineIndex,
				start,
			})
		)
	)
}

// ----- stale running clocks -----

/** The latest note up to today that ends the days before it (see isPastNote). */
function latestNoteDate(index: VaultTaskIndex, now: Date): Date | null {
	let latest: Date | null = null
	for (const note of index.notes()) {
		if (note.date > now || isOnlyPlanned(note, now)) continue
		if (!latest || note.date > latest) latest = note.date
	}
	return latest
}

function staleClocks(
	name: string,
	occurrences: VaultTaskOccurrence[],
	latestNote: Date | null,
	now: Date
): TaskIssue[] {
	const issues: TaskIssue[] = []
	for (const { path, date, task } of occurrences) {
		if (!isPastNote(date, latestNote, now)) continue
		for (const clock of task.clocks) {
			if (clock.end === null) {
				issues.push({
					kind: 'stale-clock',
					name,
					path,
					lineIndex: clock.lineIndex,
					start: clock.start,
				})
			}
		}
	}
	return issues
}

// ----- clocks outside the day's window -----

/**
 * The side of the day's window a clock falls outside of, and the boundary
 * it misses: starting before the start of day, or ending after its end. By
 * the plugin's own definition of a day it belongs to another note (or the
 * times are wrong — only a human can tell, so the user is shown the clock).
 * A boundary that is not recorded is not checked; touching one is inside,
 * to the minute, as times are shown.
 * A running clock, whose end is not known yet, is after the end of day once
 * it started there. A reversed clock has its own warning: its times do not say where it lies.
 */
export function outsideDaySide(
	clock: ClockTimes,
	dayStart: Date | null,
	dayEnd: Date | null
): { side: 'before-start' | 'after-end'; boundary: Date } | null {
	if (isReversed(clock)) return null
	if (dayStart && getMinutesBetween(clock.start, dayStart) > 0) {
		return { side: 'before-start', boundary: dayStart }
	}
	if (dayEnd && getMinutesBetween(dayEnd, clock.end ?? clock.start) > 0) {
		return { side: 'after-end', boundary: dayEnd }
	}
	return null
}

function outsideDay(
	name: string,
	occurrences: VaultTaskOccurrence[]
): TaskIssue[] {
	const issues: TaskIssue[] = []
	for (const { path, task, dayStart, dayEnd } of occurrences) {
		for (const clock of task.clocks) {
			const outside = outsideDaySide(clock, dayStart, dayEnd)
			if (!outside) continue
			issues.push({
				kind: 'outside-day',
				...outside,
				name,
				path,
				lineIndex: clock.lineIndex,
				start: clock.start,
				end: clock.end,
			})
		}
	}
	return issues
}

// ----- lines that cannot be read -----

type SyntaxIssueKind = 'clock-syntax' | 'plan-syntax' | 'goal-syntax'

const MALFORMED: Record<
	SyntaxIssueKind,
	(task: Task) => (MalformedTimesLine | MalformedGoalLine)[]
> = {
	'clock-syntax': (task) => task.malformedClocks,
	'plan-syntax': (task) => task.malformedPlans,
	'goal-syntax': (task) => task.malformedGoals,
}

function malformedLines(
	kind: SyntaxIssueKind,
	name: string,
	occurrences: VaultTaskOccurrence[]
): TaskIssue[] {
	return occurrences.flatMap(({ path, task }) =>
		MALFORMED[kind](task).map(
			({ lineIndex, text, problem }): TaskIssue => ({
				kind,
				name,
				path,
				lineIndex,
				text,
				problem,
			})
		)
	)
}

// ----- goals -----

/**
 * Lines of one metric, unit and kind under a task line that each hold a
 * result: the day has one, written on the shortest period's line.
 */
function goalResults(
	name: string,
	occurrences: VaultTaskOccurrence[]
): TaskIssue[] {
	return occurrences.flatMap(({ path, task }) => {
		const holders = new Map<string, (GoalLine & NamedGoal)[]>()
		for (const goal of task.goals) {
			if (goal.kind === 'time' || goal.achieved === null) continue
			const key = JSON.stringify([goal.kind, goal.metric, goalUnit(goal)])
			holders.set(key, [...(holders.get(key) ?? []), goal])
		}
		return [...holders.values()].flatMap(([, second]): TaskIssue[] =>
			second
				? [
						{
							kind: 'goal-results',
							name,
							metric: second.metric,
							path,
							lineIndex: second.lineIndex,
						},
					]
				: []
		)
	})
}

/**
 * Metrics are shared by every task, so their units are compared vault-wide;
 * each task using a drifting metric gets the warning, pointing at its most
 * recent line of it.
 */
function unitDrift(
	occurrencesByName: Map<string, VaultTaskOccurrence[]>
): TaskIssue[] {
	const units = new Map<string, Set<string>>()
	for (const occurrences of occurrencesByName.values()) {
		for (const { task } of occurrences) {
			for (const goal of task.goals) {
				if (goal.kind !== 'metric') continue
				const set = units.get(goal.metric) ?? new Set<string>()
				set.add(goal.unit)
				units.set(goal.metric, set)
			}
		}
	}
	const issues: TaskIssue[] = []
	for (const [name, occurrences] of occurrencesByName) {
		const latest = new Map<string, LineRef>()
		// Occurrences come oldest first, so the last line seen is the latest.
		for (const { path, task } of occurrences) {
			for (const goal of task.goals) {
				if (goal.kind !== 'metric') continue
				if ((units.get(goal.metric)?.size ?? 0) < 2) continue
				latest.set(goal.metric, { path, lineIndex: goal.lineIndex })
			}
		}
		for (const [metric, ref] of latest) {
			issues.push({
				kind: 'unit-drift',
				name,
				metric,
				units: [...(units.get(metric) ?? [])].sort(),
				...ref,
			})
		}
	}
	return issues
}
