/*
 * One emoji as the user sees it, which may take several code points: a
 * pictograph with a variation selector or a skin tone, people and objects
 * joined by zero-width joiners, a keycap, a country flag, or a subdivision
 * flag spelled with tag characters.
 */
const PICTOGRAPH = String.raw`\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})*`
const EMOJI = [
	String.raw`[0-9#*]️?⃣`,
	String.raw`\p{Regional_Indicator}{2}`,
	String.raw`\u{1F3F4}[\u{E0020}-\u{E007E}]+\u{E007F}`,
	String.raw`${PICTOGRAPH}(?:‍${PICTOGRAPH})*`,
].join('|')

const ONE_EMOJI = new RegExp(`^(?:${EMOJI})$`, 'u')
const EMOJIS = new RegExp(`^(?:${EMOJI})+$`, 'u')

/** Why the typed text cannot be a tag or goal emoji; empty clears it. */
export function emojiProblem(typed: string): string | null {
	if (typed === '' || ONE_EMOJI.test(typed)) return null
	return EMOJIS.test(typed) ? 'Only one emoji.' : 'Only an emoji, no text.'
}
