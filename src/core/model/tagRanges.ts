import { parseTaskBlocks, TAG } from './parser'

/** A tag as written on a task line, by its offsets in the line. */
export type TagRange = {
	lineIndex: number
	tag: string
	from: number
	to: number
}

/**
 * The tags of a note's task lines, in order. Only those Obsidian shows as
 * tags, which follow a space: the parser also reads the `#Heading` of a link.
 */
export function taskTagRanges(lines: readonly string[]): TagRange[] {
	return parseTaskBlocks(lines).flatMap(({ lineIndex }) => {
		const line = lines[lineIndex]!
		return Array.from(line.matchAll(TAG))
			.filter(({ index }) => /\s/.test(line.charAt(index - 1)))
			.map(({ 0: tag, index }) => ({
				lineIndex,
				tag,
				from: index,
				to: index + tag.length,
			}))
	})
}
