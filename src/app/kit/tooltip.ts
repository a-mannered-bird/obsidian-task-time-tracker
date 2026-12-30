import { displayTooltip, type TooltipPlacement } from 'obsidian'
import { plainLine, type RichLine } from 'core/model/richText'

const LABEL = 'aria-label'
const TOOLTIP_CLASS = 'task-time-tracker-tooltip'

/** What a tap acts on, so that it shows no tooltip there. */
const CONTROLS =
	'button, a, input, select, textarea, label, [role="button"], [role="option"]'
/** Beyond these, a touch is a swipe or a long press, not a tap. */
const TAP_MAX_PX = 10
const TAP_MAX_MS = 500

/** A tooltip line set apart from the others, smaller and in italics. */
export type TooltipAside = { aside: string }

/** A tooltip line in the warning color. */
type TooltipWarning = { warning: string }

type TooltipLine = string | TooltipAside | TooltipWarning | RichLine

/** Lines shown in the tooltip; null ones are skipped. */
export type TooltipHint = () => (TooltipLine | null)[]

/**
 * Svelte action: show a tooltip as soon as the pointer is over the element,
 * rather than after Obsidian's default delay, with the hint's lines.
 *
 * A button showing text shows the hint alone, its text already saying what
 * it is; an icon-only button shows its aria-label above the hint, being
 * otherwise unnamed on screen, unless the hint starts with that label
 * itself (plain, or rich to show it bold) or lists its comma-separated
 * parts, one per line. The lines are read when the pointer enters, so
 * they are current.
 *
 * On a touch screen a tap shows it, unless the tap acts on a control; a
 * disabled control does nothing, so it shows its tooltip too. The next tap
 * anywhere closes it (Obsidian does that), and so does scrolling.
 *
 * Obsidian's own tooltip shows the aria-label as plain text; this one is
 * built as a fragment, so an aside line can be styled. The element opts
 * out of Obsidian's (`--no-tooltip`, which it checks before showing one)
 * and keeps its aria-label untouched as its accessible name.
 */
export function instantTooltip(el: HTMLElement, hint?: TooltipHint) {
	let currentHint = hint
	let hovered = false
	let shownLine: Element | null = null
	let touchStart: PointerEvent | null = null
	let tapTimer: number | undefined
	el.addClass('task-time-tracker-own-tooltip')
	// Obsidian hides tooltips when the pointer leaves an element carrying
	// an aria-label, and only then: a text button gets its text as one.
	if (!el.hasAttribute(LABEL)) {
		const text = el.textContent?.trim()
		if (text) el.setAttribute(LABEL, text)
	}

	const lines = (): TooltipLine[] => {
		const extra = (currentHint?.() ?? []).filter((line) => line !== null)
		const showsText = Boolean(el.textContent?.trim())
		const label = el.getAttribute(LABEL)
		const [first] = extra
		const firstText =
			typeof first === 'string'
				? first
				: Array.isArray(first)
					? plainLine(first)
					: null
		const startsWithLabel = firstText === label
		// A badge standing for several goals is labelled by their list, which
		// its hint shows one per line.
		const listsLabel = extra.filter(isText).join(', ') === label
		return showsText || !label || startsWithLabel || listsLabel
			? extra
			: [label, ...extra]
	}
	const display = (shown: TooltipLine[], placement: TooltipPlacement) => {
		const fragment = tooltipContent(shown)
		shownLine = fragment.firstElementChild
		// Delay 0 shows it at once, before Obsidian's listener on the body
		// runs; any delay would be a timer that listener cancels.
		displayTooltip(el, fragment, {
			delay: 0,
			classes: [TOOLTIP_CLASS],
			placement,
		})
	}
	const show = () => {
		const shown = lines()
		if (shown.length === 0) return
		display(shown, 'bottom')
		// At the bottom of the window, Obsidian moves the tooltip up over the
		// element and its neighbors instead of placing it above them.
		const tooltip = shownLine?.closest('.tooltip')
		if (tooltip && covers(tooltip, el)) display(shown, 'top')
	}

	// The label can change while the pointer is over the element (a time
	// set from the button under it).
	const observer = new MutationObserver(() => {
		if (hovered) show()
	})
	observer.observe(el, { attributes: true, attributeFilter: [LABEL] })
	// Not pointerenter: Obsidian handles tooltips from a pointerover
	// listener on the body, which this one must precede.
	const enter = (event: PointerEvent) => {
		// A touch shows it on tap instead, see release.
		if (event.pointerType !== 'mouse') return
		hovered = true
		show()
	}
	const leave = () => {
		hovered = false
	}
	const actsOnTap = () =>
		!el.matches(':disabled') && el.closest(CONTROLS) !== null
	const press = (event: PointerEvent) => {
		touchStart = event.pointerType !== 'mouse' && event.isPrimary ? event : null
	}
	const release = (event: PointerEvent) => {
		const start = touchStart
		touchStart = null
		if (!start || start.pointerId !== event.pointerId || actsOnTap()) return
		const moved = Math.hypot(
			event.clientX - start.clientX,
			event.clientY - start.clientY
		)
		if (moved > TAP_MAX_PX || event.timeStamp - start.timeStamp > TAP_MAX_MS)
			return
		// Obsidian closes any tooltip on this same event, once it reaches the
		// body.
		tapTimer = window.setTimeout(() => {
			show()
			el.doc.addEventListener('scroll', closeTapped, {
				capture: true,
				once: true,
			})
		})
	}
	const closeTapped = () => {
		window.clearTimeout(tapTimer)
		el.doc.removeEventListener('scroll', closeTapped, { capture: true })
		// Obsidian has no call to close a tooltip.
		shownLine?.closest('.tooltip')?.remove()
		shownLine = null
	}
	el.addEventListener('pointerdown', press)
	el.addEventListener('pointerup', release)
	el.addEventListener('pointerover', enter)
	el.addEventListener('pointerleave', leave)
	return {
		update(next?: TooltipHint) {
			currentHint = next
		},
		destroy() {
			observer.disconnect()
			if (tapTimer !== undefined) closeTapped()
			el.removeEventListener('pointerdown', press)
			el.removeEventListener('pointerup', release)
			el.removeEventListener('pointerover', enter)
			el.removeEventListener('pointerleave', leave)
		},
	}
}

/** Whether the tooltip, placed below the element, reaches up over it. */
function covers(tooltip: Element, el: HTMLElement): boolean {
	return tooltip.getBoundingClientRect().top < el.getBoundingClientRect().bottom
}

function tooltipContent(lines: readonly TooltipLine[]): DocumentFragment {
	const fragment = new DocumentFragment()
	for (const line of lines) {
		if (typeof line === 'string') fragment.createDiv({ text: line })
		else if (Array.isArray(line)) appendRichLine(fragment.createDiv(), line)
		else if ('warning' in line)
			fragment.createDiv({
				text: line.warning,
				cls: 'task-time-tracker-tooltip-warning',
			})
		else
			fragment.createDiv({
				text: line.aside,
				cls: 'task-time-tracker-tooltip-aside',
			})
	}
	return fragment
}

function appendRichLine(parent: HTMLElement, line: RichLine) {
	if (line.some((run) => run.clamp)) {
		parent.addClass('task-time-tracker-tooltip-clamped')
	}
	for (const { text, strong, accent, italic, underline } of line) {
		if (!strong && !accent && !italic && !underline) {
			parent.appendText(text)
			continue
		}
		parent.createEl(strong ? 'strong' : underline ? 'u' : 'span', {
			text,
			cls: [
				...(accent ? ['task-time-tracker-tooltip-accent'] : []),
				...(italic ? ['task-time-tracker-tooltip-italic'] : []),
			],
		})
	}
}

function isText(line: TooltipLine): line is string {
	return typeof line === 'string'
}
