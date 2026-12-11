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
	/** Lucide's tags and categories of an icon; none for one it lacks. */
	metadata: (id: string) => IconMetadata | undefined
	/** The category browsed, null for all icons. */
	category: string | null
	/** What was typed. */
	query: string
	/** The fuzzy matcher of one word, run on the names. */
	prepareWord: (word: string) => TextSearch
}

/**
 * The picker's sections: Current with None, Used, then the icons by name:
 * those of the category browsed, or without one a section per category,
 * by label, and Other for the icons Lucide gives none. An icon in several
 * categories shows in each, as on Lucide's site. While searching, None
 * and the icons of that category matching every word typed, in three
 * tiers: names having words that start with each, best first; then, by
 * name, icons whose tags or category labels complete the words; last, the
 * names matching fuzzily only, best first. A fuzzy match alone is too
 * loose to come before a tag: "gym" spells out "gallery thumbnails".
 */
export function iconSections({
	ids,
	current,
	used,
	metadata,
	category,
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
	const browsed = (
		category === null
			? [...ids]
			: ids.filter((id) => metadata(id)?.categories.includes(category))
	).sort((a, b) => iconName(a).localeCompare(iconName(b)))
	const words = query.toLowerCase().split(/\s+/).filter(Boolean)
	if (words.length) {
		const search = prepareWordSearch(query, prepareWord)
		const byName: Scored[] = []
		const byTag: string[] = []
		const fuzzy: Scored[] = []
		for (const id of browsed) {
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
	const uncategorized = category === null ? other(browsed, metadata) : []
	const browsing =
		category === null
			? [
					...byCategory(browsed, metadata),
					...(uncategorized.length
						? [{ title: 'Other', ids: uncategorized }]
						: []),
				]
			: [{ title: categoryLabel(category), ids: browsed }]
	return [
		{ title: 'Current', cells: currentCells },
		...(usedCells.length ? [{ title: 'Used', cells: usedCells }] : []),
		...browsing.map(({ title, ids }) => ({
			title,
			cells: ids.map((id) => cell(id)),
		})),
	]
}

/** The icons, in their order, under each of their categories, by label. */
function byCategory(
	ids: string[],
	metadata: (id: string) => IconMetadata | undefined
): { id: string; title: string; ids: string[] }[] {
	const inCategory = new Map<string, string[]>()
	for (const id of ids) {
		for (const category of metadata(id)?.categories ?? []) {
			const list = inCategory.get(category)
			if (list) list.push(id)
			else inCategory.set(category, [id])
		}
	}
	return [...inCategory]
		.map(([id, ids]) => ({ id, title: categoryLabel(id), ids }))
		.sort((a, b) => a.title.localeCompare(b.title))
}

/** The icons Lucide puts in no category, such as those newer than its data. */
function other(
	ids: string[],
	metadata: (id: string) => IconMetadata | undefined
): string[] {
	return ids.filter((id) => !metadata(id)?.categories.length)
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

export type IconCategory = { id: string; label: string; count: number }

/** The categories having icons on this device, by label, with their counts. */
export function iconCategories(
	ids: string[],
	metadata: (id: string) => IconMetadata | undefined
): IconCategory[] {
	return byCategory(ids, metadata).map(({ id, title, ids }) => ({
		id,
		label: title,
		count: ids.length,
	}))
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
