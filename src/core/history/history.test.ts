import { describe, expect, it } from 'vitest'
import {
	COALESCE_MS,
	describeEntry,
	UndoHistory,
	type HistoryNotes,
} from './history'
import { noticeTask } from 'core/model/noticeText'
import type { NoteIo } from 'core/tracking/trackingRun'

/** Notes in memory, by path; `busy` makes every write of a path fail. */
function memoryNotes(initial: Record<string, string>) {
	const contents = new Map(Object.entries(initial))
	const busy = new Set<string>()
	const notes: HistoryNotes = {
		io: (path) => {
			if (!contents.has(path)) return null
			const io: NoteIo = {
				read: () => Promise.resolve(contents.get(path) ?? ''),
				replace: (expected, next) => {
					if (busy.has(path) || contents.get(path) !== expected)
						return Promise.resolve(false)
					contents.set(path, next)
					return Promise.resolve(true)
				},
			}
			return io
		},
	}
	return { notes, contents, busy }
}

/** A clock that only moves when told to. */
function clock() {
	let time = 0
	return { now: () => time, advance: (ms: number) => (time += ms) }
}

/** Write `next` to the note as an action of its own. */
function act(
	history: UndoHistory,
	notes: ReturnType<typeof memoryNotes>,
	path: string,
	next: string,
	message = `▶️ Wrote ${next}.`,
	key: string | null = null
) {
	const edit = history.begin(key)
	edit.record(path, notes.contents.get(path) ?? '', next)
	notes.contents.set(path, next)
	history.commit(edit, message)
}

describe('UndoHistory', () => {
	it('undoes the newest action first, then redoes it', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		act(history, notes, 'day', 'a\nb')
		act(history, notes, 'day', 'a\nb\nc')

		expect((await history.undo(notes.notes)).kind).toBe('done')
		expect(notes.contents.get('day')).toBe('a\nb')
		expect((await history.undo(notes.notes)).kind).toBe('done')
		expect(notes.contents.get('day')).toBe('a')
		expect((await history.undo(notes.notes)).kind).toBe('empty')

		expect((await history.redo(notes.notes)).kind).toBe('done')
		expect(notes.contents.get('day')).toBe('a\nb')
	})

	it('clears what could be redone once a new action lands', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		act(history, notes, 'day', 'a\nb')
		await history.undo(notes.notes)
		act(history, notes, 'day', 'a\nc')
		expect(history.nextRedo).toBeNull()
	})

	it('undoes an action spanning several notes as one', async () => {
		const notes = memoryNotes({ yesterday: 'x', today: 'a' })
		const history = new UndoHistory()
		const edit = history.begin()
		edit.record('yesterday', 'x', 'x\ny')
		edit.record('today', 'a', 'a\nb')
		notes.contents.set('yesterday', 'x\ny')
		notes.contents.set('today', 'a\nb')
		history.commit(edit, '⏹️ Stopped.')

		await history.undo(notes.notes)
		expect(notes.contents.get('yesterday')).toBe('x')
		expect(notes.contents.get('today')).toBe('a')
	})

	it('drops an entry whose lines were edited since and moves on to the next', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		act(history, notes, 'day', 'a\nb')
		act(history, notes, 'day', 'a\nb\nc')
		notes.contents.set('day', 'a\nb\nC')

		const refused = await history.undo(notes.notes)
		expect(refused.kind).toBe('refused')
		expect(notes.contents.get('day')).toBe('a\nb\nC')
		expect(history.nextRedo).toBeNull()

		expect((await history.undo(notes.notes)).kind).toBe('done')
		expect(notes.contents.get('day')).toBe('a\nC')
	})

	it('writes none of the notes when one of them refuses', async () => {
		const notes = memoryNotes({ yesterday: 'x', today: 'a' })
		const history = new UndoHistory()
		const edit = history.begin()
		edit.record('yesterday', 'x', 'x\ny')
		edit.record('today', 'a', 'a\nb')
		notes.contents.set('yesterday', 'x\ny')
		notes.contents.set('today', 'a\nB')
		history.commit(edit, '⏹️ Stopped.')

		expect((await history.undo(notes.notes)).kind).toBe('refused')
		expect(notes.contents.get('yesterday')).toBe('x\ny')
	})

	it('keeps an entry whose note was busy, to try again', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		act(history, notes, 'day', 'a\nb')
		notes.busy.add('day')
		expect((await history.undo(notes.notes)).kind).toBe('busy')
		notes.busy.clear()
		expect((await history.undo(notes.notes)).kind).toBe('done')
		expect(notes.contents.get('day')).toBe('a')
	})

	it('refuses an entry of a deleted note', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		act(history, notes, 'day', 'a\nb')
		notes.contents.delete('day')
		expect((await history.undo(notes.notes)).kind).toBe('refused')
		expect(history.nextUndo).toBeNull()
	})

	it('follows a renamed note', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		act(history, notes, 'day', 'a\nb')
		notes.contents.set('moved', 'a\nb')
		notes.contents.delete('day')
		history.renamed('day', 'moved')
		await history.undo(notes.notes)
		expect(notes.contents.get('moved')).toBe('a')
	})

	it('keeps nothing for an action that wrote nothing', () => {
		const history = new UndoHistory()
		expect(history.commit(history.begin(), '▶️ Nothing.')).toBe(false)
		expect(history.nextUndo).toBeNull()
	})

	it('forgets the oldest entries past its limit', async () => {
		const notes = memoryNotes({ day: '0' })
		const history = new UndoHistory(Date.now, 2)
		act(history, notes, 'day', '1')
		act(history, notes, 'day', '2')
		act(history, notes, 'day', '3')
		await history.undo(notes.notes)
		await history.undo(notes.notes)
		expect((await history.undo(notes.notes)).kind).toBe('empty')
		expect(notes.contents.get('day')).toBe('1')
	})

	describe('coalescing', () => {
		it('makes one entry of quick edits with the same key', async () => {
			const time = clock()
			const notes = memoryNotes({ day: 'km:: 3' })
			const history = new UndoHistory(time.now)
			for (const km of [4, 5, 6]) {
				time.advance(COALESCE_MS)
				act(history, notes, 'day', `km:: ${km}`, `🎯 ${km} km.`, 'goal')
			}
			expect(history.nextUndo?.message).toBe('🎯 6 km.')
			await history.undo(notes.notes)
			expect(notes.contents.get('day')).toBe('km:: 3')
		})

		it('starts a new entry after a pause', async () => {
			const time = clock()
			const notes = memoryNotes({ day: 'km:: 3' })
			const history = new UndoHistory(time.now)
			act(history, notes, 'day', 'km:: 4', '🎯 4 km.', 'goal')
			time.advance(COALESCE_MS + 1)
			act(history, notes, 'day', 'km:: 5', '🎯 5 km.', 'goal')
			await history.undo(notes.notes)
			expect(notes.contents.get('day')).toBe('km:: 4')
		})

		it('starts a new entry after another action', async () => {
			const notes = memoryNotes({ day: 'km:: 3' })
			const history = new UndoHistory(() => 0)
			act(history, notes, 'day', 'km:: 4', '🎯 4 km.', 'goal')
			act(history, notes, 'day', 'km:: 4\nx', '▶️ x.')
			act(history, notes, 'day', 'km:: 5\nx', '🎯 5 km.', 'goal')
			await history.undo(notes.notes)
			expect(notes.contents.get('day')).toBe('km:: 4\nx')
		})
	})
})

describe('describeEntry', () => {
	it('names the action by its notice lines, task names kept', () => {
		const entry = {
			message: `⏹️ Stopped ${noticeTask('Email')} at 10:42\n▶️ Started ${noticeTask('Chores')} at 10:42\n🌅 Start of day set to 07:05.`,
			key: null,
			at: 0,
			patches: [],
		}
		expect(describeEntry(entry)).toBe(
			`stopped ${noticeTask('Email')} at 10:42, started ${noticeTask('Chores')} at 10:42, start of day set to 07:05`
		)
	})
})
