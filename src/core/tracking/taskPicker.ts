import type { TagMapping } from 'core/model/types/tags'
import type { Task } from 'core/model/types/tasks'
import {
	CREATE_ICON,
	tagIcon,
	type IconAvailable,
	type IconLabel,
	type ShownIcon,
} from 'core/model/icons'
import { getLastEnd, isRunning } from 'core/model/note'
import { parseTaskInput } from 'core/model/parser'
import { matchTags, splitTaskQuery } from 'core/model/tagSearch'
import { taskChoice, type TaskChoice } from './toggle'
import type { VaultTaskInfo } from 'core/index/vaultTaskIndex'

/** Vault entries rendered besides the note's own tasks (display cap only). */
export const VAULT_DISPLAY_LIMIT = 50

/** A picker suggestion: a task of the note, or a vault-wide aggregate. */
export type PickerEntry =
	| { kind: 'note'; task: Task }
	| { kind: 'vault'; info: VaultTaskInfo }

/** Vault suggestions, split by the hide flags of the management panel. */
export type VaultPickerEntries = {
	visible: VaultTaskInfo[]
	/** Only offered when the query names one exactly (see resurfacedEntry). */
	hidden: VaultTaskInfo[]
}

/**
 * The vault entries without the tasks the note has, named anywhere in it
 * and not only among the offered tasks (a switch leaves the running ones
 * out): picking such an entry would add a twin of the note's task.
 */
export function withoutNoteTasks(
	entries: VaultPickerEntries,
	noteNames: Iterable<string>
): VaultPickerEntries {
	const inNote = new Set(noteNames)
	const keep = (info: VaultTaskInfo) => !inNote.has(info.name)
	return {
		visible: entries.visible.filter(keep),
		hidden: entries.hidden.filter(keep),
	}
}

/**
 * A picker row: a task of the note, another note's, one to create, or the
 * placeholder of the other notes' tasks while the vault index scans. A
 * task's `match` is on its name, null when nothing is typed or only its
 * tags match; `matchedTags` are the tags the query matched, shown on the
 * row to say why it is there.
 */
export type TaskSuggestion<Match> =
	| { kind: 'note'; task: Task; match: Match | null; matchedTags: string[] }
	| {
			kind: 'vault'
			info: VaultTaskInfo
			match: Match | null
			matchedTags: string[]
	  }
	| { kind: 'create'; name: string; tags: string[] }
	| { kind: 'loading' }

/** The vault's tasks for a picker, still scanning, or not offered (null). */
export type VaultRows = VaultPickerEntries | 'loading' | null

export type SuggestionRequest<Match> = {
	query: string
	/** The note's tasks offered. */
	tasks: Task[]
	/** The task of `tasks` listed first, and so highlighted, while nothing is typed. */
	first?: string
	/**
	 * Every task name of the note, offered or not: neither the vault rows
	 * nor the create row may offer a twin of one left out of `tasks`.
	 */
	noteNames: Iterable<string>
	vault: VaultRows
	/**
	 * The matcher of a task name for the words of the query aimed at names
	 * (taskQueryMatch): scores a name, null when it does not match.
	 */
	prepareMatch: (query: string) => (text: string) => Match | null
	/** Other notes' tasks shown at most (resurfaced one aside). */
	otherLimit: number
	/** Whether a query naming no task becomes a create row. */
	offersCreate: boolean
}

/** How a task matches a typed query (taskQueryMatch). */
export type TaskQueryMatch<Match> = {
	/** The match on the name; null when the task matches by its tags only. */
	match: Match | null
	matchedTags: string[]
}

/**
 * Whether a task matches the typed query: the words typed with `#` must
 * each begin one of its tags, and the other words must match its name or,
 * failing that, each begin one of its tags too — `sport` lists the tasks
 * tagged `#sport` as well as those named so. Null when it does not match.
 */
export function taskQueryMatch<Match>(
	query: string,
	matchName: (text: string) => Match | null,
	name: string,
	tags: string[]
): TaskQueryMatch<Match> | null {
	const { nameWords, tagWords } = splitTaskQuery(query)
	const tagged = matchTags(tagWords, tags)
	if (!tagged) return null
	const match = nameWords.length > 0 ? matchName(name) : null
	if (match !== null || nameWords.length === 0) {
		return { match, matchedTags: tagged }
	}
	const byTags = matchTags(nameWords, tags)
	if (!byTags) return null
	return {
		match: null,
		matchedTags: [...new Set([...tagged, ...byTags])],
	}
}

/**
 * The rows of both task pickers (the tracker's bar and the modal), in the
 * order shown: the note's tasks in picker order (sortForPicker), then the
 * other notes' (usage-first from the index). Once something is typed, each
 * group lists the tasks whose name matches, by score, then those matching
 * by their tags alone in that same order — today's tasks come first however
 * well a vault task scores. Last, a hidden task the query names exactly, or else
 * an offer to create the typed task when it names none. While the vault
 * scans, a loading row stands where the other notes' tasks will be, and
 * nothing is offered for creation: the typed task may exist elsewhere.
 */
export function taskSuggestions<Match extends { score: number }>(
	request: SuggestionRequest<Match>
): TaskSuggestion<Match>[] {
	const { query } = request
	const typed = query.trim() !== ''
	const noteNames = new Set(request.noteNames)
	const loading = request.vault === 'loading'
	const vault = request.vault === 'loading' ? null : request.vault
	const matchName = request.prepareMatch(
		splitTaskQuery(query).nameWords.join(' ')
	)
	const ranked = <T>(
		items: T[],
		task: (item: T) => { name: string; tags: string[] }
	): ({ item: T } & TaskQueryMatch<Match>)[] => {
		if (!typed) {
			return items.map((item) => ({ item, match: null, matchedTags: [] }))
		}
		const matches = items.flatMap((item) => {
			const { name, tags } = task(item)
			const found = taskQueryMatch(query, matchName, name, tags)
			return found ? [{ item, ...found }] : []
		})
		// Stable: the tag-only matches keep the group's order.
		return matches.sort((a, b) =>
			a.match && b.match
				? b.match.score - a.match.score
				: Number(!a.match) - Number(!b.match)
		)
	}

	const { visible, hidden } = withoutNoteTasks(
		vault ?? { visible: [], hidden: [] },
		noteNames
	)
	const resurfaced = typed ? resurfacedEntry(query, hidden) : null
	const created =
		typed && request.offersCreate && !loading
			? createEntryFromQuery(query, [
					...noteNames,
					...visible.map((info) => info.name),
					...hidden.map((info) => info.name),
				])
			: null

	return [
		...ranked(
			sortForPicker(request.tasks, typed ? undefined : request.first),
			(task) => task
		).map(({ item, ...found }) => ({
			kind: 'note' as const,
			task: item,
			...found,
		})),
		...ranked(visible, (info) => ({ name: info.name, tags: info.lineTags }))
			.slice(0, request.otherLimit)
			.map(({ item, ...found }) => ({
				kind: 'vault' as const,
				info: item,
				...found,
			})),
		...(loading ? [{ kind: 'loading' as const }] : []),
		...(resurfaced
			? [
					{
						kind: 'vault' as const,
						info: resurfaced,
						match: null,
						matchedTags: [],
					},
				]
			: []),
		...(created ? [{ kind: 'create' as const, ...created }] : []),
	]
}

/** A row's icon and text: a task's tag icon or tick beside its name. */
export function suggestionLabel(
	row: TaskSuggestion<unknown>,
	mappings: TagMapping[],
	available: IconAvailable
): IconLabel {
	if (row.kind === 'create') {
		return {
			icon: CREATE_ICON,
			text: `Create "${[row.name, ...row.tags].join(' ')}"`,
		}
	}
	if (row.kind === 'loading')
		return { icon: null, text: 'Scanning vault tasks…' }
	return entryLabel(row, mappings, available)
}

/** The tags a row matched the query by, as shown on it; null for none. */
export function suggestionTags(row: TaskSuggestion<unknown>): string | null {
	if (row.kind !== 'note' && row.kind !== 'vault') return null
	return row.matchedTags.length > 0 ? row.matchedTags.join(' ') : null
}

/** Whether a row is a task of the note with a clock running. */
export function suggestionRunning(row: TaskSuggestion<unknown>): boolean {
	return row.kind === 'note' && isRunning(row.task)
}

/** How long a task usually takes, by name, in words; null when unknown. */
export type UsualTimes = (name: string) => string | null

/**
 * `running` for a running task of the note, the note count of a vault one,
 * with how long the task usually takes when asked for.
 */
export function suggestionMeta(
	row: TaskSuggestion<unknown>,
	usualTimes?: UsualTimes | null
): string | null {
	if (row.kind !== 'note' && row.kind !== 'vault') return null
	const name = row.kind === 'note' ? row.task.name : row.info.name
	const parts = [usualTimes?.(name) ?? null, rowState(row)]
	return parts.filter((part) => part !== null).join(' · ') || null
}

function rowState(row: PickerEntry): string | null {
	if (row.kind === 'note') return isRunning(row.task) ? 'running' : null
	const count = row.info.noteCount
	return `${count} note${count === 1 ? '' : 's'}`
}

/**
 * The task a row stands for, null for the loading row; a vault or created
 * task is not running.
 */
export function suggestionChoice(
	row: TaskSuggestion<unknown>
): TaskChoice | null {
	if (row.kind === 'loading') return null
	if (row.kind === 'note') return taskChoice(row.task)
	if (row.kind === 'vault') {
		return {
			name: row.info.name,
			tags: row.info.tags,
			goals: row.info.goals,
			running: false,
		}
	}
	return { name: row.name, tags: row.tags, goals: [], running: false }
}

export function suggestionGroup(row: TaskSuggestion<unknown>): RowGroup {
	return row.kind === 'loading' ? 'vault' : row.kind
}

/** Identity of a row across refreshes: a task by its name. */
function suggestionKey(row: TaskSuggestion<unknown>): string {
	if (row.kind === 'note') return `task:${row.task.name}`
	if (row.kind === 'vault') return `task:${row.info.name}`
	return row.kind
}

/**
 * Where the highlight goes once the rows change under it without the query
 * changing (the vault scan ends, the note changes): on the same row, as the
 * user may be about to press Enter. Null when that row is gone.
 */
export function selectionAfter(
	previous: TaskSuggestion<unknown>[],
	selected: number,
	rows: TaskSuggestion<unknown>[]
): number | null {
	const highlighted = previous[selected]
	if (!highlighted) return null
	const key = suggestionKey(highlighted)
	const index = rows.findIndex((row) => suggestionKey(row) === key)
	return index >= 0 ? index : null
}

/**
 * Task the picker offers to create from the typed query, or null when the
 * text names an existing task. The name comparison is case-insensitive so a
 * casing slip cannot spawn a twin task; tags typed in the query become the
 * new task's tags and never block the offer.
 */
export function createEntryFromQuery(
	query: string,
	existingNames: Iterable<string>
): { name: string; tags: string[] } | null {
	const { name, tags } = parseTaskInput(query)
	if (!name) return null
	const known = new Set<string>()
	for (const existing of existingNames) known.add(existing.toLowerCase())
	return known.has(name.toLowerCase()) ? null : { name, tags }
}

/**
 * Hidden vault task named exactly (case-insensitively) by the typed query,
 * or null. Hiding must never cause the picker to create a twin of a task it
 * knows about, so an exact match resurfaces the task as a suggestion.
 */
export function resurfacedEntry(
	query: string,
	hidden: VaultTaskInfo[]
): VaultTaskInfo | null {
	const name = parseTaskInput(query).name.toLowerCase()
	if (!name) return null
	return hidden.find((info) => info.name.toLowerCase() === name) ?? null
}

/**
 * Picker order: `first` when given, then running tasks, then unticked
 * before ticked, then the most recently worked on. Does not mutate the
 * input.
 */
export function sortForPicker(tasks: Task[], first?: string): Task[] {
	return [...tasks].sort((a, b) => {
		const firstDiff = Number(b.name === first) - Number(a.name === first)
		if (firstDiff !== 0) return firstDiff
		const runningDiff = Number(isRunning(b)) - Number(isRunning(a))
		if (runningDiff !== 0) return runningDiff
		const tickedDiff = Number(a.ticked) - Number(b.ticked)
		if (tickedDiff !== 0) return tickedDiff
		return (getLastEnd(b)?.valueOf() ?? 0) - (getLastEnd(a)?.valueOf() ?? 0)
	})
}

const TICKED: ShownIcon = {
	id: 'lucide-circle-check',
	color: 'var(--color-green)',
}

/**
 * Label shown in the picker: a tick for a ticked task, otherwise the icon
 * of its first tag having one, beside the task name. Running tasks are
 * told apart by their style (suggestionRunning).
 */
export function pickerLabel(
	task: Task,
	mappings: TagMapping[],
	available: IconAvailable
): IconLabel {
	return {
		icon: task.ticked ? TICKED : tagIcon(task.tags, mappings, available),
		text: task.name,
	}
}

/** pickerLabel for either entry kind; vault entries have no tick. */
export function entryLabel(
	entry: PickerEntry,
	mappings: TagMapping[],
	available: IconAvailable
): IconLabel {
	if (entry.kind === 'note') return pickerLabel(entry.task, mappings, available)
	return {
		icon: tagIcon(entry.info.tags, mappings, available),
		text: entry.info.name,
	}
}

/** What a picker row belongs to, for its group heading. */
export type RowGroup = 'note' | 'vault' | 'create'

/** Shown above a row: a group heading, or a separator before the create row. */
export type GroupBreak = { heading: string } | { separator: true }

/**
 * The breaks above each row, by index: a heading where the note's tasks
 * and the other notes' begin, a separator before the create row.
 */
export function groupBreaks(
	groups: RowGroup[],
	noteHeading: string
): Map<number, GroupBreak> {
	const breaks = new Map<number, GroupBreak>()
	groups.forEach((group, index) => {
		if (index > 0 && groups[index - 1] === group) return
		if (group === 'note') breaks.set(index, { heading: noteHeading })
		else if (group === 'vault') breaks.set(index, { heading: 'Other notes' })
		else if (index > 0) breaks.set(index, { separator: true })
	})
	return breaks
}
