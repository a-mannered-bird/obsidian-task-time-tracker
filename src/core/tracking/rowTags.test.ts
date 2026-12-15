import { describe, expect, it } from 'vitest'
import { parseTasks } from 'core/model/parser'
import { setNoteTaskTags, tagSlot, tagSuggestions } from './rowTags'

const NOTE_DAY = new Date(2026, 7, 2)

const mappings = [
	{ tag: '#project', icon: 'lucide-star' },
	{ tag: '#health', icon: 'lucide-footprints', color: 'var(--color-green)' },
	{ tag: '#sport', icon: 'lucide-footprints' },
	{ tag: '#later', color: 'var(--color-red)' },
]
const available = () => true

describe('tagSlot', () => {
	it("shows one icon, the first tag's having one, badged with the other tags", () => {
		expect(
			tagSlot(['#admin', '#health', '#project'], mappings, available)
		).toEqual({
			icon: 'lucide-footprints',
			color: 'var(--color-green)',
			badge: 2,
			tagged: true,
			label: '#admin #health #project',
		})
	})

	it("colors the icon from the first tag with a color, not the icon's", () => {
		expect(
			tagSlot(['#project', '#later', '#health'], mappings, available)
		).toMatchObject({ icon: 'lucide-star', color: 'var(--color-red)' })
	})

	it('has no badge when no tag has an icon: the hash icon stands for them', () => {
		expect(tagSlot(['#later', '#admin'], mappings, available)).toMatchObject({
			icon: null,
			color: 'var(--color-red)',
			badge: 0,
			tagged: true,
		})
	})

	it('treats an icon this device lacks as none', () => {
		expect(tagSlot(['#project'], mappings, () => false)).toMatchObject({
			icon: null,
			badge: 0,
		})
	})

	it('offers to add tags when the task has none', () => {
		expect(tagSlot([], mappings, available)).toEqual({
			icon: null,
			badge: 0,
			tagged: false,
			label: 'Add tags',
		})
	})
})

describe('tagSuggestions', () => {
	const noteTasks = parseTasks(
		[
			'- [ ] Email #work #admin',
			'- [ ] Gym #health',
			'- [ ] Code review #work',
		],
		NOTE_DAY
	)

	it("offers the note's tags first, then the vault's, without the line's own", () => {
		expect(
			tagSuggestions(noteTasks, ['#admin', '#books', '#work'], ['#work'])
		).toEqual(['#admin', '#health', '#books'])
	})
})

describe('setNoteTaskTags', () => {
	const content = [
		'- [ ] Email #work #admin',
		'      clock: 09:00 - 09:25',
		'- [ ] Emails #admin',
	].join('\n')

	it("rewrites the task's line to carry exactly the tags", () => {
		expect(
			setNoteTaskTags(content, 'Email', ['#work', '#focus'])?.split('\n')
		).toEqual([
			'- [ ] Email #work #focus',
			'      clock: 09:00 - 09:25',
			'- [ ] Emails #admin',
		])
	})

	it('removes every tag', () => {
		expect(setNoteTaskTags(content, 'Email', [])?.split('\n')[0]).toBe(
			'- [ ] Email'
		)
	})

	it('leaves the note as it was when the tags are the same', () => {
		expect(setNoteTaskTags(content, 'Email', ['#work', '#admin'])).toBe(content)
	})

	it('writes a new order of the same tags', () => {
		expect(
			setNoteTaskTags(content, 'Email', ['#admin', '#work'])?.split('\n')[0]
		).toBe('- [ ] Email #admin #work')
	})

	it('gives null when the task is gone from the note', () => {
		expect(setNoteTaskTags(content, 'Chores', ['#home'])).toBeNull()
	})
})
