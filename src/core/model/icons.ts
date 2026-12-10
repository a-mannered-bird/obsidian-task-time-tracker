import type { TagMapping } from 'core/model/types/tags'
import { tagColor } from './chartColors'

/**
 * Only Lucide's icons are offered: they share one stroke style drawn in
 * `currentColor`, so they take the color of what they stand for.
 */
const LUCIDE = 'lucide-'

/**
 * Whether Obsidian has the icon on this device: a Lucide rename, or a
 * setting synced from a newer Obsidian, can name one it lacks.
 */
export type IconAvailable = (id: string) => boolean

/** An icon to draw; without a color, in the muted text color. */
export type ShownIcon = { id: string; color?: string }

/** Before a picker's row creating what was typed. */
export const CREATE_ICON: ShownIcon = { id: 'lucide-plus' }

/** A label as an icon beside its text, the icon drawn by the UI. */
export type IconLabel = { icon: ShownIcon | null; text: string }

export function isLucideIcon(id: string): boolean {
	return id.startsWith(LUCIDE) && id.length > LUCIDE.length
}

/** The icon's name as shown: `lucide-heart-pulse` reads `heart pulse`. */
export function iconName(id: string): string {
	const name = id.startsWith(LUCIDE) ? id.slice(LUCIDE.length) : id
	return name.replace(/-/g, ' ')
}

/**
 * An icon setting as loaded: a Lucide id is kept, even one this device
 * lacks (another device or the next Obsidian may have it); anything else,
 * such as the emojis of older settings, is dropped.
 */
export function readIcon(value: unknown): string | undefined {
	return typeof value === 'string' && isLucideIcon(value) ? value : undefined
}

/**
 * The icon of the first of the tags, in the line's order, having one this
 * device can draw, in that tag's color.
 */
export function tagIcon(
	tags: string[],
	mappings: TagMapping[],
	available: IconAvailable
): ShownIcon | null {
	for (const tag of tags) {
		const id = mappings.find((mapping) => mapping.tag === tag)?.icon
		if (id && available(id)) {
			const color = tagColor(tag, mappings)
			return color ? { id, color } : { id }
		}
	}
	return null
}
