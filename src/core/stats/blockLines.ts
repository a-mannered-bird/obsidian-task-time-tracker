import { STATS_LANGUAGE } from './blockOptions'

/** A `task-stats` block of a note, by its lines (both fences included). */
export type BlockLines = {
	start: number
	end: number
	/** What precedes each of its lines: the `> ` of a callout, a list's indent. */
	prefix: string
	source: string
}

const OPENING = new RegExp(
	String.raw`^((?:\s*>)*\s*(?:[-*+]\s+|\d+[.)]\s+)?)(${'`'}{3,}|~{3,})\s*(\S*)`
)

/** Every `task-stats` block of the note, callouts and lists included. */
export function findBlocks(content: string): BlockLines[] {
	const lines = content.split('\n')
	const blocks: BlockLines[] = []
	for (let i = 0; i < lines.length; i++) {
		const opening = OPENING.exec(lines[i]!)
		if (!opening) continue
		const [, before = '', fence = '', language] = opening
		// On a list item's first line, the next ones are indented as much.
		const prefix = before.replace(/[-*+]|\d+[.)]/g, (mark) =>
			' '.repeat(mark.length)
		)
		const closes = (line: string) => {
			const text = withoutPrefix(line, prefix).trim()
			return (
				text.length >= fence.length && text === fence[0]!.repeat(text.length)
			)
		}
		let end = i + 1
		while (end < lines.length && !closes(lines[end]!)) end++
		if (language === STATS_LANGUAGE && end < lines.length) {
			blocks.push({
				start: i,
				end,
				prefix,
				source: lines
					.slice(i + 1, end)
					.map((line) => withoutPrefix(line, prefix))
					.join('\n'),
			})
		}
		i = end
	}
	return blocks
}

function withoutPrefix(line: string, prefix: string): string {
	if (line.startsWith(prefix)) return line.slice(prefix.length)
	// A blank line of a callout is often a bare `>`.
	return line.startsWith(prefix.trimEnd())
		? line.slice(prefix.trimEnd().length)
		: line.trimStart()
}

/** Where a drawn block was when it was drawn, to find it again to write it. */
export type BlockPlace = {
	source: string
	/** The first line of the part of the note it was drawn from, if known. */
	from: number | null
	/** Which one it is among the same blocks from there on. */
	nth: number
}

/** Live Preview hands a block of a list with its indent, Reading view without. */
const unindented = (source: string) =>
	source
		.trim()
		.split('\n')
		.map((line) => line.trim())
		.join('\n')

export function sameSource(a: string, b: string): boolean {
	return unindented(a) === unindented(b)
}

/**
 * The drawn block in the note as it is now. The text around it may have
 * changed since: it is the one of its place when that still holds the same
 * block, else the only one left with its text. Null when that is no longer
 * certain, so that a write never lands on another block.
 */
export function locateBlock(
	content: string,
	{ source, from, nth }: BlockPlace
): BlockLines | null {
	const same = findBlocks(content).filter((block) =>
		sameSource(block.source, source)
	)
	if (same.length === 1) return same[0]!
	if (from === null) return null
	return same.filter((block) => block.end >= from)[nth] ?? null
}

function blockText(source: string, prefix = ''): string[] {
	const fence = '```'
	return [`${fence}${STATS_LANGUAGE}`, ...source.split('\n'), fence].map(
		(line) => prefix + line
	)
}

/** A block to paste in a note. */
export function newBlock(source: string): string {
	return blockText(source).join('\n')
}

type BlockEdit = (content: string, place: BlockPlace) => string | null

function editLines(
	edit: (lines: string[], block: BlockLines) => string[]
): BlockEdit {
	return (content, place) => {
		const block = locateBlock(content, place)
		return block && edit(content.split('\n'), block).join('\n')
	}
}

/** The note with the block's options replaced; null when it is gone. */
export function replaceBlock(
	content: string,
	place: BlockPlace,
	source: string
): string | null {
	return editLines((lines, { start, end, prefix }) => [
		...lines.slice(0, start + 1),
		...source.split('\n').map((line) => prefix + line),
		...lines.slice(end),
	])(content, place)
}

/** The note with a copy of the block below it. */
export const duplicateBlock: BlockEdit = editLines(
	(lines, { end, prefix, source }) => [
		...lines.slice(0, end + 1),
		prefix.trimEnd(),
		...blockText(source, prefix),
		...lines.slice(end + 1),
	]
)

/** The note without the block, nor the blank line it leaves behind. */
export const deleteBlock: BlockEdit = editLines((lines, { start, end }) => {
	const blank = (line: string | undefined) =>
		line === undefined || /^[\s>]*$/.test(line)
	const after = blank(lines[start - 1]) && blank(lines[end + 1]) ? 2 : 1
	return [...lines.slice(0, start), ...lines.slice(end + after)]
})

/** Where the cursor goes after insertBlock: past the block, so that it draws. */
export function lineAfterInsertion(content: string, line: number): number {
	const block = findBlocks(content).find(({ end }) => end >= line)
	return block ? block.end + 1 : line
}

/**
 * The note with a new block at the cursor's line: in place of a blank line,
 * below any other, a blank line around it.
 */
export function insertBlock(
	content: string,
	line: number,
	source: string
): string {
	const lines = content.split('\n')
	const at = Math.min(Math.max(line, 0), lines.length - 1)
	const blank = (index: number) => (lines[index] ?? '').trim() === ''
	const before = lines.slice(0, blank(at) ? at : at + 1)
	const after = lines.slice(at + 1)
	return [
		...before,
		...(before.length && before[before.length - 1]!.trim() !== '' ? [''] : []),
		...blockText(source),
		...(after.length === 0 || after[0]!.trim() !== '' ? [''] : []),
		...after,
	].join('\n')
}
