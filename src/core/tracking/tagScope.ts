import {
	ISSUE_TITLES,
	issueKey,
	tagDrift,
	visibleIssues,
	type IssueDismissals,
} from 'core/index/issues'
import type { VaultTaskIndex } from 'core/index/vaultTaskIndex'
import {
	describeRetag,
	IRREVERSIBLE_NOTE,
	plural,
} from 'core/manage/confirmations'
import {
	diffTags,
	tagChangeApplies,
	type TagChange,
} from 'core/manage/taskEdits'
import { previewRetag } from 'core/manage/taskOperations'

export const KEEP_WARNING_HELP = `The task is marked "${ISSUE_TITLES['tag-drift']}" until they match. Turn this off to ignore the warning until its tags change again.`

/** What to ask when the tags changed in a note could change in all of them. */
export type TagScopeQuestion = {
	/** Gives the task's line of every note exactly the new tags. */
	change: TagChange
	/** How many other notes hold the task. */
	intro: string
	/** What changing every note does. */
	everywhere: string[]
	/** What tag drift is, when changing this note alone leaves some. */
	drift: string | null
	/**
	 * Key of the warning that drift raises, to dismiss it; null when it would
	 * not show anyway.
	 */
	warningKey: string | null
}

/**
 * Null when there is nothing to ask: no other note holds the task, or their
 * lines already carry exactly `tags`.
 */
export function tagScopeQuestion(
	index: VaultTaskIndex,
	dismissals: IssueDismissals,
	path: string,
	name: string,
	tags: string[]
): TagScopeQuestion | null {
	const occurrences = index.occurrences(name)
	const others = occurrences.filter((occurrence) => occurrence.path !== path)
	const change = diffTags(
		[...new Set(occurrences.flatMap(({ task }) => task.tags))],
		tags
	)
	if (!others.some(({ task }) => tagChangeApplies(task.tags, change))) {
		return null
	}
	const otherNotes = new Set(others.map((occurrence) => occurrence.path)).size
	const drift = tagDrift(name, [tags, ...others.map(({ task }) => task.tags)])
	const warned = drift !== null && visibleIssues([drift], dismissals).length > 0
	return {
		change,
		intro: `"${name}" is also in ${plural(otherNotes, 'other note')}. Change its tags there too?`,
		everywhere: [
			describeRetag([name], change, previewRetag(index, [name], change)),
			IRREVERSIBLE_NOTE,
		],
		drift: drift
			? 'The same task carrying different tags from one note to another is called tag drift. Statistics by tag then count its time under different tags depending on the day. That is fine when you mean it, and a mistake when you forgot the other notes.'
			: null,
		warningKey: warned ? issueKey(drift) : null,
	}
}
