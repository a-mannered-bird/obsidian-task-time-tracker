import { describe, expect, it } from 'vitest'
import {
	COALESCE_MS,
	describeEntry,
	describeOtherNote,
	describeRefused,
	entryPaths,
	historyTooltip,
	UndoHistory,
	type HistoryTargets,
} from './history'
import { NOTICE_ICON, noticeTask } from 'core/model/noticeText'
import type { NoteText } from 'core/notes/noteRewrite'
import {
	describePlannedBound,
	withPlannedBound,
	type BoundMark,
	type PlannedBound,
} from 'core/plan/plannedBounds'

/** Notes in memory, by path; `busy` makes every write of a path fail. */
function memoryNotes(initial: Record<string, string>) {
	const contents = new Map(Object.entries(initial))
	const busy = new Set<string>()
	const settings: { bounds: PlannedBound[] } = { bounds: [] }
	const notes: HistoryTargets = {
		io: (path) => {
			if (!contents.has(path)) return null
			const io: NoteText = {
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
		readPlannedBounds: () => settings.bounds,
		writePlannedBounds: (bounds) => {
			settings.bounds = bounds
			return Promise.resolve()
		},
	}
	return { notes, contents, busy, settings }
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

	it('ignores a second press while the first one still writes', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		act(history, notes, 'day', 'a\nb')
		act(history, notes, 'day', 'a\nb\nc')

		const first = history.undo(notes.notes)
		expect((await history.undo(notes.notes)).kind).toBe('running')
		expect((await first).kind).toBe('done')
		// Only the newest action was undone, and only once.
		expect(notes.contents.get('day')).toBe('a\nb')
	})

	it('refuses an entry whose note is edited between the check and the write', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		act(history, notes, 'day', 'a\nb')
		const io = notes.notes.io('day')
		let reads = 0
		const racing: HistoryTargets = {
			...notes.notes,
			io: () =>
				io && {
					read: async () => {
						const content = await io.read()
						// A sync lands right after the check read the note.
						if (++reads === 1) notes.contents.set('day', 'a\nB')
						return content
					},
					replace: (expected, next) => io.replace(expected, next),
				},
		}
		expect((await history.undo(racing)).kind).toBe('refused')
		expect(notes.contents.get('day')).toBe('a\nB')
	})

	it('tells its listeners when an entry is added or undone, until they leave', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		let calls = 0
		const leave = history.onChange(() => calls++)
		act(history, notes, 'day', 'a\nb')
		await history.undo(notes.notes)
		expect(calls).toBe(2)
		leave()
		await history.redo(notes.notes)
		expect(calls).toBe(2)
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

describe('planned starts and ends of day in the history', () => {
	const day = { date: new Date(2026, 11, 17), dayStart: null, dayEnd: null }
	const NINE_PM = {
		day: '2026-12-17',
		mark: 'end' as const,
		minutes: 1260,
		noteMinutes: null,
	}
	const TEN_PM = { ...NINE_PM, minutes: 1320 }

	/** Set the day's end in the Plan tab, or take it back (null). */
	function plan(
		history: UndoHistory,
		{ settings }: ReturnType<typeof memoryNotes>,
		minutes: number | null,
		key: string | null = null,
		mark: BoundMark = 'end'
	) {
		const edit = history.begin(key)
		const after = withPlannedBound(
			settings.bounds,
			day,
			mark,
			minutes,
			day.date
		)
		edit.recordPlannedBound('day', day.date, mark, settings.bounds, after)
		settings.bounds = after
		return history.commit(edit, describePlannedBound(mark, minutes))
	}

	it('are undone and redone in the order of the edits around them', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		act(history, notes, 'day', 'a\nb')
		plan(history, notes, 1260)
		act(history, notes, 'day', 'a\nb\nc')
		plan(history, notes, 1320)
		plan(history, notes, null)

		await history.undo(notes.notes)
		expect(notes.settings.bounds).toEqual([TEN_PM])
		await history.undo(notes.notes)
		expect(notes.settings.bounds).toEqual([NINE_PM])
		expect(notes.contents.get('day')).toBe('a\nb\nc')
		await history.undo(notes.notes)
		expect(notes.contents.get('day')).toBe('a\nb')
		await history.undo(notes.notes)
		expect(notes.settings.bounds).toEqual([])
		expect(notes.contents.get('day')).toBe('a\nb')

		await history.redo(notes.notes)
		expect(notes.settings.bounds).toEqual([NINE_PM])
	})

	it('make one entry of quick changes with the same key', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory(() => 0)
		plan(history, notes, 1260, 'end')
		plan(history, notes, 1320, 'end')
		await history.undo(notes.notes)
		expect(notes.settings.bounds).toEqual([])
		await history.redo(notes.notes)
		expect(notes.settings.bounds).toEqual([TEN_PM])
	})

	it('keep the start and the end of a day apart', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		plan(history, notes, 1260)
		plan(history, notes, 480, null, 'start')
		// The end taken back since: the start is undone all the same.
		notes.settings.bounds = notes.settings.bounds.filter(
			({ mark }) => mark === 'start'
		)
		const outcome = await history.undo(notes.notes)
		expect(outcome.kind).toBe('done')
		expect(notes.settings.bounds).toEqual([])
	})

	it('are refused, and left alone, once changed on another device', async () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		plan(history, notes, 1260)
		notes.settings.bounds = [TEN_PM]
		const outcome = await history.undo(notes.notes)
		expect(outcome.kind).toBe('refused')
		expect(notes.settings.bounds).toEqual([TEN_PM])
		expect(history.nextUndo).toBeNull()
		if (outcome.kind === 'refused')
			expect(describeRefused(outcome.entry, 'reverse')).toBe(
				`${NOTICE_ICON.warning} Couldn't undo: end of day planned at 21:00. The planned end of day was changed since, so it's been removed from the history.`
			)
	})

	it('make no entry when the end stays the same', () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		plan(history, notes, 1260)
		expect(plan(history, notes, 1260)).toBe(false)
	})

	it('name the note of their day', () => {
		const notes = memoryNotes({ day: 'a' })
		const history = new UndoHistory()
		plan(history, notes, 1260)
		history.renamed('day', 'moved')
		expect(history.nextUndo && entryPaths(history.nextUndo)).toEqual(['moved'])
	})
})

describe('describeEntry', () => {
	it('names the action by its notice lines, task names kept', () => {
		const entry = {
			message: `${NOTICE_ICON.stop} Stopped ${noticeTask('Email')} at 10:42\n${NOTICE_ICON.start} Started ${noticeTask('Chores')} at 10:42\n${NOTICE_ICON.dayStart} Start of day set to 07:05.`,
			key: null,
			at: 0,
			patches: [],
			plannedBounds: [],
		}
		expect(describeEntry(entry)).toBe(
			`stopped ${noticeTask('Email')} at 10:42, started ${noticeTask('Chores')} at 10:42, start of day set to 07:05`
		)
	})
})

describe('historyTooltip', () => {
	it('marks the task names of the entry bold', () => {
		const entry = {
			message: `${NOTICE_ICON.stop} Stopped ${noticeTask('Email')}.`,
			key: null,
			at: 0,
			patches: [],
			plannedBounds: [],
		}
		expect(historyTooltip('Undo', entry)).toEqual([
			{ text: 'Undo: ' },
			{ text: 'stopped ', strong: false },
			{ text: '"Email"', strong: true },
		])
	})
})

describe('entryPaths', () => {
	it('lists each note once, in the order the action first wrote it', () => {
		const edit = new UndoHistory().begin()
		edit.record('today', 'a', 'a\nb')
		edit.record('yesterday', 'x', 'x\ny')
		edit.record('today', 'a\nb', 'a\nb\nc')
		const entry = {
			message: '⏹️ Stopped.',
			key: null,
			at: 0,
			patches: edit.patches,
			plannedBounds: edit.plannedBounds,
		}
		expect(entryPaths(entry)).toEqual(['today', 'yesterday'])
	})
})

describe('describeOtherNote', () => {
	const today = new Date(2026, 7, 16, 13, 0)

	it('names close days by their name and older ones by their date', () => {
		expect(describeOtherNote(new Date(2026, 7, 16), today)).toBe(
			"In today's note"
		)
		expect(describeOtherNote(new Date(2026, 7, 15), today)).toBe(
			"In yesterday's note"
		)
		expect(describeOtherNote(new Date(2026, 7, 12), today)).toBe(
			"In Wednesday's note"
		)
		expect(describeOtherNote(new Date(2026, 6, 1), today)).toBe(
			'In the note of July 1, 2026'
		)
	})
})
