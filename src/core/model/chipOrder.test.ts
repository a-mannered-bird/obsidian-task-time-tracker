import { describe, expect, it } from 'vitest'
import { chipDropSlot, moveToSlot } from './chipOrder'

describe('chipDropSlot', () => {
	// Two chips on the first line, a third wrapped below.
	const chips = [
		{ left: 0, right: 60, top: 0, bottom: 20 },
		{ left: 70, right: 130, top: 0, bottom: 20 },
		{ left: 0, right: 100, top: 30, bottom: 50 },
	]

	it('counts the chips whose middle is before the pointer', () => {
		expect(chipDropSlot(chips, { x: 10, y: 10 })).toBe(0)
		expect(chipDropSlot(chips, { x: 50, y: 10 })).toBe(1)
		expect(chipDropSlot(chips, { x: 300, y: 10 })).toBe(2)
	})

	it('counts the lines above whole', () => {
		expect(chipDropSlot(chips, { x: 10, y: 40 })).toBe(2)
		expect(chipDropSlot(chips, { x: 90, y: 40 })).toBe(3)
	})

	it('lands first above the chips and last below them', () => {
		expect(chipDropSlot(chips, { x: 300, y: -10 })).toBe(0)
		expect(chipDropSlot(chips, { x: 0, y: 80 })).toBe(3)
	})
})

describe('moveToSlot', () => {
	const tags = ['#a', '#b', '#c']

	it('moves an item forwards and backwards', () => {
		expect(moveToSlot(tags, '#a', 2)).toEqual(['#b', '#a', '#c'])
		expect(moveToSlot(tags, '#a', 3)).toEqual(['#b', '#c', '#a'])
		expect(moveToSlot(tags, '#c', 0)).toEqual(['#c', '#a', '#b'])
	})

	it('keeps the order when dropped on either side of itself', () => {
		expect(moveToSlot(tags, '#b', 1)).toEqual(tags)
		expect(moveToSlot(tags, '#b', 2)).toEqual(tags)
	})
})
