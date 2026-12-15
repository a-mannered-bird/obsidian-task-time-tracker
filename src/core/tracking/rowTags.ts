import type { TagMapping } from 'core/model/types/tags'
import type { Task } from 'core/model/types/tasks'
import { parseTaskBlocks } from 'core/model/parser'
import { mainTag, tagColor } from 'core/model/chartColors'
import { tagIcon, type IconAvailable } from 'core/model/icons'
import { diffTags, retagTaskLines } from 'core/manage/taskEdits'

/**
 * What the tag slot before a tracker row's name shows: one icon, that of
 * the first tag having one, or a hash icon when none has, in the color of
 * the first tag having one.
 */
export type TagSlot = {
	icon: string | null
	color?: string
	/**
	 * The other tags, counted in a badge over the icon; 0 without an icon,
	 * as the hash icon then stands for every tag.
	 */
	badge: number
	tagged: boolean
	/** The tooltip: `#work #admin`, or "Add tags". */
	label: string
}

export function tagSlot(
	tags: string[],
	mappings: TagMapping[],
	available: IconAvailable
): TagSlot {
	const unique = [...new Set(tags)]
	const icon = tagIcon(unique, mappings, available)?.id ?? null
	const main = mainTag(unique, mappings)
	return {
		icon,
		color: main === undefined ? undefined : tagColor(main, mappings),
		badge: icon ? unique.length - 1 : 0,
		tagged: unique.length > 0,
		label: unique.length > 0 ? unique.join(' ') : 'Add tags',
	}
}

/**
 * Tags offered when adding one to a line: the note's own first (the day's
 * vocabulary, in note order), then the rest of the vault's, leaving out
 * those the line already has.
 */
export function tagSuggestions(
	noteTasks: Task[],
	vaultTags: string[],
	lineTags: string[]
): string[] {
	const noteTags = noteTasks.flatMap((task) => task.tags)
	return [...new Set([...noteTags, ...vaultTags])].filter(
		(tag) => !lineTags.includes(tag)
	)
}

/**
 * Give the task's line in this note exactly `tags`, in that order, leaving
 * every other note alone (see tagScopeQuestion). Null when the task is no
 * longer in the note.
 */
export function setNoteTaskTags(
	content: string,
	name: string,
	tags: string[]
): string | null {
	const lines = parseTaskBlocks(content.split('\n')).filter(
		(task) => task.name === name
	)
	if (lines.length === 0) return null
	const current = [...new Set(lines.flatMap((task) => task.tags))]
	return retagTaskLines(content, [name], diffTags(current, tags)).content
}
