import { describe, expect, it } from 'vitest'
import {
	bulkColorChoices,
	colorChoices,
	describeColorOrigin,
	mainTag,
	resolveSeriesColor,
	seriesColor,
	tagColor,
	tagColorTitle,
	taskColor,
	taskColorOrigin,
} from './chartColors'

const mappings = [
	{ tag: '#project', icon: 'lucide-star' },
	{ tag: '#work', icon: 'lucide-briefcase', color: 'var(--color-blue)' },
	{ tag: '#sport', icon: 'lucide-footprints', color: '#ff8800' },
]

describe('task and tag colors', () => {
	it("gives a tag its mapping's color, if any", () => {
		expect(tagColor('#work', mappings)).toBe('var(--color-blue)')
		expect(tagColor('#project', mappings)).toBeUndefined()
		expect(tagColor('#unknown', mappings)).toBeUndefined()
	})

	it('gives a task its own color, else its first tag with one', () => {
		const own = { Run: 'var(--color-red)' }
		expect(taskColor('Run', ['#sport'], own, mappings)).toBe('var(--color-red)')
		// #project has no color: the next tag's applies.
		expect(
			taskColor('Write', ['#project', '#work', '#sport'], {}, mappings)
		).toBe('var(--color-blue)')
		expect(taskColor('Email', ['#project'], {}, mappings)).toBeUndefined()
	})

	it('says where the color of a task comes from', () => {
		const own = { Run: '#123456' }
		const describe = (name: string, tags: string[]) =>
			describeColorOrigin(taskColorOrigin(name, tags, own, mappings))
		expect(describe('Run', ['#sport'])).toBe("Own color, replaces #sport's")
		expect(describe('Run', ['#project'])).toBe('Own color')
		expect(describe('Write', ['#project', '#work'])).toBe('Blue, from #work')
		expect(describe('Swim', ['#sport'])).toBe('#ff8800, from #sport')
		expect(describe('Email', ['#project'])).toBe('No color')
		expect(
			describeColorOrigin({ fallback: { color: 'var(--color-red)' } })
		).toBe('Red, by default')
	})

	it('names what shows once the own color is cleared', () => {
		const fallback = { color: '#ff8800', tag: '#sport' }
		expect(colorChoices({ own: '#123456', fallback })).toEqual({
			current: '#123456',
			clear: { title: "Use #sport's color", checked: false },
		})
		expect(colorChoices({ fallback }).clear?.checked).toBe(true)
		expect(colorChoices({ fallback: { color: '#ff8800' } }).clear?.title).toBe(
			'Use default color'
		)
		expect(colorChoices({}).clear?.title).toBe('No color')
	})

	it('offers to clear several colors only when one is set', () => {
		expect(bulkColorChoices([undefined, '#123456']).clear).not.toBeNull()
		expect(bulkColorChoices([undefined]).clear).toBeNull()
	})

	it("warns that a tag's color leaves a task with its own unchanged", () => {
		expect(tagColorTitle('#work')).toBe('Color of #work (all its tasks)…')
		expect(tagColorTitle('#work', true)).toBe(
			'Color of #work (this task keeps its own)…'
		)
	})

	it('picks the tag coloring a task, else its first one, as its main tag', () => {
		expect(mainTag(['#project', '#work', '#sport'], mappings)).toBe('#work')
		expect(mainTag(['#project', '#unknown'], mappings)).toBe('#project')
		expect(mainTag([], mappings)).toBeUndefined()
	})

	it('falls back to the rank cycle for a series without a color', () => {
		expect(resolveSeriesColor('#ff8800', 3)).toBe('#ff8800')
		expect(resolveSeriesColor(undefined, 3)).toBe(seriesColor(3))
	})
})
