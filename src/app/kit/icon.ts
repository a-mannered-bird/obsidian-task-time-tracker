import { getIconIds, setIcon, type IconName } from 'obsidian'
import {
	isLucideIcon,
	type IconAvailable,
	type ShownIcon,
} from 'core/model/icons'

/** Svelte action rendering an Obsidian (Lucide) icon inside the element. */
export function icon(el: HTMLElement, name: IconName) {
	setIcon(el, name)
	return {
		update(next: IconName) {
			setIcon(el, next)
		},
	}
}

let lucide: string[] | null = null
let lucideSet: Set<string> | null = null

/**
 * The Lucide icons of this Obsidian, offered for tags and metrics. Read
 * once: the set is Obsidian's own and does not change while it runs.
 */
export function lucideIcons(): string[] {
	return (lucide ??= getIconIds().filter(isLucideIcon))
}

export const iconAvailable: IconAvailable = (id) =>
	(lucideSet ??= new Set(lucideIcons())).has(id)

/** A label's icon before its text, in its color (muted without one). */
export function prependLabelIcon(el: HTMLElement, shown: ShownIcon): void {
	const span = el.createSpan({ cls: 'task-time-tracker-label-icon' })
	if (shown.color) span.style.setProperty('--icon-color', shown.color)
	setIcon(span, shown.id)
	el.prepend(span)
}
