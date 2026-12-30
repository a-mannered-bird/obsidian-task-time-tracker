import { describe, expect, it } from 'vitest'
import {
	deleteBlock,
	duplicateBlock,
	findBlocks,
	insertBlock,
	locateBlock,
	replaceBlock,
} from './blockLines'

const note = [
	'# Review',
	'',
	'```task-stats',
	'chart: line',
	'```',
	'',
	'> [!stats]',
	'> ```task-stats',
	'> chart: number',
	'> ```',
	'>',
	'> ```task-stats',
	'> chart: number',
	'> ```',
	'',
	'- item',
	'  ```task-stats',
	'  chart: table',
	'  ```',
	'',
	'```js',
	'```task-stats is only text here',
	'```',
].join('\n')

describe('findBlocks', () => {
	it('finds blocks at the top, in a callout and in a list, not in other code', () => {
		expect(findBlocks(note)).toEqual([
			{ start: 2, end: 4, prefix: '', source: 'chart: line' },
			{ start: 7, end: 9, prefix: '> ', source: 'chart: number' },
			{ start: 11, end: 13, prefix: '> ', source: 'chart: number' },
			{ start: 16, end: 18, prefix: '  ', source: 'chart: table' },
		])
	})

	it('leaves a block without its closing fence alone', () => {
		expect(findBlocks('```task-stats\nchart: line')).toEqual([])
	})

	it('closes a longer fence with one as long', () => {
		expect(findBlocks(['````task-stats', '```', '````'].join('\n'))).toEqual([
			{ start: 0, end: 2, prefix: '', source: '```' },
		])
	})
})

describe('locateBlock', () => {
	it('tells identical blocks apart by their place', () => {
		const place = { source: 'chart: number', from: 6 }
		expect(locateBlock(note, { ...place, nth: 0 })?.start).toBe(7)
		expect(locateBlock(note, { ...place, nth: 1 })?.start).toBe(11)
	})

	it('finds a block moved since it was drawn when it is the only one', () => {
		expect(
			locateBlock(`new line\n${note}`, {
				source: 'chart: line',
				from: 2,
				nth: 0,
			})?.start
		).toBe(3)
	})

	it('gives up when the block changed, or could be several', () => {
		expect(
			locateBlock(note, { source: 'chart: pie', from: 2, nth: 0 })
		).toBeNull()
		expect(
			locateBlock(note, { source: 'chart: number', from: null, nth: 0 })
		).toBeNull()
	})
})

describe('edits', () => {
	it('replaces the options and keeps the callout around them', () => {
		const next = replaceBlock(
			note,
			{ source: 'chart: number', from: 6, nth: 1 },
			'chart: column\nmeasure: time'
		)
		expect(next?.split('\n').slice(6, 15)).toEqual([
			'> [!stats]',
			'> ```task-stats',
			'> chart: number',
			'> ```',
			'>',
			'> ```task-stats',
			'> chart: column',
			'> measure: time',
			'> ```',
		])
	})

	it('duplicates below, and deletes with the blank line left behind', () => {
		const small = [
			'a',
			'',
			'```task-stats',
			'chart: line',
			'```',
			'',
			'b',
		].join('\n')
		const place = { source: 'chart: line', from: 2, nth: 0 }
		expect(duplicateBlock(small, place)).toBe(
			[
				'a',
				'',
				'```task-stats',
				'chart: line',
				'```',
				'',
				'```task-stats',
				'chart: line',
				'```',
				'',
				'b',
			].join('\n')
		)
		expect(deleteBlock(small, place)).toBe('a\n\nb')
	})

	it('writes nothing when the block is gone', () => {
		const place = { source: 'chart: pie', from: 0, nth: 0 }
		expect(replaceBlock(note, place, 'x')).toBeNull()
		expect(duplicateBlock(note, place)).toBeNull()
		expect(deleteBlock(note, place)).toBeNull()
	})
})

describe('insertBlock', () => {
	const block = ['```task-stats', 'chart: line', '```']

	it('takes the place of a blank line', () => {
		expect(insertBlock('# Review\n\n', 1, 'chart: line')).toBe(
			['# Review', '', ...block, ''].join('\n')
		)
	})

	it('goes below a line of text, blank lines around it', () => {
		expect(insertBlock('one\ntwo', 0, 'chart: line')).toBe(
			['one', '', ...block, '', 'two'].join('\n')
		)
	})

	it('fills an empty note', () => {
		expect(insertBlock('', 0, 'chart: line')).toBe([...block, ''].join('\n'))
	})
})
