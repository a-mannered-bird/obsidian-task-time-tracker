import type { SearchResult } from 'obsidian'
import { iconName, type ShownIcon } from './icons'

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
	/** The prepared search of what was typed; null while nothing is. */
	search: ((text: string) => SearchResult | null) | null
}

/**
 * The picker's sections: Current with None, Used, then All icons by name;
 * while searching, None and the matching icons, best first.
 */
export function iconSections({
	ids,
	current,
	used,
	search,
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
	const byName = [...ids].sort((a, b) => iconName(a).localeCompare(iconName(b)))
	if (search) {
		const matches = byName.flatMap((id) => {
			const result = search(iconName(id))
			return result ? [{ id, score: result.score }] : []
		})
		matches.sort((a, b) => b.score - a.score)
		return [
			{ title: null, cells: [none, ...matches.map(({ id }) => cell(id))] },
		]
	}
	const currentCells = current === null ? [none] : [cell(current), none]
	const seen = new Set(current === null ? [] : [current])
	const usedCells = used.flatMap(({ id, color }) => {
		if (seen.has(id) || !has.has(id)) return []
		seen.add(id)
		return [cell(id, color)]
	})
	return [
		{ title: 'Current', cells: currentCells },
		...(usedCells.length ? [{ title: 'Used', cells: usedCells }] : []),
		{ title: 'All icons', cells: byName.map((id) => cell(id)) },
	]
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
