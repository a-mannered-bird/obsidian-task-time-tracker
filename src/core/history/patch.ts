import { diffLines } from 'core/model/lineDiff'

/** Unchanged lines kept on each side of a hunk to find it again. */
const CONTEXT = 2

/** One run of changed lines of a write, with the unchanged lines around it. */
export type Hunk = {
	/** Index of the first changed line in the text before the write. */
	before: number
	/** Index of the first changed line in the text after the write. */
	after: number
	removed: string[]
	added: string[]
	above: string[]
	below: string[]
	/** Whether the hunk starts the note (no line above it). */
	atStart: boolean
	/** Whether the hunk ends the note (no line below it). */
	atEnd: boolean
}

/** What a write changed in a note, hunks in note order. */
export type Patch = Hunk[]

export type PatchDirection = 'forward' | 'reverse'

/** The hunks turning `before` into `after`. */
export function makePatch(before: string, after: string): Patch {
	const from = before.split('\n')
	const to = after.split('\n')
	// The diff is quadratic: only run it on what lies between the common
	// start and end, which is a few lines for a plugin write.
	let start = 0
	while (start < from.length && start < to.length && from[start] === to[start])
		start++
	let end = 0
	while (
		end < from.length - start &&
		end < to.length - start &&
		from[from.length - 1 - end] === to[to.length - 1 - end]
	)
		end++
	const diff = diffLines(
		from.slice(start, from.length - end),
		to.slice(start, to.length - end)
	)
	const runs: Run[] = []
	let i = start
	let j = start
	let changing = false
	for (const line of diff) {
		if (line.kind === 'same') {
			i++
			j++
			changing = false
			continue
		}
		if (!changing) runs.push({ before: i, after: j, removed: [], added: [] })
		changing = true
		const run = runs[runs.length - 1]!
		if (line.kind === 'removed') {
			run.removed.push(line.text)
			i++
		} else {
			run.added.push(line.text)
			j++
		}
	}
	// Context stops at the neighbouring hunks: a context line must never be
	// one another hunk changes, or applying one would hide the other.
	return runs.map((run, index) => {
		const previous = runs[index - 1]
		const next = runs[index + 1]
		const floor = previous ? previous.before + previous.removed.length : 0
		const endBefore = run.before + run.removed.length
		const ceiling = next ? next.before : from.length
		return {
			...run,
			above: from.slice(Math.max(floor, run.before - CONTEXT), run.before),
			below: from.slice(endBefore, Math.min(ceiling, endBefore + CONTEXT)),
			atStart: run.before === 0,
			atEnd: endBefore === from.length,
		}
	})
}

type Run = { before: number; after: number; removed: string[]; added: string[] }

/**
 * The note with the patch applied forward (redo) or in reverse (undo), or
 * null when a line the patch changed is no longer as it left it. Each hunk
 * is found by its changed lines and the unchanged lines around them, nearest
 * to where it was, so edits elsewhere in the note do not stand in the way.
 */
export function applyPatch(
	content: string,
	patch: Patch,
	direction: PatchDirection
): string | null {
	const lines = content.split('\n')
	let shift = 0
	for (const hunk of patch) {
		const [from, to] =
			direction === 'forward'
				? [hunk.removed, hunk.added]
				: [hunk.added, hunk.removed]
		const expected =
			(direction === 'forward' ? hunk.before : hunk.after) + shift
		const at = locate(lines, hunk, from, expected)
		if (at === null) return null
		lines.splice(at, from.length, ...to)
		shift = at - expected + to.length - from.length + shift
	}
	return lines.join('\n')
}

/** Where `core` sits in `lines` with the most of the hunk's context around it. */
function locate(
	lines: string[],
	hunk: Hunk,
	core: string[],
	expected: number
): number | null {
	let best: { at: number; score: number } | null = null
	for (let at = 0; at + core.length <= lines.length; at++) {
		if (!core.every((line, k) => lines[at + k] === line)) continue
		const score = contextScore(lines, hunk, at, at + core.length)
		if (
			!best ||
			score > best.score ||
			(score === best.score &&
				Math.abs(at - expected) < Math.abs(best.at - expected))
		)
			best = { at, score }
	}
	if (!best) return null
	// Blank or no lines alone say nothing about where the hunk was.
	const telling = core.some((line) => line.trim() !== '')
	return telling || best.score > 0 ? best.at : null
}

/** How many context lines (and note ends) match around `start`–`end`. */
function contextScore(
	lines: string[],
	hunk: Hunk,
	start: number,
	end: number
): number {
	let score = 0
	let above = 0
	while (
		above < hunk.above.length &&
		lines[start - 1 - above] === hunk.above[hunk.above.length - 1 - above]
	)
		above++
	score += above
	if (above === hunk.above.length && hunk.atStart && start - above === 0)
		score++
	let below = 0
	while (below < hunk.below.length && lines[end + below] === hunk.below[below])
		below++
	score += below
	if (below === hunk.below.length && hunk.atEnd && end + below === lines.length)
		score++
	return score
}
