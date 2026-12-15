import {
	linesWithoutTask,
	parseTaskBlocks,
	parseTaskInput,
	TAG,
	taskBlockEnd,
} from 'core/model/parser'

export type DeleteResult = {
	content: string
	changed: boolean
	removedTaskLines: number
	removedClockLines: number
}

/**
 * Remove the tasks with their clock, goal and note lines. What the user
 * wrote under one stays, under a plain bullet (see linesWithoutTask).
 */
export function deleteTaskLines(
	content: string,
	names: string[]
): DeleteResult {
	const lines = content.split('\n')
	const wanted = new Set(names)
	const affected = parseTaskBlocks(lines).filter((task) =>
		wanted.has(task.name)
	)
	if (affected.length === 0) {
		return {
			content,
			changed: false,
			removedTaskLines: 0,
			removedClockLines: 0,
		}
	}
	const kept: string[] = []
	let from = 0
	for (const task of affected) {
		kept.push(
			...lines.slice(from, task.lineIndex),
			...linesWithoutTask(lines, task)
		)
		from = taskBlockEnd(task)
	}
	return {
		content: [...kept, ...lines.slice(from)].join('\n'),
		changed: true,
		removedTaskLines: affected.length,
		removedClockLines: affected.reduce(
			(sum, task) => sum + task.clockLines.length,
			0
		),
	}
}

/**
 * Tags to add to and remove from every line of a task, applied together.
 * Each line then carries the added tags in the order of `add`.
 */
export type TagChange = { add: string[]; remove: string[] }

/**
 * The change giving every line of a task exactly the `wanted` tags:
 * `current` is the union over the lines, and adding a tag only touches the
 * lines lacking it — so listing every wanted tag normalizes drift instead of
 * preserving it.
 */
export function diffTags(current: string[], wanted: string[]): TagChange {
	return {
		add: [...wanted],
		remove: current.filter((tag) => !wanted.includes(tag)),
	}
}

/** Whether the change alters this line's tags, or only their order. */
export function tagChangeApplies(tags: string[], change: TagChange): boolean {
	return (
		change.remove.some((tag) => tags.includes(tag)) ||
		!carriesInOrder(tags, change.add)
	)
}

/** Whether `tags` holds all of `wanted`, in that order, others aside. */
function carriesInOrder(tags: string[], wanted: string[]): boolean {
	const held = [...new Set(tags)].filter((tag) => wanted.includes(tag))
	return (
		held.length === wanted.length &&
		held.every((tag, index) => tag === wanted[index])
	)
}

export type RetagResult = {
	content: string
	changed: boolean
	/** Task lines whose tags changed. */
	changedTaskLines: number
}

/**
 * Apply the tag change to every line of the tasks: removals strip the exact
 * tokens (never a tag they merely prefix) and tidy the spacing, additions
 * append the tags the line lacks, then the added tags are put in order in
 * the places they hold, which can be in the middle of the name.
 */
export function retagTaskLines(
	content: string,
	names: string[],
	change: TagChange
): RetagResult {
	const lines = content.split('\n')
	const wanted = new Set(names)
	let changedTaskLines = 0
	for (const task of parseTaskBlocks(lines)) {
		if (!wanted.has(task.name)) continue
		const line = lines[task.lineIndex]!
		const next = retagLine(line, change)
		if (next !== line) {
			lines[task.lineIndex] = next
			changedTaskLines++
		}
	}
	return {
		content: changedTaskLines ? lines.join('\n') : content,
		changed: changedTaskLines > 0,
		changedTaskLines,
	}
}

/** `#tag` exactly, with the leading hash. */
export function isTag(text: string): boolean {
	const input = parseTaskInput(text)
	return input.name === '' && input.tags.length === 1 && input.tags[0] === text
}

export const TAG_FORMAT_HELP =
	'A tag is one word: letters, digits, "_", "-" or "/".'

/** The tag typed in a tag editor, the hash optional; null when not a tag. */
export function typedTag(text: string): string | null {
	const trimmed = text.trim()
	const tag = trimmed.startsWith('#') ? trimmed : `#${trimmed}`
	return isTag(tag) ? tag : null
}

export const TASK_PREFIX = /^(\s*- \[[ xX]\] )(.*)$/

function retagLine(line: string, change: TagChange): string {
	const match = TASK_PREFIX.exec(line)
	if (!match) return line
	const [, prefix, rest] = match
	let text = rest!
	if (change.remove.length) {
		text = text
			.replace(TAG, (token) => (change.remove.includes(token) ? '' : token))
			.replace(/\s{2,}/g, ' ')
			.trim()
	}
	const present: string[] = text.match(TAG) ?? []
	const missing = change.add.filter((tag) => !present.includes(tag))
	if (missing.length) {
		text = `${text.trimEnd()} ${missing.join(' ')}`
	}
	return `${prefix}${orderTags(text, change.add)}`
}

function orderTags(text: string, order: string[]): string {
	if (carriesInOrder(text.match(TAG) ?? [], order)) return text
	const next = [...order]
	// A tag written twice leaves a place over, which goes.
	return text
		.replace(TAG, (token) =>
			order.includes(token) ? (next.shift() ?? '') : token
		)
		.replace(/\s{2,}/g, ' ')
		.trimEnd()
}
