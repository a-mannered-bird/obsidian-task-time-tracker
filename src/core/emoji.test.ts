import { describe, expect, it } from 'vitest'
import { emojiProblem } from './emoji'

describe('emojiProblem', () => {
	it('accepts one emoji, however many code points it takes', () => {
		for (const emoji of [
			'🏃',
			'❤️',
			'👍🏽',
			'👩‍💻',
			'👨‍👩‍👧‍👦',
			'🏃🏽‍♀️',
			'🇫🇷',
			'🏴󠁧󠁢󠁳󠁣󠁴󠁿',
			'1️⃣',
		]) {
			expect(emojiProblem(emoji), emoji).toBe(null)
		}
	})

	it('accepts nothing, which clears the emoji', () => {
		expect(emojiProblem('')).toBe(null)
	})

	it('refuses two emojis', () => {
		expect(emojiProblem('🏃🏊')).toBe('Only one emoji.')
		expect(emojiProblem('🇫🇷🇩🇪')).toBe('Only one emoji.')
	})

	it('refuses text, alone or next to an emoji', () => {
		expect(emojiProblem('a')).toBe('Only an emoji, no text.')
		expect(emojiProblem('1')).toBe('Only an emoji, no text.')
		expect(emojiProblem('🏃 run')).toBe('Only an emoji, no text.')
	})
})
