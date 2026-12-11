import { describe, expect, it } from 'vitest'
import type { IconMetadata } from './iconMetadata'
import {
	iconSections,
	moveInGrid,
	sectionInView,
	type IconCell,
	type IconPickerInput,
} from './iconPicker'

const ids = [
	'lucide-heart-pulse',
	'lucide-dumbbell',
	'lucide-heart',
	'lucide-briefcase',
]

const metadata = (id: string): IconMetadata | undefined =>
	({
		'lucide-heart-pulse': {
			tags: ['medical', 'cardiac', 'beat'],
			categories: ['medical', 'sports'],
		},
		'lucide-dumbbell': {
			tags: ['barbell', 'gym', 'workout'],
			categories: ['sports'],
		},
		'lucide-heart': { tags: ['love', 'like'], categories: ['social'] },
	})[id]

// Stand-in for the fuzzy matcher: a substring search, earlier is better.
const prepareWord = (word: string) => (text: string) => {
	const start = text.indexOf(word)
	return start < 0
		? null
		: {
				score: -start,
				matches: [[start, start + word.length]] as [number, number][],
			}
}

const sectionsOf = (input: Partial<IconPickerInput>) =>
	iconSections({
		ids,
		current: null,
		used: [],
		hidden: () => false,
		metadata,
		query: '',
		prepareWord,
		...input,
	})

const idsOf = (cells: IconCell[]) =>
	cells.map((cell) => (cell.kind === 'none' ? 'none' : cell.id))

describe('iconSections', () => {
	it('offers Current with None, Used, then the icons by name', () => {
		const sections = sectionsOf({
			current: 'lucide-heart',
			used: [
				{ id: 'lucide-dumbbell', color: 'red' },
				{ id: 'lucide-heart', color: 'blue' },
				{ id: 'lucide-dumbbell', color: 'green' },
			],
		})
		expect(sections.map((section) => section.title).slice(0, 2)).toEqual([
			'Current',
			'Used',
		])
		expect(idsOf(sections[0]!.cells)).toEqual(['lucide-heart', 'none'])
		// The current icon is not repeated; a shared one keeps its first color.
		expect(sections[1]!.cells).toEqual([
			{
				kind: 'icon',
				id: 'lucide-dumbbell',
				color: 'red',
				current: false,
				available: true,
			},
		])
	})

	it('lists every icon under each of its categories, by label, then Other', () => {
		const sections = sectionsOf({}).slice(1)
		expect(
			sections.map(({ title, cells }) => [title, ...idsOf(cells)])
		).toEqual([
			['Medical', 'lucide-heart-pulse'],
			['Social', 'lucide-heart'],
			['Sports', 'lucide-dumbbell', 'lucide-heart-pulse'],
			['Other', 'lucide-briefcase'],
		])
	})

	it('marks None current without an icon, and leaves out an empty Used and Other', () => {
		const sections = sectionsOf({ ids: ['lucide-heart'] })
		expect(sections.map((section) => section.title)).toEqual([
			'Current',
			'Social',
		])
		expect(sections[0]!.cells).toEqual([{ kind: 'none', current: true }])
	})

	it('flags a current icon this device lacks, and skips used ones it lacks', () => {
		const [current, used] = sectionsOf({
			current: 'lucide-alert-circle',
			used: [{ id: 'lucide-removed' }, { id: 'lucide-heart' }],
		})
		expect(current!.cells[0]).toMatchObject({
			id: 'lucide-alert-circle',
			current: true,
			available: false,
		})
		expect(idsOf(used!.cells)).toEqual(['lucide-heart'])
	})

	it('lists None and the matches on the name, best first, while searching', () => {
		const [matches, ...rest] = sectionsOf({
			current: 'lucide-heart',
			query: 'pulse heart',
		})
		expect(rest).toEqual([])
		expect(matches!.title).toBeNull()
		expect(idsOf(matches!.cells)).toEqual(['none', 'lucide-heart-pulse'])

		const [hearts] = sectionsOf({ query: 'heart' })
		expect(idsOf(hearts!.cells)).toEqual([
			'none',
			'lucide-heart',
			'lucide-heart-pulse',
		])
	})

	it('finds icons by the start of their tags and categories', () => {
		const [gym] = sectionsOf({ query: 'gym' })
		expect(idsOf(gym!.cells)).toEqual(['none', 'lucide-dumbbell'])

		// "sport" starts the Sports category of both; neither name has it.
		const [sport] = sectionsOf({ query: 'sport' })
		expect(idsOf(sport!.cells)).toEqual([
			'none',
			'lucide-dumbbell',
			'lucide-heart-pulse',
		])

		// Each word may match a different kind: "heart" the name, "medic"
		// a tag. The plain heart has no word starting with "medic".
		const [medical] = sectionsOf({ query: 'heart medic' })
		expect(idsOf(medical!.cells)).toEqual(['none', 'lucide-heart-pulse'])

		// A tag has to start with the word: "arbell" is inside "barbell" only.
		const [inside] = sectionsOf({ query: 'arbell' })
		expect(idsOf(inside!.cells)).toEqual(['none'])
	})

	it('ranks name words, then tags, then names matching fuzzily only', () => {
		// "b" starts briefcase and the tags "barbell" and "beat" of dumbbell
		// and heart pulse; it is only inside dumbbell's name.
		const [bs] = sectionsOf({ query: 'b' })
		expect(idsOf(bs!.cells)).toEqual([
			'none',
			'lucide-briefcase',
			'lucide-dumbbell',
			'lucide-heart-pulse',
		])

		// "ell" starts no word: dumbbell matches on its name alone, last.
		const [ell] = sectionsOf({
			ids: [...ids, 'lucide-bell'],
			metadata: (id) =>
				id === 'lucide-bell'
					? { tags: ['ellipse'], categories: [] }
					: metadata(id),
			query: 'ell',
		})
		expect(idsOf(ell!.cells)).toEqual([
			'none',
			'lucide-bell',
			'lucide-dumbbell',
		])
	})

	it('leaves hidden icons out of the categories and the search, not out of Current or Used', () => {
		const hidden = (id: string) =>
			id === 'lucide-heart' || id === 'lucide-dumbbell'
		const sections = sectionsOf({
			hidden,
			current: 'lucide-heart',
			used: [{ id: 'lucide-dumbbell' }],
		})
		expect(
			sections.map(({ title, cells }) => [title, ...idsOf(cells)])
		).toEqual([
			['Current', 'lucide-heart', 'none'],
			['Used', 'lucide-dumbbell'],
			['Medical', 'lucide-heart-pulse'],
			['Sports', 'lucide-heart-pulse'],
			['Other', 'lucide-briefcase'],
		])
		// Still drawn as available: hidden is not missing.
		expect(sections[0]!.cells[0]).toMatchObject({ available: true })

		const [hearts] = sectionsOf({ hidden, query: 'heart' })
		expect(idsOf(hearts!.cells)).toEqual(['none', 'lucide-heart-pulse'])
	})

	it('leaves the icons it is given in their order', () => {
		const given = [...ids]
		sectionsOf({ ids: given })
		expect(given).toEqual(ids)
	})
})

describe('moveInGrid', () => {
	// Sections of 2, 3 and 5 cells, 3 columns:
	//   0 1
	//   2 3 4
	//   5 6 7
	//   8 9
	const sizes = [2, 3, 5]

	it('runs left and right through the cells, stopping at the ends', () => {
		expect(moveInGrid(sizes, 3, 1, 'right')).toBe(2)
		expect(moveInGrid(sizes, 3, 2, 'left')).toBe(1)
		expect(moveInGrid(sizes, 3, 0, 'left')).toBe(0)
		expect(moveInGrid(sizes, 3, 9, 'right')).toBe(9)
	})

	it('keeps the column up and down, each section starting a row', () => {
		expect(moveInGrid(sizes, 3, 1, 'down')).toBe(3)
		expect(moveInGrid(sizes, 3, 3, 'down')).toBe(6)
		expect(moveInGrid(sizes, 3, 6, 'up')).toBe(3)
	})

	it("goes to a shorter row's last cell", () => {
		expect(moveInGrid(sizes, 3, 4, 'up')).toBe(1)
		expect(moveInGrid(sizes, 3, 7, 'down')).toBe(9)
	})

	it('stays on the first and last rows', () => {
		expect(moveInGrid(sizes, 3, 1, 'up')).toBe(1)
		expect(moveInGrid(sizes, 3, 8, 'down')).toBe(8)
	})
})

describe('sectionInView', () => {
	// Three sections of 100, 300 and 50 pixels in a view 200 high.
	const spans = [
		{ top: 0, bottom: 100 },
		{ top: 100, bottom: 400 },
		{ top: 400, bottom: 450 },
	]

	it('names the last section starting at or above the top of the view', () => {
		expect(sectionInView(spans, { top: 0, height: 200, atEnd: false }, 0)).toBe(
			0
		)
		expect(
			sectionInView(spans, { top: 99.5, height: 200, atEnd: false }, 0)
		).toBe(1)
		expect(
			sectionInView(spans, { top: 150, height: 200, atEnd: false }, 2)
		).toBe(1)
	})

	it('keeps the section jumped to at the end, while it is in view', () => {
		const end = { top: 250, height: 200, atEnd: true }
		expect(sectionInView(spans, end, 2)).toBe(2)
		// Scrolled back up, the top of the view names it again.
		expect(sectionInView(spans, { ...end, atEnd: false }, 2)).toBe(1)
		// A section jumped to that is out of view no longer counts.
		expect(sectionInView(spans, end, 0)).toBe(1)
	})
})
