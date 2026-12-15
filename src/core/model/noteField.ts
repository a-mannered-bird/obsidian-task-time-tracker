import type { NoteFieldLine } from 'core/model/types/tasks'
import { NOTICE_ICON, noticeTask } from './noticeText'

/**
 * The `[note::…]` line of a task: what the user wrote about the task on that
 * day. Named "note field" in code, as "note" alone already means the daily
 * note the task lives in.
 */
export const NOTE_KEY = 'note'

/** Greedy up to the last `]`, so a wikilink closing the text stays whole. */
const NOTE_LINE = new RegExp(String.raw`^\s*\[${NOTE_KEY}::(.*)\]\s*$`)

const LINE_BREAK = /<br\s*\/?>/i
const WRITTEN_BREAK = '<br>'

/** The written text of a note line, or null when the line is not one. */
export function readNoteLine(line: string): string | null {
	return NOTE_LINE.exec(line)?.[1] ?? null
}

/**
 * Text typed in the note modal, as written in the field: one line, breaks as
 * `<br>`, blank lines at the start and end dropped. Null when nothing is left.
 */
export function encodeNoteText(text: string): string | null {
	const lines = text.split(/\r?\n/)
	while (lines.length > 0 && lines[0]!.trim() === '') lines.shift()
	while (lines.length > 0 && lines[lines.length - 1]!.trim() === '') lines.pop()
	return lines.length === 0 ? null : lines.join(WRITTEN_BREAK)
}

/** The field's text as the modal shows it, one line per `<br>`. */
export function decodeNoteText(written: string): string {
	return written.split(LINE_BREAK).join('\n')
}

export function formatNoteLine(written: string, indent: string): string {
	return `${indent}[${NOTE_KEY}::${written}]`
}

/**
 * The task's note as the modal shows it, null without one. Several note lines
 * (only written by hand) read as one note, in their order.
 */
export function noteFieldText(task: {
	noteFields: readonly NoteFieldLine[]
}): string | null {
	if (task.noteFields.length === 0) return null
	return task.noteFields
		.map((field) => decodeNoteText(field.written))
		.join('\n')
}

/**
 * Notes folded into one line by a merge: the target's first, each distinct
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
export const NOTE_FIELD_ICON = 'sticky-note'

export function describeNoteSaved(taskName: string, added: boolean): string {
	return `${added ? NOTICE_ICON.add : NOTICE_ICON.edit} ${added ? 'Note added to' : 'Note edited on'} ${noticeTask(taskName)}.`
}

export function describeNoteDeleted(taskName: string): string {
	return `${NOTICE_ICON.remove} Note deleted from ${noticeTask(taskName)}.`
}
