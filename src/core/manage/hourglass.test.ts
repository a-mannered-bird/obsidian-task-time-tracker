import { describe, expect, it } from 'vitest'
import { FACETS, facetPoints, placedFacets, waitingFacets } from './hourglass'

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

describe('waitingFacets', () => {
	it('places the facets one by one, then starts over', () => {
		const steps = Array.from({ length: 100 }, (_, step) => waitingFacets(step))
		const restart = steps.indexOf(0, 1)
		expect(steps.slice(0, FACETS.length + 1)).toEqual(
			Array.from({ length: FACETS.length + 1 }, (_, placed) => placed)
		)
		expect(steps[restart - 1]).toBe(FACETS.length)
		expect(steps.slice(restart, restart * 2)).toEqual(steps.slice(0, restart))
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
