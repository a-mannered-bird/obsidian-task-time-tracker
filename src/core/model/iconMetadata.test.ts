import { describe, expect, it } from 'vitest'
import {
	categoryLabel,
	parseHiddenIcons,
	parseIconMetadata,
} from './iconMetadata'

describe('parseIconMetadata', () => {
	it('decodes the tags and categories of each icon, renamed ones included', () => {
		const metadata = parseIconMetadata({
			tags: 'barbell\ngym\nlove\n->|',
			categories: 'social\nsports',
			icons: 'dumbbell:1:0,1;heart:0:2,3;square:',
			renamed: 'alert-heart=heart;gone=missing',
		})
		expect(metadata.get('lucide-dumbbell')).toEqual({
			categories: ['sports'],
			tags: ['barbell', 'gym'],
		})
		expect(metadata.get('lucide-alert-heart')).toEqual({
			categories: ['social'],
			tags: ['love', '->|'],
		})
		expect(metadata.get('lucide-square')).toEqual({ categories: [], tags: [] })
		expect(metadata.has('lucide-gone')).toBe(false)
	})

	it('reads indexes past 9 in base 36', () => {
		const tags = Array.from({ length: 12 }, (_, index) => `tag${index}`)
		const metadata = parseIconMetadata({
			tags: tags.join('\n'),
			categories: '',
			icons: 'star::b',
			renamed: '',
		})
		expect(metadata.get('lucide-star')?.tags).toEqual(['tag11'])
	})
})

describe('parseHiddenIcons', () => {
	it('reads the names as Lucide ids', () => {
		expect(parseHiddenIcons({ hidden: 'bold;table-2' })).toEqual(
			new Set(['lucide-bold', 'lucide-table-2'])
		)
		expect(parseHiddenIcons({ hidden: '' })).toEqual(new Set())
	})
})

describe('categoryLabel', () => {
	it('names a category Lucide adds later from its id', () => {
		expect(categoryLabel('food-beverage')).toBe('Food and beverage')
		expect(categoryLabel('home-garden')).toBe('Home garden')
	})
})
