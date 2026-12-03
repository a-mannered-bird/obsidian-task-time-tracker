import { describe, expect, it } from 'vitest'
import { FACETS, facetPoints, placedFacets } from './hourglass'

describe('placedFacets', () => {
	it('starts empty and is complete only with the last note', () => {
		expect(placedFacets(0, 0)).toBe(0)
		expect(placedFacets(0, 800)).toBe(0)
		expect(placedFacets(799, 800)).toBe(FACETS.length - 1)
		expect(placedFacets(800, 800)).toBe(FACETS.length)
	})

	it('places several facets per note when there are few', () => {
		expect(placedFacets(1, 2)).toBe(FACETS.length / 2)
		expect(placedFacets(3, 3)).toBe(FACETS.length)
	})
})

describe('FACETS', () => {
	it('fills the hourglass from the top down', () => {
		const heights = FACETS.map(({ cut }) => Math.min(...cut.map(([, y]) => y)))
		expect(heights).toEqual([...heights].sort((a, b) => a - b))
	})
})

describe('facetPoints', () => {
	const facet = {
		block: [
			[0, 0],
			[20, 0],
			[20, 10],
			[0, 10],
		],
		cut: [
			[100, 100],
			[120, 100],
			[110, 120],
			[110, 120],
		],
		opacity: 1,
	} as const

	it('goes from the block to the cut facet', () => {
		expect(facetPoints(facet, 0)).toBe('0,0 20,0 20,10 0,10')
		expect(facetPoints(facet, 0.5)).toBe('50,50 70,50 65,65 55,65')
		expect(facetPoints(facet, 1)).toBe('100,100 120,100 110,120 110,120')
	})
})
