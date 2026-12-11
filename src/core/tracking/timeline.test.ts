import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import {
	addClock,
	anyBlockBetween,
	clickedTimes,
	clockActions,
	describeClockDeleted,
	describeClockAdded,
	describeClockDuplicated,
	describeClockEdit,
	describeClockMoved,
	dragCopyTimes,
	dragDayMark,
	dragTimes,
	drawnTimes,
	fitRange,
	formatTimelineDay,
	gridLines,
	initialScrollTime,
	layoutBlocks,
	locateClock,
	magnetsFor,
	moveClock,
	moveTargets,
	nudgeTimes,
	readNoteViews,
	rememberView,
	removeClock,
	retimeClock,
	revealPlacement,
	finishClock,
	outsideDayBlocks,
	sameTaskOverlaps,
	snapStepMinutes,
	timelineAxis,
	timelineBlocks,
	REMEMBERED_VIEWS,
	ZOOM_DEFAULT,
	ZOOM_MAX,
	ZOOM_MIN,
	type SnapOptions,
	clocksEdge,
	emptySpaceActions,
} from './timeline'
import { plainNoticeText } from 'core/model/noticeText'

const at = (h: number, m = 0, s = 0) => new Date(2026, 7, 3, h, m, s)
const day = at(0)
const now = at(14)

const note = [
	'- [ ] Deep work #project',
	'      [goal::4h]',
	'      [clock::2026-08-03T09:00:00--2026-08-03T10:30:00]',
	'- [ ] Email',
	'      [goal::<30m]',
	'      [clock::2026-08-03T10:00:00--2026-08-03T10:20:00]',
	'      [clock::2026-08-03T13:00:00]',
	'- [ ] Deep work #focus',
	'      [clock::2026-08-03T10:15:00--2026-08-03T11:00:00]',
].join('\n')

const blocksOf = (content: string) =>
	timelineBlocks(parseTasks(content.split('\n')), now)

const span = (id: string, from: number, to: number) => ({
	id,
	start: at(from),
	end: at(to),
})

const grid: SnapOptions = {
	stepMinutes: 15,
	magnets: [],
	magnetMs: 0,
	free: false,
	now,
}

const minutes = (n: number) => n * 60 * 1000

describe('timelineBlocks', () => {
	it('draws one block per clock line in start order, running ones up to now', () => {
		const blocks = blocksOf(note)
		expect(
			blocks.map((b) => [b.key.taskName, b.start, b.end, b.running])
		).toEqual([
			['Deep work', at(9), at(10, 30), false],
			['Email', at(10), at(10, 20), false],
			['Deep work', at(10, 15), at(11), false],
			['Email', at(13), now, true],
		])
		expect(blocks[3]!.key.end).toBeNull()
	})

	it('keeps the ids of duplicated clock lines apart', () => {
		const blocks = blocksOf(
			[
				'- [ ] Email',
				'      [clock::2026-08-03T10:00:00--2026-08-03T10:20:00]',
				'      [clock::2026-08-03T10:00:00--2026-08-03T10:20:00]',
			].join('\n')
		)
		expect(new Set(blocks.map((b) => b.id)).size).toBe(2)
	})
})

describe('layoutBlocks', () => {
	it('gives back-to-back blocks the full width', () => {
		const layout = layoutBlocks([span('a', 9, 10), span('b', 10, 11)])
		expect(layout.get('a')).toEqual({ column: 0, span: 1, columns: 1 })
		expect(layout.get('b')).toEqual({ column: 0, span: 1, columns: 1 })
	})

	it('puts overlapping blocks side by side, the longer one first on a tie', () => {
		const layout = layoutBlocks([span('short', 9, 10), span('long', 9, 12)])
		expect(layout.get('long')).toEqual({ column: 0, span: 1, columns: 2 })
		expect(layout.get('short')).toEqual({ column: 1, span: 1, columns: 2 })
	})

	it('reuses a column freed earlier in the same group', () => {
		// long 9–12 overlaps a 9–10 then a 10–11: both fit in column 1.
		const layout = layoutBlocks([
			span('long', 9, 12),
			span('first', 9, 10),
			span('second', 10, 11),
		])
		expect(layout.get('second')).toEqual({ column: 1, span: 1, columns: 2 })
	})

	it('widens a block over the columns free for its whole span', () => {
		// a 9–12 | b 9–10 | c 9–10, then d 10–11 lands in column 1 and
		// column 2 stays free from 10 to 11.
		const layout = layoutBlocks([
			span('a', 9, 12),
			span('b', 9, 10),
			span('c', 9, 10),
			span('d', 10, 11),
		])
		expect(layout.get('c')).toEqual({ column: 2, span: 1, columns: 3 })
		expect(layout.get('d')).toEqual({ column: 1, span: 2, columns: 3 })
	})

	it('keeps a block ending before it starts off the one running at its start', () => {
		const layout = layoutBlocks([
			span('before', 8, 10),
			span('across', 9, 12),
			span('reversed', 10, 9),
		])
		expect(layout.get('across')).toEqual({ column: 1, span: 1, columns: 2 })
		expect(layout.get('reversed')).toEqual({ column: 0, span: 1, columns: 2 })
	})

	it('lays out separate groups independently', () => {
		const layout = layoutBlocks([
			span('a', 9, 10),
			span('b', 9, 10),
			span('alone', 11, 12),
		])
		expect(layout.get('alone')).toEqual({ column: 0, span: 1, columns: 1 })
	})
})

describe('sameTaskOverlaps', () => {
	it('flags both clocks of a task that overlap, not other tasks', () => {
		const blocks = blocksOf(note)
		const flagged = sameTaskOverlaps(blocks)
		// Deep work 9:00–10:30 and 10:15–11:00 overlap; Email overlaps Deep
		// work, which is legitimate.
		expect([...flagged].sort()).toEqual([blocks[0]!.id, blocks[2]!.id].sort())
	})
})

describe('formatTimelineDay', () => {
	it('names the weekday, the day, the month and the year', () => {
		expect(formatTimelineDay(at(9))).toBe('Monday 3rd August 2026')
		expect(formatTimelineDay(new Date(2026, 11, 11))).toBe('Friday 11th December 2026')
	})
})

describe('outsideDayBlocks', () => {
	const blocks = blocksOf(note)
	const ids = (flagged: Set<string>) =>
		blocks.filter((block) => flagged.has(block.id)).map((b) => b.key.start)

	it('flags clocks starting before the start of day, those crossing it too', () => {
		// Deep work 10:15–11:00 crosses 10:20; Email 13:00 starts after it.
		expect(ids(outsideDayBlocks(blocks, at(10, 20), null))).toEqual([
			at(9),
			at(10),
			at(10, 15),
		])
	})

	it('flags clocks ending after the end of day, not those ending on it', () => {
		// Email 10:00–10:20 ends on 10:20; both Deep work clocks end after it.
		expect(ids(outsideDayBlocks(blocks, null, at(10, 20)))).toEqual([
			at(9),
			at(10, 15),
			at(13),
		])
	})

	it('flags a running clock started after the end of day', () => {
		expect(ids(outsideDayBlocks(blocks, null, at(12)))).toEqual([at(13)])
	})
})

describe('timelineAxis', () => {
	it('covers the note day when everything lies inside it', () => {
		expect(timelineAxis(day, [at(9), at(17)])).toEqual({
			start: at(0),
			end: at(24),
		})
	})

	it('stretches to whole hours past midnight on both sides', () => {
		expect(timelineAxis(day, [at(-1, 30), at(25, 10)])).toEqual({
			start: at(-1),
			end: at(26),
		})
	})

	it('ignores marks more than a day away', () => {
		expect(timelineAxis(day, [at(-30), at(80)])).toEqual({
			start: at(0),
			end: at(24),
		})
	})
})

describe('initialScrollTime', () => {
	const blocks = blocksOf(note)

	it('opens on now for today', () => {
		expect(initialScrollTime(day, now, at(7), blocks)).toEqual(now)
	})

	it('opens on the start of day, else the first clock, for another day', () => {
		const later = at(24 * 3)
		expect(initialScrollTime(day, later, at(7), blocks)).toEqual(at(7))
		expect(initialScrollTime(day, later, null, blocks)).toEqual(at(9))
		expect(initialScrollTime(day, later, null, [])).toBeNull()
	})
})

describe('fitRange', () => {
	const blocks = blocksOf(note)

	it('fits the start to the end of day when both are recorded', () => {
		expect(fitRange(at(7), at(13), blocks, now)).toEqual({
			start: at(7),
			end: at(13),
		})
	})

	it('stops at the last clock when end of day is still ahead', () => {
		const finished = blocks.filter((block) => !block.running)
		expect(fitRange(at(7), at(23), finished, now)).toEqual({
			start: at(7),
			end: at(11),
		})
		// A running clock is logged up to now.
		expect(fitRange(at(7), at(23), blocks, now)).toEqual({
			start: at(7),
			end: now,
		})
		expect(fitRange(at(7), at(23), [], now)).toEqual({
			start: at(7),
			end: now,
		})
	})

	it('fits the clocks otherwise, a running one up to now', () => {
		expect(fitRange(at(7), null, blocks, now)).toEqual({
			start: at(9),
			end: now,
		})
		expect(fitRange(null, null, [], now)).toBeNull()
	})
})

describe('rememberView', () => {
	it('merges the change into the note view and moves the note to the end', () => {
		const views = { 'a.md': { zoom: 60, top: 1000 }, 'b.md': { zoom: 90 } }
		expect(Object.entries(rememberView(views, 'a.md', { top: 2000 }))).toEqual([
			['b.md', { zoom: 90 }],
			['a.md', { zoom: 60, top: 2000 }],
		])
	})

	it('forgets the oldest notes beyond the limit, keeping the zoom in range', () => {
		const views = Object.fromEntries(
			Array.from({ length: REMEMBERED_VIEWS }, (_, i) => [`${i}.md`, {}])
		)
		const remembered = rememberView(views, 'new.md', { zoom: 5000 })
		expect(Object.keys(remembered)).toHaveLength(REMEMBERED_VIEWS)
		expect(remembered['0.md']).toBeUndefined()
		expect(remembered['new.md']).toEqual({ zoom: ZOOM_MAX })
	})
})

describe('readNoteViews', () => {
	it('keeps the numeric zoom and top of saved data, nothing else', () => {
		expect(
			readNoteViews({
				'a.md': { zoom: 90, top: 1000 },
				'b.md': { zoom: '90', top: Number.NaN },
				'c.md': 90,
			})
		).toEqual({ 'a.md': { zoom: 90, top: 1000 }, 'b.md': {} })
		expect(readNoteViews(undefined)).toEqual({})
	})
})

describe('snapStepMinutes', () => {
	it('gets finer as the zoom grows', () => {
		expect(snapStepMinutes(60)).toBe(15)
		expect(snapStepMinutes(200)).toBe(5)
		expect(snapStepMinutes(600)).toBe(1)
	})
})

describe('gridLines', () => {
	const axis = { start: at(9), end: at(10) }
	const shown = (pxPerHour: number) =>
		gridLines(axis, pxPerHour).map(
			({ at, level, labeled }) =>
				`${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')} ${level}${labeled ? ' labeled' : ''}`
		)

	it('draws only the hours when zoomed out', () => {
		expect(shown(30)).toEqual(['9:00 hour labeled', '10:00 hour labeled'])
	})

	it('adds half hours, then quarters, labeled once a label fits between them', () => {
		expect(shown(60)).toEqual([
			'9:00 hour labeled',
			'9:30 half',
			'10:00 hour labeled',
		])
		expect(shown(100)).toEqual([
			'9:00 hour labeled',
			'9:15 quarter',
			'9:30 half labeled',
			'9:45 quarter',
			'10:00 hour labeled',
		])
	})

	it('goes down to five minutes, labeling the quarters, at the closest zoom', () => {
		const lines = shown(600)
		expect(lines).toHaveLength(13)
		expect(lines.slice(0, 4)).toEqual([
			'9:00 hour labeled',
			'9:05 minor',
			'9:10 minor',
			'9:15 quarter labeled',
		])
	})
})

describe('anyBlockBetween', () => {
	const blocks = [{ start: at(9), end: at(10) }]

	it('finds a block reaching into the range', () => {
		expect(anyBlockBetween(blocks, at(9, 30), at(11))).toBe(true)
	})

	it('tells a range clear of blocks', () => {
		expect(anyBlockBetween(blocks, at(10, 30), at(12))).toBe(false)
	})

	it('sees a clock ending before it starts at its start', () => {
		const reversed = [{ start: at(11), end: at(10) }]
		expect(anyBlockBetween(reversed, at(10, 30), at(12))).toBe(true)
	})
})

describe('dragTimes', () => {
	const clock = { start: at(9, 0, 20), end: at(10, 30, 40) }

	it('snaps a dragged end to the grid and keeps the start seconds', () => {
		expect(dragTimes(clock, 'end', minutes(22), grid)).toEqual({
			start: at(9, 0, 20),
			end: at(11),
		})
	})

	it('moves the whole block by a grid step, keeping the duration to the second', () => {
		// 9:00:20 + 7 min lands closest to 9:00, so the whole block shifts by
		// -20 s: the start lands on the grid and the end keeps its offset.
		expect(dragTimes(clock, 'move', minutes(7), grid)).toEqual({
			start: at(9),
			end: at(10, 30, 20),
		})
		expect(dragTimes(clock, 'move', minutes(10), grid)).toEqual({
			start: at(9, 15),
			end: at(10, 45, 20),
		})
	})

	it('sticks an edge to a magnet before the grid', () => {
		const options = { ...grid, magnets: [at(10, 37, 12)], magnetMs: minutes(5) }
		expect(dragTimes(clock, 'end', minutes(9), options)).toEqual({
			start: at(9, 0, 20),
			end: at(10, 37, 12),
		})
	})

	it('moves a block so that its end meets a magnet', () => {
		const options = { ...grid, magnets: [at(11, 2)], magnetMs: minutes(5) }
		const moved = dragTimes(clock, 'move', minutes(30), options)
		expect(moved.end).toEqual(at(11, 2))
		expect(moved.start).toEqual(at(9, 31, 40))
	})

	it('moves by whole minutes without grid or magnets when free', () => {
		const options = {
			...grid,
			free: true,
			magnets: [at(9, 5)],
			magnetMs: minutes(5),
		}
		expect(dragTimes(clock, 'start', minutes(3), options)).toEqual({
			start: at(9, 3),
			end: at(10, 30, 40),
		})
	})

	it('never shrinks a block below one step', () => {
		expect(dragTimes(clock, 'end', -minutes(120), grid)).toEqual({
			start: at(9, 0, 20),
			end: at(9, 15, 20),
		})
		expect(dragTimes(clock, 'start', minutes(120), grid)).toEqual({
			start: at(10, 15, 40),
			end: at(10, 30, 40),
		})
	})

	it('finishes a running clock moved earlier, keeping its duration so far', () => {
		// Running since 13:00 at 14:00: an hour, now ending 30 min earlier.
		const running = { start: at(13), end: null }
		expect(dragTimes(running, 'move', -minutes(30), grid)).toEqual({
			start: at(12, 30),
			end: at(13, 30),
		})
	})

	it('finishes a running clock at its dragged end', () => {
		const running = { start: at(13), end: null }
		expect(dragTimes(running, 'end', -minutes(20), grid)).toEqual({
			start: at(13),
			end: at(13, 45),
		})
	})

	it('finishes a running clock past now, to plan time ahead', () => {
		const running = { start: at(13), end: null }
		expect(dragTimes(running, 'move', minutes(30), grid)).toEqual({
			start: at(13, 30),
			end: at(14, 30),
		})
		expect(dragTimes(running, 'end', minutes(50), grid)).toEqual({
			start: at(13),
			end: at(14, 45),
		})
	})

	it('leaves a running clock running when its end lands at now', () => {
		const running = { start: at(13), end: null }
		// 14:05 snaps back to 14:00, now.
		expect(dragTimes(running, 'end', minutes(5), grid)).toEqual(running)
	})

	it('keeps a running clock running and its start before now', () => {
		const running = { start: at(13), end: null }
		expect(dragTimes(running, 'start', -minutes(30), grid)).toEqual({
			start: at(12, 30),
			end: null,
		})
		expect(dragTimes(running, 'start', minutes(120), grid)).toEqual({
			start: at(13, 45),
			end: null,
		})
	})
})

describe('dragCopyTimes', () => {
	it('snaps the copy although Alt is held', () => {
		const clock = { start: at(9), end: at(10) }
		expect(dragCopyTimes(clock, minutes(64), { ...grid, free: true })).toEqual({
			start: at(10),
			end: at(11),
		})
	})

	it('copies a running clock as a finished one, even where it stands', () => {
		const running = { start: at(13), end: null }
		expect(dragCopyTimes(running, 0, grid)).toEqual({
			start: at(13),
			end: now,
		})
	})
})

describe('dragDayMark', () => {
	const open = { min: null, max: null }

	it('snaps a dragged line like a clock edge, magnet first', () => {
		expect(dragDayMark(at(7, 4), minutes(20), open, grid)).toEqual(at(7, 30))
		const options = { ...grid, magnets: [at(7, 22)], magnetMs: minutes(5) }
		expect(dragDayMark(at(7, 4), minutes(20), open, options)).toEqual(at(7, 22))
	})

	it('holds the line within its bounds', () => {
		const bounds = { min: at(8), max: at(22) }
		// The start of day dragged past the 22:00 end of day stops there.
		expect(dragDayMark(at(21), minutes(120), bounds, grid)).toEqual(at(22))
		// The end of day dragged before the 08:00 floor stops there.
		expect(dragDayMark(at(9), minutes(-120), bounds, grid)).toEqual(at(8))
	})
})

describe('magnetsFor', () => {
	it('offers the other blocks edges and the given times', () => {
		const blocks = blocksOf(note)
		const magnets = magnetsFor(blocks, blocks[0]!.id, [at(7), null])
		expect(magnets).toContainEqual(at(10, 20))
		expect(magnets).toContainEqual(at(7))
		expect(magnets).not.toContainEqual(at(10, 30))
	})
})

describe('nudgeTimes', () => {
	const clock = { start: at(9, 7), end: at(10, 30) }

	it('moves to the next grid line in each direction', () => {
		expect(nudgeTimes(clock, 'move', 1, 15, now)).toEqual({
			start: at(9, 15),
			end: at(10, 38),
		})
		expect(nudgeTimes(clock, 'move', -1, 15, now)).toEqual({
			start: at(9),
			end: at(10, 23),
		})
	})

	it('steps a whole step from a time already on the grid', () => {
		expect(nudgeTimes(clock, 'end', 1, 15, now)).toEqual({
			start: at(9, 7),
			end: at(10, 45),
		})
		expect(nudgeTimes(clock, 'start', -1, 5, now)).toEqual({
			start: at(9, 5),
			end: at(10, 30),
		})
	})

	it('applies the drag limits', () => {
		const short = { start: at(9), end: at(9, 15) }
		expect(nudgeTimes(short, 'end', -1, 15, now)).toEqual(short)
	})

	it('finishes a running clock moved either way', () => {
		const running = { start: at(13), end: null }
		expect(nudgeTimes(running, 'move', -1, 15, now)).toEqual({
			start: at(12, 45),
			end: at(13, 45),
		})
		expect(nudgeTimes(running, 'move', 1, 15, now)).toEqual({
			start: at(13, 15),
			end: at(14, 15),
		})
		expect(nudgeTimes(running, 'end', -1, 15, now)).toEqual({
			start: at(13),
			end: at(13, 45),
		})
	})
})

describe('retimeClock', () => {
	it('rewrites only the matching clock line, keeping its indent', () => {
		const result = retimeClock(
			note,
			{ taskName: 'Deep work', start: at(10, 15), end: at(11) },
			{ start: at(10, 30), end: at(11) }
		)
		expect(result).toBe(
			note.replace(
				'[clock::2026-08-03T10:15:00--2026-08-03T11:00:00]',
				'[clock::2026-08-03T10:30:00--2026-08-03T11:00:00]'
			)
		)
	})

	it('keeps a running clock open', () => {
		const result = retimeClock(
			note,
			{ taskName: 'Email', start: at(13), end: null },
			{ start: at(12, 45), end: null }
		)
		expect(result?.split('\n')[6]).toBe('      [clock::2026-08-03T12:45:00]')
	})

	it('finds nothing when the clock changed elsewhere', () => {
		expect(
			retimeClock(
				note,
				{ taskName: 'Email', start: at(10), end: at(10, 25) },
				{ start: at(10), end: at(10, 30) }
			)
		).toBeNull()
	})
})

describe('finishClock', () => {
	it('ends the running clock and ticks its task', () => {
		const lines = finishClock(
			note,
			{ taskName: 'Email', start: at(13), end: null },
			at(13, 30)
		)?.split('\n')
		expect(lines?.slice(3, 7)).toEqual([
			'- [x] Email',
			'      [goal::<30m]',
			'      [clock::2026-08-03T10:00:00--2026-08-03T10:20:00]',
			'      [clock::2026-08-03T13:00:00--2026-08-03T13:30:00]',
		])
	})

	it('finds nothing when the clock changed elsewhere', () => {
		expect(
			finishClock(
				note,
				{ taskName: 'Email', start: at(12), end: null },
				at(13, 30)
			)
		).toBeNull()
	})
})

describe('describeClockEdit', () => {
	it('shows the times before and after', () => {
		expect(
			plainNoticeText(
				describeClockEdit(
					'Deep work',
					{ start: at(9), end: at(10, 30) },
					{ start: at(9, 15), end: at(10, 30) }
				)
			)
		).toBe('✏️ "Deep work" 09:00–10:30 → 09:15–10:30')
		expect(
			plainNoticeText(
				describeClockEdit(
					'Email',
					{ start: at(13), end: null },
					{ start: at(12, 45), end: null }
				)
			)
		).toBe('✏️ "Email" 13:00–now → 12:45–now')
	})
})

const until = at(24)

describe('drawnTimes', () => {
	it('snaps both ends, whichever way the drag goes', () => {
		const clock = { start: at(9), end: at(10, 15) }
		expect(drawnTimes(at(9, 7), at(10, 20), grid, until)).toEqual(clock)
		expect(drawnTimes(at(10, 20), at(9, 7), grid, until)).toEqual(clock)
	})

	it('makes a barely moved drag one step long', () => {
		expect(drawnTimes(at(9, 5), at(9, 6), grid, until)).toEqual({
			start: at(9),
			end: at(9, 15),
		})
	})

	it('reaches past now, to plan time ahead', () => {
		// now is 14:00.
		expect(drawnTimes(at(13, 30), at(15), grid, until)).toEqual({
			start: at(13, 30),
			end: at(15),
		})
		expect(drawnTimes(at(14, 30), at(15), grid, until)).toEqual({
			start: at(14, 30),
			end: at(15),
		})
	})

	it('stops at the end of the timeline, and draws nothing starting there', () => {
		expect(drawnTimes(at(23, 30), at(24, 30), grid, until)).toEqual({
			start: at(23, 30),
			end: at(24),
		})
		expect(drawnTimes(at(24), at(24, 30), grid, until)).toBeNull()
	})
})

describe('clickedTimes', () => {
	it('starts on the grid line above the click and lasts half an hour', () => {
		expect(clickedTimes(at(9, 14), grid, until)).toEqual({
			start: at(9),
			end: at(9, 30),
		})
	})

	it('starts on a magnet within reach, to follow a clock', () => {
		const options = { ...grid, magnets: [at(9, 20)], magnetMs: minutes(5) }
		expect(clickedTimes(at(9, 22), options, until)).toEqual({
			start: at(9, 20),
			end: at(9, 50),
		})
	})

	it('starts on the minute clicked when snapping is off', () => {
		expect(clickedTimes(at(9, 7, 40), { ...grid, free: true }, until)).toEqual({
			start: at(9, 7),
			end: at(9, 37),
		})
	})

	it('reaches past now, to plan time ahead', () => {
		// now is 14:00.
		expect(clickedTimes(at(13, 50), grid, until)).toEqual({
			start: at(13, 45),
			end: at(14, 15),
		})
		expect(clickedTimes(at(14, 5), grid, until)).toEqual({
			start: at(14),
			end: at(14, 30),
		})
	})

	it('stops at the end of the timeline', () => {
		expect(clickedTimes(at(23, 50), grid, until)).toEqual({
			start: at(23, 45),
			end: at(24),
		})
	})
})

describe('addClock', () => {
	const times = { start: at(11), end: at(11, 30) }

	it('places the clock among the clocks of the task, in time order', () => {
		expect(addClock(note, { name: 'Email', tags: [] }, times)).toBe(
			[
				'- [ ] Deep work #project',
				'      [goal::4h]',
				'      [clock::2026-08-03T09:00:00--2026-08-03T10:30:00]',
				'- [ ] Email',
				'      [goal::<30m]',
				'      [clock::2026-08-03T10:00:00--2026-08-03T10:20:00]',
				'      [clock::2026-08-03T11:00:00--2026-08-03T11:30:00]',
				'      [clock::2026-08-03T13:00:00]',
				'- [ ] Deep work #focus',
				'      [clock::2026-08-03T10:15:00--2026-08-03T11:00:00]',
			].join('\n')
		)
	})

	it('keeps a copy of a clock of the same task, to be resized next', () => {
		expect(
			addClock(
				note,
				{ name: 'Email', tags: [] },
				{ start: at(10), end: at(10, 20) }
			)
		).toBe(
			[
				'- [ ] Deep work #project',
				'      [goal::4h]',
				'      [clock::2026-08-03T09:00:00--2026-08-03T10:30:00]',
				'- [ ] Email',
				'      [goal::<30m]',
				'      [clock::2026-08-03T10:00:00--2026-08-03T10:20:00]',
				'      [clock::2026-08-03T10:00:00--2026-08-03T10:20:00]',
				'      [clock::2026-08-03T13:00:00]',
				'- [ ] Deep work #focus',
				'      [clock::2026-08-03T10:15:00--2026-08-03T11:00:00]',
			].join('\n')
		)
	})

	it('adds a missing task after the last one, with its tags and goal targets', () => {
		const [earlier] = parseTasks(['- [ ] Review', '  [goal::PRs 2/3]'])
		expect(
			addClock(
				note,
				{ name: 'Review', tags: ['#team'], goals: earlier!.goals },
				times
			)
		).toBe(
			`${note}\n- [ ] Review #team\n      [goal::PRs /3]\n      [clock::2026-08-03T11:00:00--2026-08-03T11:30:00]`
		)
	})
})

describe('removeClock', () => {
	it('removes the clock line and keeps a task that has other clocks', () => {
		expect(
			removeClock(note, { taskName: 'Email', start: at(10), end: at(10, 20) })
		).toBe(
			note.replace(
				'\n      [clock::2026-08-03T10:00:00--2026-08-03T10:20:00]',
				''
			)
		)
	})

	it('keeps an emptied task line', () => {
		const result = removeClock(note, {
			taskName: 'Deep work',
			start: at(10, 15),
			end: at(11),
		})
		expect(result?.split('\n').at(-1)).toBe('- [ ] Deep work #focus')
	})

	it('finds nothing when the clock changed elsewhere', () => {
		expect(
			removeClock(note, { taskName: 'Email', start: at(10), end: at(10, 25) })
		).toBeNull()
	})
})

describe('moveClock', () => {
	it('moves the clock among the target clocks in time order, keeping its times', () => {
		expect(
			moveClock(
				note,
				{ taskName: 'Deep work', start: at(10, 15), end: at(11) },
				{ name: 'Email', tags: [] }
			)?.split('\n')
		).toEqual([
			'- [ ] Deep work #project',
			'      [goal::4h]',
			'      [clock::2026-08-03T09:00:00--2026-08-03T10:30:00]',
			'- [ ] Email',
			'      [goal::<30m]',
			'      [clock::2026-08-03T10:00:00--2026-08-03T10:20:00]',
			'      [clock::2026-08-03T10:15:00--2026-08-03T11:00:00]',
			'      [clock::2026-08-03T13:00:00]',
			'- [ ] Deep work #focus',
		])
	})

	it('moves a running clock and adds a missing target with its tags', () => {
		expect(
			moveClock(
				note,
				{ taskName: 'Email', start: at(13), end: null },
				{ name: 'Review', tags: ['#team'] }
			)?.split('\n')
		).toEqual([
			'- [ ] Deep work #project',
			'      [goal::4h]',
			'      [clock::2026-08-03T09:00:00--2026-08-03T10:30:00]',
			'- [ ] Email',
			'      [goal::<30m]',
			'      [clock::2026-08-03T10:00:00--2026-08-03T10:20:00]',
			'- [ ] Deep work #focus',
			'      [clock::2026-08-03T10:15:00--2026-08-03T11:00:00]',
			'- [ ] Review #team',
			'      [clock::2026-08-03T13:00:00]',
		])
	})

	it('refuses to make a running task run a second clock', () => {
		const running = `${note}\n      [clock::2026-08-03T14:00:00]`
		expect(
			moveClock(
				running,
				{ taskName: 'Email', start: at(13), end: null },
				{ name: 'Deep work', tags: [] }
			)
		).toBeNull()
	})

	it('finds nothing when the clock changed elsewhere, or the target is its own task', () => {
		expect(
			moveClock(
				note,
				{ taskName: 'Email', start: at(10), end: at(10, 25) },
				{ name: 'Deep work', tags: [] }
			)
		).toBeNull()
		expect(
			moveClock(
				note,
				{ taskName: 'Email', start: at(10), end: at(10, 20) },
				{ name: 'Email', tags: [] }
			)
		).toBeNull()
	})
})

describe('moveTargets', () => {
	const tasks = parseTasks(note.split('\n'))
	const names = (key: Parameters<typeof moveTargets>[0]) =>
		moveTargets(key, tasks).map((task) => task.name)

	it('offers every other task for a finished clock', () => {
		expect(
			names({ taskName: 'Deep work', start: at(9), end: at(10, 30) })
		).toEqual(['Email'])
	})

	it('leaves out running tasks for a running clock', () => {
		const withRunning = parseTasks(
			`${note}\n- [ ] Call\n      [clock::2026-08-03T13:30:00]\n- [ ] Review`.split(
				'\n'
			)
		)
		expect(
			moveTargets(
				{ taskName: 'Email', start: at(13), end: null },
				withRunning
			).map((task) => task.name)
		).toEqual(['Deep work', 'Deep work', 'Review'])
	})
})

describe('describeClockMoved', () => {
	it('names the moved clock, then its new task', () => {
		expect(
			plainNoticeText(
				describeClockMoved(
					{ taskName: 'Deep work', start: at(9), end: at(10, 30) },
					'Email'
				)
			)
		).toBe('⤴️ Moved "Deep work" 09:00–10:30 to "Email"')
	})
})

describe('describeClockAdded', () => {
	it('names the task and the times', () => {
		expect(
			plainNoticeText(
				describeClockAdded('Deep work', { start: at(9), end: at(10, 30) })
			)
		).toBe('➕ Added "Deep work" 09:00–10:30')
	})
})

describe('clockActions', () => {
	const blocks = blocksOf(note)
	const actionsAt = (taskName: string, start: Date) => {
		const block = blocks.find(
			(b) =>
				b.key.taskName === taskName && b.start.valueOf() === start.valueOf()
		)
		return block && clockActions(block, blocks)
	}

	it('lets the end of the task latest clock go when none of its clocks runs', () => {
		expect(actionsAt('Deep work', at(10, 15))).toEqual([
			'open',
			'reopen',
			'duplicate',
			'move',
			'delete',
		])
	})

	it('keeps the end of an earlier clock, and of any clock while one runs', () => {
		// Deep work clocks again at 10:15.
		expect(actionsAt('Deep work', at(9))).toEqual([
			'open',
			'duplicate',
			'move',
			'delete',
		])
		// Email runs since 13:00.
		expect(actionsAt('Email', at(10))).toEqual([
			'open',
			'duplicate',
			'move',
			'delete',
		])
	})

	it('duplicates a running clock too, but never reopens it', () => {
		expect(actionsAt('Email', at(13))).toEqual([
			'open',
			'duplicate',
			'move',
			'delete',
		])
	})
})

describe('describeClockDuplicated', () => {
	const source = { taskName: 'Deep work', start: at(9), end: at(10, 30) }

	it('names the copied clock, then the task it went to', () => {
		expect(
			plainNoticeText(
				describeClockDuplicated(source, 'Email', {
					start: at(9),
					end: at(10, 30),
				})
			)
		).toBe('➕ Duplicated "Deep work" 09:00–10:30 as "Email"')
	})

	it('adds the times of a copy dropped elsewhere', () => {
		expect(
			plainNoticeText(
				describeClockDuplicated(source, 'Email', {
					start: at(11),
					end: at(12, 30),
				})
			)
		).toBe('➕ Duplicated "Deep work" 09:00–10:30 as "Email" 11:00–12:30')
	})
})

describe('describeClockDeleted', () => {
	it('names the task and the times, now for a running clock', () => {
		expect(
			plainNoticeText(
				describeClockDeleted('Email', { start: at(13), end: null })
			)
		).toBe('🗑️ Deleted "Email" 13:00–now')
	})
})

describe('locateClock', () => {
	const locate = (
		content: string,
		name: string,
		start: Date,
		lineIndex: number
	) =>
		locateClock(
			day,
			parseTasks(content.split('\n')),
			{ name, start, lineIndex },
			now
		)

	it('finds the block by task and start, also after its line moved', () => {
		const blockId = `Email|${at(10).valueOf()}`
		expect(locate(note, 'Email', at(10), 5)).toEqual({ blockId, lineIndex: 5 })
		// Pointed at where it was: the line it is on now comes back.
		expect(locate(note, 'Email', at(10), 1)).toEqual({ blockId, lineIndex: 5 })
	})

	it('tells duplicated lines apart by their line', () => {
		const twice = [
			'- [ ] Email',
			'      [clock::2026-08-03T10:00:00--2026-08-03T10:20:00]',
			'      [clock::2026-08-03T10:00:00--2026-08-03T11:00:00]',
		].join('\n')
		expect(locate(twice, 'Email', at(10), 2)).toEqual({
			blockId: `Email|${at(10).valueOf()}#1`,
			lineIndex: 2,
		})
	})

	it('says when the clock is no longer there', () => {
		expect(locate(note, 'Email', at(11), 5)).toBe('gone')
	})

	it('finds a clock on the day whose end is mistyped to long before', () => {
		const reversed = [
			'- [ ] Email',
			'      [clock::2026-08-03T10:00:00--2026-07-03T11:00:00]',
		].join('\n')
		expect(locate(reversed, 'Email', at(10), 1)).toEqual({
			blockId: `Email|${at(10).valueOf()}`,
			lineIndex: 1,
		})
	})

	it('says when the clock lies beyond what the timeline stretches to', () => {
		const mistyped = [
			'- [ ] Email',
			'      [clock::2026-07-03T10:00:00--2026-07-03T11:00:00]',
		].join('\n')
		expect(locate(mistyped, 'Email', new Date(2026, 6, 3, 10), 1)).toBe(
			'off-timeline'
		)
	})
})

describe('revealPlacement', () => {
	const axis = { start: day, end: at(24) }
	const place = (start: Date, end: Date) =>
		revealPlacement({ start, end }, axis, 600)

	it('centres a block at the default zoom', () => {
		// 2 h at 60 px is 120 px: (600 - 120) / 2 = 240 px, 4 h, above it.
		expect(place(at(10), at(12))).toEqual({ zoom: ZOOM_DEFAULT, top: at(6) })
	})

	it('zooms out until a long block fits', () => {
		// 80% of 600 px over 12 h is 40 px per hour; 60 px above is 1.5 h.
		expect(place(at(6), at(18))).toEqual({ zoom: 40, top: at(4, 30) })
	})

	it('centres a block that only fits at the minimum zoom', () => {
		// 18 h at 30 px is 540 px: 30 px, 1 h, on each side.
		expect(place(at(3), at(21))).toEqual({ zoom: ZOOM_MIN, top: at(2) })
	})

	it('shows a block too long for any zoom from its start', () => {
		// 21 h overflows the 600 px: 60 px, 2 h, stay above it.
		expect(place(at(3), at(24))).toEqual({ zoom: ZOOM_MIN, top: at(1) })
	})

	it('zooms in until a short block is readable', () => {
		// A quarter of an hour reaches 48 px at 192 px per hour.
		expect(place(at(10), at(10, 15)).zoom).toBe(192)
	})

	it('centres a block ending before it starts on its start', () => {
		// The closest zoom, 576 px per hour: half of the 600 px is 31m 15s.
		expect(place(at(10), at(7))).toEqual({
			zoom: 576,
			top: new Date(at(10).valueOf() - (31 * 60 + 15) * 1000),
		})
	})

	it('only counts the part of a block on the axis', () => {
		// Left running for days: 2 h of it are drawn.
		expect(place(at(22), at(80))).toEqual({
			zoom: ZOOM_DEFAULT,
			top: at(18),
		})
	})
})

describe('clocksEdge', () => {
	const at = (h: number) => new Date(2026, 7, 3, h)
	const blocks = [
		{ start: at(9), end: at(10) },
		{ start: at(7), end: at(8) },
		{ start: at(20), end: at(22) },
	]

	it("finds the day's first start and last end", () => {
		expect(clocksEdge(blocks, 'start')).toEqual(at(7))
		expect(clocksEdge(blocks, 'end')).toEqual(at(22))
		expect(clocksEdge([], 'end')).toBeNull()
	})
})

describe('emptySpaceActions', () => {
	const open = { min: null, max: null }
	const labels = (actions: ReturnType<typeof emptySpaceActions>) =>
		actions.map((action) => action.label)

	it('offers a clock, the start and the end of day at the time clicked', () => {
		const actions = emptySpaceActions(at(9, 14), grid, until, {
			start: { recorded: null, bounds: open },
			end: { recorded: null, bounds: open },
		})
		expect(labels(actions)).toEqual([
			'Add a clock at 09:00',
			'Start the day at 09:00',
			'End the day at 09:00',
		])
		expect(actions[0]).toMatchObject({
			kind: 'clock',
			times: { start: at(9), end: at(9, 30) },
		})
	})

	it('leaves out a start after the end of day, an end before its floor, and a mark already there', () => {
		// The start may not pass the end of day at 08:00; the end may not
		// come before the last clock, ending at 10:00.
		expect(
			labels(
				emptySpaceActions(at(9, 14), grid, until, {
					start: { recorded: null, bounds: { min: null, max: at(8) } },
					end: { recorded: at(8), bounds: { min: at(10), max: null } },
				})
			)
		).toEqual(['Add a clock at 09:00'])
		expect(
			labels(
				emptySpaceActions(at(9, 14), grid, until, {
					start: { recorded: at(9), bounds: open },
					end: { recorded: null, bounds: open },
				})
			)
		).toEqual(['Add a clock at 09:00', 'End the day at 09:00'])
	})
})
