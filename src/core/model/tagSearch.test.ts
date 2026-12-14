import { describe, expect, it } from 'vitest'
import { matchTags, splitTaskQuery } from './tagSearch'

describe('splitTaskQuery', () => {
	it('tells the tag words, typed with #, from the name words', () => {
		expect(splitTaskQuery('  run #sport  daily #Health ')).toEqual({
			nameWords: ['run', 'daily'],
			tagWords: ['sport', 'Health'],
		})
	})

	it('drops a lone #', () => {
		expect(splitTaskQuery('# run')).toEqual({
			nameWords: ['run'],
			tagWords: [],
		})
	})
})

describe('matchTags', () => {
	const tags = ['#health', '#sport/run', '#sport']

	it('matches the tag each word names, else the first it begins, whatever the case', () => {
		expect(matchTags(['SPORT'], tags)).toEqual(['#sport'])
		expect(matchTags(['SP'], tags)).toEqual(['#sport/run'])
		expect(matchTags(['he', 'sport/'], tags)).toEqual(['#health', '#sport/run'])
	})

	it('lists a tag matched by several words once', () => {
		expect(matchTags(['sport/', 'sport/r'], tags)).toEqual(['#sport/run'])
	})

	it('fails when one word begins no tag, even if it appears inside one', () => {
		expect(matchTags(['sport', 'run'], tags)).toBeNull()
		expect(matchTags(['sport'], [])).toBeNull()
	})
})
