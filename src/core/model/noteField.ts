import type { NoteFieldLine } from 'core/model/types/tasks'
import { NOTICE_ICON, noticeTask } from './noticeText'

/**
 * The `note:` lines of a task: what the user wrote about the task on that
 * day, one per line of text. Named "note field" in code, as "note" alone
 * already means the daily note the task lives in.
 */
export const NOTE_KEY = 'note'

/**
 * Text typed in the note modal, as the text of each `note:` line, blank
 * lines at the start and end dropped. Null when nothing is left.
 */
export function noteTextLines(text: string): string[] | null {
	const lines = text.split(/\r?\n/).map((line) => line.trimEnd())
	while (lines.length > 0 && lines[0] === '') lines.shift()
	while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
	return lines.length === 0 ? null : lines
}

/** How many lines of a long note its tooltip quotes. */
const TOOLTIP_NOTE_LINES = 6

/** The lines of a note a tooltip quotes, the last one `…` when there is more. */
export function noteTooltipLines(text: string): string[] {
	const lines = text.split('\n')
	return lines.length <= TOOLTIP_NOTE_LINES
		? lines
		: [...lines.slice(0, TOOLTIP_NOTE_LINES), '…']
}

export function formatNoteLine(text: string, indent: string): string {
	return text === '' ? `${indent}${NOTE_KEY}:` : `${indent}${NOTE_KEY}: ${text}`
}

/** The task's note as the modal shows it, null without one. */
export function noteFieldText(task: {
	noteFields: readonly NoteFieldLine[]
}): string | null {
	const lines = noteTextLines(
		task.noteFields.map((field) => field.text).join('\n')
	)
	return lines?.join('\n') ?? null
}

/**
 * Notes folded into one by a merge: the target's first, each distinct
 * note once, null when none has one.
 */
export function joinNoteTexts(
	texts: readonly (string | null)[]
): string | null {
	const distinct = [
		...new Set(texts.filter((text): text is string => text !== null)),
	]
	return distinct.length === 0 ? null : distinct.join('\n')
}

/**
 * The link being typed at the caret: the text after an opening `[[` with no
 * `]]` or line break since. Null when the caret is not inside one.
 */
export function openLinkQuery(
	text: string,
	caret: number
): { start: number; query: string } | null {
	const before = text.slice(0, caret)
	const start = before.lastIndexOf('[[')
	if (start === -1) return null
	const query = before.slice(start + 2)
	if (query.includes(']]') || query.includes('\n')) return null
	return { start, query }
}

/**
 * The text with the link being typed completed as `[[linktext]]`, and the
 * caret after it. Closing brackets already typed after the caret are reused.
 */
export function completeLink(
	text: string,
	caret: number,
	start: number,
	linktext: string
): { text: string; caret: number } {
	const after = text.slice(caret).replace(/^\]{1,2}/, '')
	const link = `[[${linktext}]]`
	return {
		text: text.slice(0, start) + link + after,
		caret: start + link.length,
	}
}

/**
 * The notes to offer for a link query: names containing it, case ignored,
 * those starting with it first, then alphabetically.
 */
export function rankLinkTargets(
	names: readonly string[],
	query: string,
	limit = 8
): string[] {
	const needle = query.trim().toLowerCase()
	const rank = (name: string) => (name.toLowerCase().startsWith(needle) ? 0 : 1)
	return names
		.filter((name) => name.toLowerCase().includes(needle))
		.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
		.slice(0, limit)
}

/** The Lucide icon of a task's note, on its row and in its menu. */
export const NOTE_FIELD_ICON = 'feather'

export function describeNoteSaved(taskName: string, added: boolean): string {
	return `${added ? NOTICE_ICON.add : NOTICE_ICON.edit} ${added ? 'Note added to' : 'Note edited on'} ${noticeTask(taskName)}.`
}

export function describeNoteDeleted(taskName: string): string {
	return `${NOTICE_ICON.remove} Note deleted from ${noticeTask(taskName)}.`
}
