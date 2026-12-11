import { categoryLabel, type IconMetadata } from './iconMetadata'
import { iconName, type ShownIcon } from './icons'
import { prepareWordSearch, type TextSearch } from './wordSearch'

/**
 * A cell of the icon picker. Only the icons of Used carry a color, that of
 * what uses them; the others preview the color of what is edited.
 */
export type IconCell =
	| { kind: 'none'; current: boolean }
	| {
			kind: 'icon'
			id: string
			color?: string
			current: boolean
			/** False only for the current icon, kept though this device lacks it. */
			available: boolean
	  }

export type IconSection = {
	/** Null for the matches of a search, shown as one list. */
	title: string | null
	cells: IconCell[]
}

export type IconPickerInput = {
	/** The Lucide icons this device has. */
	ids: string[]
	/** The icon set, null for none. */
	current: string | null
	/** The icons of the other tags and metrics, in their colors. */
	used: ShownIcon[]
	/** Icons not offered: editor controls, badge variants, duplicates. */
	hidden: (id: string) => boolean
	/** Lucide's tags and categories of an icon; none for one it lacks. */
	metadata: (id: string) => IconMetadata | undefined
	/** What was typed. */
	query: string
	/** The fuzzy matcher of one word, run on the names. */
	prepareWord: (word: string) => TextSearch
}

/**
 * The picker's sections: Current with None, Used, then a section per
 * category, by label, and Other for the icons Lucide gives none, each by
 * name. An icon in several categories shows in each, as on Lucide's site.
 * Hidden icons are left out of the categories and the search, never out
 * of Current or Used: they are already set, and stay valid.
 * While searching, None and the icons matching every word typed, in three
 * tiers: names having words that start with each, best first; then, by
 * name, icons whose tags or category labels complete the words; last, the
 * names matching fuzzily only, best first. A fuzzy match alone is too
 * loose to come before a tag: "gym" spells out "gallery thumbnails".
 */
export function iconSections({
	ids,
	current,
	used,
	hidden,
	metadata,
	query,
	prepareWord,
}: IconPickerInput): IconSection[] {
	const has = new Set(ids)
	const none: IconCell = { kind: 'none', current: current === null }
	const cell = (id: string, color?: string): IconCell => ({
		kind: 'icon',
		id,
		...(color && { color }),
		current: id === current,
		available: has.has(id),
	})
	const sorted = ids
		.filter((id) => !hidden(id))
		.sort((a, b) => iconName(a).localeCompare(iconName(b)))
	const words = query.toLowerCase().split(/\s+/).filter(Boolean)
	if (words.length) {
		const search = prepareWordSearch(query, prepareWord)
		const byName: Scored[] = []
		const byTag: string[] = []
		const fuzzy: Scored[] = []
		for (const id of sorted) {
			const name = iconName(id)
			const score = search(name)?.score
			if (score !== undefined && startsEveryWord(words, wordsOf(name))) {
				byName.push({ id, score })
			} else if (startsEveryWord(words, searchWords(id, metadata(id)))) {
				byTag.push(id)
			} else if (score !== undefined) {
				fuzzy.push({ id, score })
			}
		}
		const matches = [...best(byName), ...byTag, ...best(fuzzy)]
		return [{ title: null, cells: [none, ...matches.map((id) => cell(id))] }]
	}
	const currentCells = current === null ? [none] : [cell(current), none]
	const seen = new Set(current === null ? [] : [current])
	const usedCells = used.flatMap(({ id, color }) => {
		if (seen.has(id) || !has.has(id)) return []
		seen.add(id)
		return [cell(id, color)]
	})
	const uncategorized = sorted.filter((id) => !metadata(id)?.categories.length)
	return [
		{ title: 'Current', cells: currentCells },
		...(usedCells.length ? [{ title: 'Used', cells: usedCells }] : []),
		...[
			...byCategory(sorted, metadata),
			...(uncategorized.length ? [{ title: 'Other', ids: uncategorized }] : []),
		].map(({ title, ids }) => ({ title, cells: ids.map((id) => cell(id)) })),
	]
}

/** The icons, in their order, under each of their categories, by label. */
function byCategory(
	ids: string[],
	metadata: (id: string) => IconMetadata | undefined
): { title: string; ids: string[] }[] {
	const inCategory = new Map<string, string[]>()
	for (const id of ids) {
		for (const category of metadata(id)?.categories ?? []) {
			const list = inCategory.get(category)
			if (list) list.push(id)
			else inCategory.set(category, [id])
		}
	}
	return [...inCategory]
		.map(([category, ids]) => ({ title: categoryLabel(category), ids }))
		.sort((a, b) => a.title.localeCompare(b.title))
}

type Scored = { id: string; score: number }

const best = (scored: Scored[]) =>
	scored.sort((a, b) => b.score - a.score).map(({ id }) => id)

const wordsOf = (text: string) => text.toLowerCase().split(/[\s-]+/)

/** The words an icon is found by: its name's, its tags', its categories'. */
function searchWords(id: string, metadata: IconMetadata | undefined): string[] {
	return [
		iconName(id),
		...(metadata?.tags ?? []),
		...(metadata?.categories.map(categoryLabel) ?? []),
	].flatMap(wordsOf)
}

function startsEveryWord(typed: string[], words: string[]): boolean {
	return typed.every((part) => words.some((word) => word.startsWith(part)))
}

export type GridMove = 'left' | 'right' | 'up' | 'down'

/**
 * The cell an arrow moves to, by its index across all sections. Each
 * section starts a row; left and right run through the cells in order, up
 * and down keep the column, or the row's last cell when it is shorter.
 * At an edge the cell stays.
 */
export function moveInGrid(
	sectionSizes: number[],
	columns: number,
	at: number,
	move: GridMove
): number {
	const total = sectionSizes.reduce((sum, size) => sum + size, 0)
	if (total === 0) return at
	if (move === 'left') return Math.max(0, at - 1)
	if (move === 'right') return Math.min(total - 1, at + 1)
	const rows: { start: number; length: number }[] = []
	let start = 0
	for (const size of sectionSizes) {
		for (let offset = 0; offset < size; offset += columns) {
			rows.push({
				start: start + offset,
				length: Math.min(columns, size - offset),
			})
		}
		start += size
	}
	const row = rows.findIndex((r) => at >= r.start && at < r.start + r.length)
	const target = rows[move === 'up' ? row - 1 : row + 1]
	if (row < 0 || !target) return at
	const column = at - rows[row]!.start
	return target.start + Math.min(column, target.length - 1)
}

/** Where a drawn section lies in the scrolled list, in pixels. */
export type SectionSpan = { top: number; bottom: number }

/**
 * The section the jump menu names as the list scrolls: the last one
 * starting at or above the top of the view. At the end of the list, the
 * one jumped to stays named while it is in view: a section near the end
 * cannot scroll up to the top, so the one above would take its name.
 */
export function sectionInView(
	spans: SectionSpan[],
	view: { top: number; height: number; atEnd: boolean },
	named: number
): number {
	const chosen = spans[named]
	if (
		view.atEnd &&
		chosen &&
		chosen.bottom > view.top &&
		chosen.top < view.top + view.height
	) {
		return named
	}
	let at = 0
	spans.forEach((span, index) => {
		if (span.top <= view.top + 1) at = index
	})
	return at
}
