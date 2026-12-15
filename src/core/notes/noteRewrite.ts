/**
 * How core reaches a note's text; app/vault wires it to the vault. Every
 * writer goes through it so that a write never lands on a stale read.
 */
export type NoteText = {
	read(): Promise<string>
	/**
	 * Write `next` only if the note still holds `expected`; false when it
	 * changed in the meantime (sync, another command) and nothing was written.
	 */
	replace(expected: string, next: string): Promise<boolean>
}

/** A tracking note: its text, and the day its clocks are read against. */
export type NoteIo = NoteText & { readonly day: Date }

export type RewriteOutcome = 'written' | 'unchanged' | 'gone' | 'busy'

const MAX_ATTEMPTS = 4

/** rewriteText for a tracking note, whose `transform` also gets its day. */
export function rewriteNote(
	io: NoteIo,
	transform: (content: string, day: Date) => string | null
): Promise<RewriteOutcome> {
	return rewriteText(io, (content) => transform(content, io.day))
}

/**
 * Apply `transform` to the note and write the result only if the note still
 * holds what was read; when it changed meanwhile (sync), read and transform
 * again. `transform` returns null when what it edits is no longer there.
 */
export async function rewriteText(
	io: NoteText,
	transform: (content: string) => string | null
): Promise<RewriteOutcome> {
	for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
		const content = await io.read()
		const next = transform(content)
		if (next === null) return 'gone'
		if (next === content) return 'unchanged'
		if (await io.replace(content, next)) return 'written'
	}
	return 'busy'
}

/** What a run turned the note from and into. */
export type NoteWrite = { before: string; after: string }

/**
 * The io, keeping track of what its writes did: from the content the first
 * one replaced to the last one written. `written` is null until a write
 * changed the note.
 */
export function recordWrites(io: NoteIo): {
	io: NoteIo
	written: () => NoteWrite | null
} {
	let before: string | null = null
	let after: string | null = null
	return {
		io: {
			day: io.day,
			read: () => io.read(),
			replace: async (expected, next) => {
				const replaced = await io.replace(expected, next)
				if (replaced) {
					before ??= expected
					after = next
				}
				return replaced
			},
		},
		written: () =>
			before === null || after === null || before === after
				? null
				: { before, after },
	}
}
