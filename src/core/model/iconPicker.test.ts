import { describe, expect, it } from 'vitest'
import { iconSections, moveInGrid, type IconCell } from './iconPicker'
import { prepareWordSearch } from './wordSearch'

const ids = [
	'lucide-heart-pulse',
	'lucide-dumbbell',
	'lucide-heart',
	'lucide-briefcase',
]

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

const idsOf = (cells: IconCell[]) =>
	cells.map((cell) => (cell.kind === 'none' ? 'none' : cell.id))

describe('iconSections', () => {
	it('offers Current with None, Used, then every icon by name', () => {
		const sections = iconSections({
			ids,
			current: 'lucide-heart',
			used: [
				{ id: 'lucide-dumbbell', color: 'red' },
				{ id: 'lucide-heart', color: 'blue' },
				{ id: 'lucide-dumbbell', color: 'green' },
			],
			search: null,
		})
		expect(sections.map((section) => section.title)).toEqual([
			'Current',
			'Used',
			'All icons',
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
		expect(idsOf(sections[2]!.cells)).toEqual([
			'lucide-briefcase',
			'lucide-dumbbell',
			'lucide-heart',
			'lucide-heart-pulse',
		])
	})

	it('marks None current without an icon, and leaves out an empty Used', () => {
		const sections = iconSections({
			ids,
			current: null,
			used: [],
			search: null,
		})
		expect(sections.map((section) => section.title)).toEqual([
			'Current',
			'All icons',
		])
		expect(sections[0]!.cells).toEqual([{ kind: 'none', current: true }])
	})

	it('flags a current icon this device lacks, and skips used ones it lacks', () => {
		const [current, used] = iconSections({
			ids,
			current: 'lucide-alert-circle',
			used: [{ id: 'lucide-removed' }, { id: 'lucide-heart' }],
			search: null,
		})
		expect(current!.cells[0]).toMatchObject({
			id: 'lucide-alert-circle',
			current: true,
			available: false,
		})
		expect(idsOf(used!.cells)).toEqual(['lucide-heart'])
	})

	it('lists None and the matches on the name, best first, while searching', () => {
		const [matches, ...rest] = iconSections({
			ids,
			current: 'lucide-heart',
			used: [],
			search: prepareWordSearch('pulse heart', prepareWord),
		})
		expect(rest).toEqual([])
		expect(matches!.title).toBeNull()
		expect(idsOf(matches!.cells)).toEqual(['none', 'lucide-heart-pulse'])

		const [hearts] = iconSections({
			ids,
			current: null,
			used: [],
			search: prepareWordSearch('heart', prepareWord),
		})
		expect(idsOf(hearts!.cells)).toEqual([
			'none',
			'lucide-heart',
			'lucide-heart-pulse',
		])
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
