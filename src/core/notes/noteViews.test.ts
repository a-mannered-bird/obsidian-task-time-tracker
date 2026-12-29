import { describe, expect, it } from 'vitest'
import { REMEMBERED_VIEWS, readNoteViews, rememberView } from './noteViews'

describe('rememberView', () => {
	it('merges the change into the note view and moves the note to the end', () => {
		const views = { 'a.md': { zoom: 60, top: 1000 }, 'b.md': { zoom: 90 } }
		expect(Object.entries(rememberView(views, 'a.md', { top: 2000 }))).toEqual([
			['b.md', { zoom: 90 }],
			['a.md', { zoom: 60, top: 2000 }],
		])
	})

	it('forgets the oldest notes beyond the limit', () => {
		const views = Object.fromEntries(
			Array.from({ length: REMEMBERED_VIEWS }, (_, i) => [`${i}.md`, {}])
		)
		const remembered = rememberView(views, 'new.md', { zoom: 90 })
		expect(Object.keys(remembered)).toHaveLength(REMEMBERED_VIEWS)
		expect(remembered['0.md']).toBeUndefined()
		expect(remembered['new.md']).toEqual({ zoom: 90 })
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
