import { describe, expect, it } from 'vitest'
import { readTimelineLayout } from './timelineLayout'

describe('readTimelineLayout', () => {
	it('keeps the layout saved, whatever the device', () => {
		expect(readTimelineLayout('tracked-only', false)).toBe('tracked-only')
		expect(readTimelineLayout('side-by-side', true)).toBe('side-by-side')
	})

	it('suits the screen when none is saved, or one it does not know', () => {
		expect(readTimelineLayout(null, false)).toBe('side-by-side')
		expect(readTimelineLayout('overlay', true)).toBe('one-at-a-time')
	})
})
