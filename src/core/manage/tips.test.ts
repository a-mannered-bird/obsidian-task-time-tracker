import { describe, expect, it } from 'vitest'
import { markTipSeen, nextTip, tipText, type Tip } from './tips'

const DESKTOP = { isMobile: false, isMacOS: true }
const PHONE = { isMobile: true, isMacOS: false }

const tips: Tip[] = [
	{ id: 'keys', text: 'Press Mod+Z.', desktopOnly: true },
	{ id: 'click', text: 'Click it.' },
	{ id: 'type', text: 'Type it.' },
]

describe('nextTip', () => {
	it('goes through the tips never seen, in order', () => {
		expect(nextTip([], DESKTOP, tips)?.id).toBe('keys')
		expect(nextTip(['keys'], DESKTOP, tips)?.id).toBe('click')
		expect(nextTip(['click', 'keys'], DESKTOP, tips)?.id).toBe('type')
	})

	it('comes back to the one seen the longest ago once all were', () => {
		expect(nextTip(['type', 'keys', 'click'], DESKTOP, tips)?.id).toBe('type')
	})

	it('ignores ids it does not know', () => {
		expect(nextTip(['dropped', 'keys'], DESKTOP, tips)?.id).toBe('click')
	})

	it('skips the desktop tips on a phone', () => {
		expect(nextTip([], PHONE, tips)?.id).toBe('click')
		expect(nextTip(['click', 'type'], PHONE, tips)?.id).toBe('click')
	})
})

describe('markTipSeen', () => {
	it('puts the tip last, once', () => {
		expect(markTipSeen(['keys', 'click'], 'keys')).toEqual(['click', 'keys'])
		expect(markTipSeen([], 'type')).toEqual(['type'])
	})
})

describe('tipText', () => {
	it("names the platform's key", () => {
		expect(tipText(tips[0]!, DESKTOP)).toBe('Press ⌘Z.')
		expect(tipText(tips[0]!, { ...DESKTOP, isMacOS: false })).toBe(
			'Press Ctrl+Z.'
		)
	})
})
