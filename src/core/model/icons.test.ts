import { describe, expect, it } from 'vitest'
import { iconName, readIcon, tagIcon } from './icons'

const mappings = [
	{ tag: '#project', icon: 'lucide-star' },
	{ tag: '#work', icon: 'lucide-briefcase', color: 'var(--color-blue)' },
	{ tag: '#sport', icon: 'lucide-footprints', color: '#ff8800' },
	{ tag: '#home', color: 'var(--color-green)' },
	{ tag: '#old', icon: 'lucide-removed-icon', color: 'var(--color-red)' },
]
const available = (id: string) => id !== 'lucide-removed-icon'

describe('tagIcon', () => {
	it("takes the first tag's icon having one, in that tag's color", () => {
		expect(tagIcon(['#home', '#work', '#sport'], mappings, available)).toEqual({
			id: 'lucide-briefcase',
			color: 'var(--color-blue)',
		})
	})

	it('draws the icon of a tag without a color muted', () => {
		expect(tagIcon(['#project'], mappings, available)).toEqual({
			id: 'lucide-star',
		})
	})

	it('passes over an icon this device lacks', () => {
		expect(tagIcon(['#old', '#sport'], mappings, available)).toEqual({
			id: 'lucide-footprints',
			color: '#ff8800',
		})
		expect(tagIcon(['#old'], mappings, available)).toBeNull()
	})
})

describe('readIcon', () => {
	it('keeps a Lucide id, even one this device may lack', () => {
		expect(readIcon('lucide-removed-icon')).toBe('lucide-removed-icon')
	})

	it('drops the emojis of older settings and anything not an id', () => {
		expect(readIcon('🏃')).toBeUndefined()
		expect(readIcon('lucide-')).toBeUndefined()
		expect(readIcon('custom-plugin-icon')).toBeUndefined()
		expect(readIcon(undefined)).toBeUndefined()
	})
})

describe('iconName', () => {
	it('reads the id without its prefix, words apart', () => {
		expect(iconName('lucide-heart-pulse')).toBe('heart pulse')
	})
})
