import { isSameDay } from 'core/notes/dailyNotes'
import {
	NOTICE_ICON,
	noticeSegments,
	withoutNoticeIcons,
} from 'core/model/noticeText'
import { describeDay } from 'core/tracking/overnight'
import type { RichLine } from 'core/model/richText'
import { applyPatch, makePatch, type Patch, type PatchDirection } from './patch'
import { rewriteText, type NoteText } from 'core/notes/noteRewrite'

export const HISTORY_LIMIT = 100
/** How close consecutive edits with the same key must be to make one entry. */
export const COALESCE_MS = 2000

/** One write of an action, as the lines it changed in one note. */
type NotePatch = { path: string; patch: Patch }

/** One action of the user, undone and redone as a whole. */
export type HistoryEntry = {
	/** The notice text that told what the action did. */
	message: string
	key: string | null
	at: number
	/** In write order. */
	patches: NotePatch[]
}

/**
 * The writes of one action in progress. Every plugin write to a note is
 * recorded on one: the note io requires it.
 */
export class Edit {
	readonly patches: NotePatch[] = []

	constructor(readonly key: string | null) {}

	record(path: string, before: string, after: string): void {
		if (before !== after)
			this.patches.push({ path, patch: makePatch(before, after) })
	}
}

/** How the history reaches a note again; null once it no longer exists. */
export type HistoryNotes = { io(path: string): NoteText | null }

export type HistoryOutcome =
	| { kind: 'empty' }
	| { kind: 'done'; entry: HistoryEntry }
	/** Its lines were edited since: dropped from the history. */
	| { kind: 'refused'; entry: HistoryEntry }
	/** The note kept changing while written: kept, to try again. */
	| { kind: 'busy'; entry: HistoryEntry }
	/** Another undo or redo is still writing: nothing done. */
	| { kind: 'running' }

/**
 * The user's actions on the notes, newest last, kept in memory only. Undo
 * and redo apply an entry's patches in reverse or forward to the notes as
 * they are now, so edits made since elsewhere in them stay.
 */
export class UndoHistory {
	private done: HistoryEntry[] = []
	private undone: HistoryEntry[] = []
	private listeners = new Set<() => void>()
	private running = false

	constructor(
		private readonly now: () => number = Date.now,
		private readonly limit = HISTORY_LIMIT
	) {}

	/** Start recording an action; edits sharing a key may coalesce. */
	begin(key: string | null = null): Edit {
		return new Edit(key)
	}

	/**
	 * End an action, named by the notice telling what it did. Nothing is kept
	 * when it wrote nothing. True when it is now the latest entry.
	 */
	commit(edit: Edit, message: string): boolean {
		if (edit.patches.length === 0) return false
		const at = this.now()
		const latest = this.done[this.done.length - 1]
		if (
			edit.key !== null &&
			latest?.key === edit.key &&
			this.undone.length === 0 &&
			at - latest.at <= COALESCE_MS
		) {
			latest.patches.push(...edit.patches)
			latest.message = message
			latest.at = at
		} else {
			this.done.push({ message, key: edit.key, at, patches: edit.patches })
			if (this.done.length > this.limit) this.done.shift()
		}
		this.undone = []
		this.changed()
		return true
	}

	/** The entry the next undo reverts. */
	get nextUndo(): HistoryEntry | null {
		return this.done[this.done.length - 1] ?? null
	}

	/** The entry the next redo applies again. */
	get nextRedo(): HistoryEntry | null {
		return this.undone[this.undone.length - 1] ?? null
	}

	undo(notes: HistoryNotes): Promise<HistoryOutcome> {
		return this.move(notes, this.done, this.undone, 'reverse')
	}

	redo(notes: HistoryNotes): Promise<HistoryOutcome> {
		return this.move(notes, this.undone, this.done, 'forward')
	}

	/** A note was renamed or moved: its entries follow it. */
	renamed(oldPath: string, newPath: string): void {
		for (const entry of [...this.done, ...this.undone]) {
			for (const write of entry.patches) {
				if (write.path === oldPath) write.path = newPath
			}
		}
	}

	onChange(listener: () => void): () => void {
		this.listeners.add(listener)
		return () => this.listeners.delete(listener)
	}

	private async move(
		notes: HistoryNotes,
		from: HistoryEntry[],
		to: HistoryEntry[],
		direction: PatchDirection
	): Promise<HistoryOutcome> {
		const entry = from[from.length - 1]
		if (!entry) return { kind: 'empty' }
		// A second press while the first one writes would apply the same
		// entry twice: it waits for nothing and does nothing.
		if (this.running) return { kind: 'running' }
		this.running = true
		try {
			const outcome = await applyEntry(notes, entry, direction)
			if (outcome === 'busy') return { kind: 'busy', entry }
			from.pop()
			if (outcome === 'written') to.push(entry)
			this.changed()
			return { kind: outcome === 'written' ? 'done' : 'refused', entry }
		} finally {
			this.running = false
		}
	}

	private changed(): void {
		for (const listener of this.listeners) listener()
	}
}

/**
 * Apply the entry to every note it wrote, each note's patches in order
 * (reversed for undo). Every note is checked first, so a refusal writes
 * nothing; a note changing between the check and its write is refused then.
 */
async function applyEntry(
	notes: HistoryNotes,
	entry: HistoryEntry,
	direction: PatchDirection
): Promise<'written' | 'refused' | 'busy'> {
	const byPath = new Map<string, Patch[]>()
	for (const { path, patch } of entry.patches) {
		byPath.set(path, [...(byPath.get(path) ?? []), patch])
	}
	const transform = (patches: Patch[]) => (content: string) => {
		const ordered = direction === 'reverse' ? [...patches].reverse() : patches
		let next: string | null = content
		for (const patch of ordered) {
			if (next === null) return null
			next = applyPatch(next, patch, direction)
		}
		return next
	}
	const targets: { io: NoteText; apply: (content: string) => string | null }[] =
		[]
	for (const [path, patches] of byPath) {
		const io = notes.io(path)
		if (!io) return 'refused'
		const apply = transform(patches)
		if (apply(await io.read()) === null) return 'refused'
		targets.push({ io, apply })
	}
	for (const { io, apply } of targets) {
		const outcome = await rewriteText(io, apply)
		if (outcome === 'busy') return 'busy'
		if (outcome === 'gone') return 'refused'
	}
	return 'written'
}

/**
 * The entry in a few words, as tooltips and notices name it: its notice's
 * lines without icons nor final periods, task names kept marked.
 */
export function describeEntry(entry: HistoryEntry): string {
	return entry.message
		.split('\n')
		.map((line) => {
			const text = withoutNoticeIcons(line).replace(/\.$/, '')
			return text.charAt(0).toLowerCase() + text.slice(1)
		})
		.join(', ')
}

/** The undo or redo button's tooltip line: what it acts on, task names bold. */
export function historyTooltip(
	verb: 'Undo' | 'Redo',
	entry: HistoryEntry
): RichLine {
	return [
		{ text: `${verb}: ` },
		...noticeSegments(describeEntry(entry)).flatMap((segment) =>
			segment.kind === 'icon'
				? []
				: [{ text: segment.text, strong: segment.kind === 'task' }]
		),
	]
}

/** The notes the entry wrote, in the order it first wrote them. */
export function entryPaths(entry: HistoryEntry): string[] {
	return [...new Set(entry.patches.map((write) => write.path))]
}

/** Where an entry acts when it is not the note on screen: `In yesterday's note`. */
export function describeOtherNote(day: Date, today: Date): string {
	if (isSameDay(day, today)) return "In today's note"
	const name = describeDay(day, today)
	return /\d/.test(name) ? `In the note of ${name}` : `In ${name}'s note`
}

export function describeUndone(entry: HistoryEntry): string {
	return `${NOTICE_ICON.undone} Undid: ${describeEntry(entry)}.`
}

export function describeRedone(entry: HistoryEntry): string {
	return `${NOTICE_ICON.redone} Redid: ${describeEntry(entry)}.`
}

export function describeRefused(
	entry: HistoryEntry,
	direction: PatchDirection
): string {
	const verb = direction === 'reverse' ? 'undo' : 'redo'
	return `${NOTICE_ICON.warning} Couldn't ${verb}: ${describeEntry(entry)}. The lines it changed were edited since, so it's been removed from the history.`
}

export const HISTORY_BUSY_NOTICE = `${NOTICE_ICON.warning} The note kept changing, nothing was undone or redone. Try again.`
export const NOTHING_TO_UNDO = `${NOTICE_ICON.info} Nothing to undo.`
export const NOTHING_TO_REDO = `${NOTICE_ICON.info} Nothing to redo.`
