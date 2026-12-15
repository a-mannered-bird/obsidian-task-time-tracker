import { describe, expect, it } from 'vitest'
import {
	deleteTaskLines,
	diffTags,
	isTag,
	retagTaskLines,
	tagChangeApplies,
	typedTag,
} from './taskEdits'

const content = [
	'# Monday',
	'- [ ] Deep work #project #focus',
	'      goal: 2h',
	'      clock: 09:00 - 10:00',
	'      clock: 11:00 - 11:30',
	'- [x] Email #projects',
	'      goal: <30m',
	'- [ ] Deep work',
	'      clock: 14:00 - 14:30',
	'      goal: pages /10',
].join('\n')

describe('deleteTaskLines', () => {
	it('removes every line of the task with its goals and clocks and counts them', () => {
		const result = deleteTaskLines(content, ['Deep work'])
		expect(result.content.split('\n')).toEqual([
			'# Monday',
			'- [x] Email #projects',
			'      goal: <30m',
		])
		expect(result).toMatchObject({
			changed: true,
			removedTaskLines: 2,
			removedClockLines: 3,
		})
	})

	it('deletes several tasks in one pass', () => {
		const result = deleteTaskLines(content, ['Deep work', 'Email'])
		expect(result.content).toBe('# Monday')
		expect(result.removedTaskLines).toBe(3)
	})

	it('keeps what the user wrote under a task, under a plain bullet', () => {
		const written = [
			'- [ ] Run #sport',
			'      plan: 08:00 - 09:00',
			'      plan: 2h',
			'      clock: 08:00 - 08:55',
			'    - new shoes',
			'      clock: 9h00',
			'- [ ] Run',
			'      clock: 10:00 - now',
			'- [ ] Email',
		].join('\n')
		const result = deleteTaskLines(written, ['Run'])
		expect(result.content.split('\n')).toEqual([
			'- Run #sport',
			'    - new shoes',
			'- [ ] Email',
		])
		expect(deleteTaskLines(result.content, ['Run']).changed).toBe(false)
	})

	it('leaves notes without the task untouched', () => {
		const result = deleteTaskLines(content, ['Nope'])
		expect(result.changed).toBe(false)
		expect(result.content).toBe(content)
	})
})

describe('retagTaskLines', () => {
	it('adds the missing tags and removes the exact ones in one pass', () => {
		const result = retagTaskLines(content, ['Deep work'], {
			add: ['#focus', '#deep'],
			remove: ['#project'],
		})
		const lines = result.content.split('\n')
		expect(lines[1]).toBe('- [ ] Deep work #focus #deep')
		expect(lines[7]).toBe('- [ ] Deep work #focus #deep')
		// "#projects" on another task is a different tag (and another task).
		expect(lines[5]).toBe('- [x] Email #projects')
		expect([lines[2], lines[6], lines[9]]).toEqual([
			'      goal: 2h',
			'      goal: <30m',
			'      goal: pages /10',
		])
		expect(result.changedTaskLines).toBe(2)
	})

	it('counts only the lines that actually change', () => {
		const result = retagTaskLines(content, ['Deep work'], {
			add: ['#focus'],
			remove: [],
		})
		expect(result.content.split('\n')[1]).toBe(
			'- [ ] Deep work #project #focus'
		)
		expect(result.content.split('\n')[7]).toBe('- [ ] Deep work #focus')
		expect(result.changedTaskLines).toBe(1)
	})

	it('reports no change when nothing applies', () => {
		const result = retagTaskLines(content, ['Email'], {
			add: ['#projects'],
			remove: ['#nope'],
		})
		expect(result.changed).toBe(false)
		expect(result.content).toBe(content)
	})
})

describe('diffTags / tagChangeApplies', () => {
	it('adds every wanted tag (normalizing drift) and removes the rest', () => {
		expect(diffTags(['#a', '#b'], ['#b', '#c'])).toEqual({
			add: ['#b', '#c'],
			remove: ['#a'],
		})
	})

	it('normalizes drifting lines to exactly the wanted tags', () => {
		const drifting = [
			'- [ ] Deep work #project',
			'- [ ] Deep work #focus',
			'- [ ] Deep work',
		].join('\n')
		const change = diffTags(['#project', '#focus'], ['#focus'])
		const result = retagTaskLines(drifting, ['Deep work'], change)
		expect(result.content.split('\n')).toEqual([
			'- [ ] Deep work #focus',
			'- [ ] Deep work #focus',
			'- [ ] Deep work #focus',
		])
		expect(result.changedTaskLines).toBe(2)
	})

	it('puts the tags in the wanted order, in the places they hold', () => {
		const lines = [
			'- [ ] Write #work report #focus',
			'- [ ] Write report #focus #work #focus',
			'- [ ] Write report #work',
		].join('\n')
		const change = diffTags(['#work', '#focus'], ['#focus', '#work'])
		expect(
			retagTaskLines(lines, ['Write report'], change).content.split('\n')
		).toEqual([
			'- [ ] Write #focus report #work',
			'- [ ] Write report #focus #work #focus',
			'- [ ] Write report #focus #work',
		])
	})

	it('writes a tag repeated on the line once when it reorders it', () => {
		const change = diffTags(['#work', '#focus'], ['#focus', '#work'])
		expect(
			retagTaskLines('- [ ] Email #work #focus #work', ['Email'], change)
				.content
		).toBe('- [ ] Email #focus #work')
	})

	it('tells whether a line is affected', () => {
		const change = { add: ['#c'], remove: ['#a'] }
		expect(tagChangeApplies(['#a'], change)).toBe(true)
		expect(tagChangeApplies(['#b'], change)).toBe(true)
		expect(tagChangeApplies(['#b', '#c'], change)).toBe(false)
		const order = { add: ['#b', '#c'], remove: [] }
		expect(tagChangeApplies(['#c', '#b'], order)).toBe(true)
		expect(tagChangeApplies(['#b', '#x', '#c'], order)).toBe(false)
	})
})

describe('isTag', () => {
	it('accepts a single hash-prefixed token and nothing else', () => {
		expect(isTag('#project')).toBe(true)
		expect(isTag('#a/b_c-1')).toBe(true)
		expect(isTag('project')).toBe(false)
		expect(isTag('#two #tags')).toBe(false)
		expect(isTag('#with space')).toBe(false)
	})
})

describe('typedTag', () => {
	it('adds the hash when it was left out and trims the text', () => {
		expect(typedTag(' deep ')).toBe('#deep')
		expect(typedTag('#deep')).toBe('#deep')
	})

	it('gives null for text that is not one tag', () => {
		expect(typedTag('two words')).toBeNull()
		expect(typedTag('#')).toBeNull()
	})
})
