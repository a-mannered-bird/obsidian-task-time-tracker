import { describe, expect, it } from 'vitest'
import { filterByGoalQuery, metricQuery } from './goalQuery'

type Row = { name: string; metrics: string[] }

const rows: Row[] = [
	{ name: 'Run', metrics: ['distance', '5k pace'] },
	{ name: 'Ride', metrics: ['distance per week'] },
	{ name: 'Deep work', metrics: ['time'] },
	{ name: 'Email', metrics: [] },
]

const names = (query: string) =>
	filterByGoalQuery(rows, query, (row) => row.metrics)?.map((row) => row.name)

describe('filterByGoalQuery', () => {
	it('leaves a query that is not a goal query to the caller', () => {
		expect(names('distance')).toBeUndefined()
	})

	it('keeps the rows with a goal of exactly that metric, spaces included', () => {
		// "Ride" also contains "distance", but an exact match wins.
		expect(names(metricQuery('distance'))).toEqual(['Run'])
		expect(names(metricQuery('5k pace'))).toEqual(['Run'])
		expect(names('  goal: time ')).toEqual(['Deep work'])
	})

	it('falls back to the metrics containing it, case folded, so typing narrows', () => {
		expect(names('goal:DIST')).toEqual(['Run', 'Ride'])
		expect(names('goal:')).toEqual(['Run', 'Ride', 'Deep work'])
		expect(names('goal:sleep')).toEqual([])
	})
})
