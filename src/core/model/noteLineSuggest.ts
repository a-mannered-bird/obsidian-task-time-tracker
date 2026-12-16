import type { NoteFieldLine } from 'core/model/types/tasks'
import { findMatches, startsWithMatch, type Suggestion } from './noteField'

/**
 * The distinct lines written in the task's notes of the other days, the
 * latest day's first, each day's in their order.
 */
export function otherNoteLines(
	occurrences: readonly {
		path: string
		date: Date
		task: { noteFields: readonly NoteFieldLine[] }
	}[],
	path: string
): string[] {
	const lines = occurrences
		.filter((occurrence) => occurrence.path !== path)
		.sort((a, b) => b.date.valueOf() - a.date.valueOf())
		.flatMap(({ task }) => task.noteFields.map((field) => field.text.trim()))
		.filter((line) => line !== '')
	return [...new Set(lines)]
}

/**
 * The line being typed, without its indentation. Null when it is blank or
 * the caret is not at its end: completing replaces the whole line.
 */
export function openLine(
	text: string,
	caret: number
): { start: number; query: string } | null {
	if (caret < text.length && text[caret] !== '\n') return null
	const line = text.slice(text.lastIndexOf('\n', caret - 1) + 1, caret)
	const query = line.trimStart()
	return query.trim() === '' ? null : { start: caret - query.length, query }
}

/** The text with the line being typed replaced, and the caret after it. */
export function completeLine(
	text: string,
	caret: number,
	start: number,
	line: string
): { text: string; caret: number } {
	return {
		text: text.slice(0, start) + line + text.slice(caret),
		caret: start + line.length,
	}
}

/**
 * The lines to offer for the one being typed: those with a word starting
 * with it, case ignored, in the order given but those starting with it
 * first. Lines the note already has are left out.
 */
export function rankNoteLines(
	lines: readonly string[],
	query: string,
	noteText: string,
	limit = 5
): Suggestion[] {
	const needle = query.trim().toLowerCase()
	const written = new Set(noteText.split('\n').map((line) => line.trim()))
	const found = lines
		.filter((line) => !written.has(line))
		.map((text) => ({
			text,
			matches: findMatches(text, needle).filter(([start]) =>
				isWordStart(text, start)
			),
		}))
		.filter(({ matches }) => matches.length > 0)
	return [
		...found.filter(startsWithMatch),
		...found.filter((suggestion) => !startsWithMatch(suggestion)),
	].slice(0, limit)
}

function isWordStart(text: string, at: number): boolean {
	return at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]!)
}
