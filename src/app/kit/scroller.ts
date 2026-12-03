import { popoverPlace } from 'core/model/popover'

/** The nearest ancestor that scrolls vertically, or the document. */
export function findScroller(element: HTMLElement): HTMLElement {
	for (let node = element.parentElement; node; node = node.parentElement) {
		const { overflowY } = getComputedStyle(node)
		if (overflowY === 'auto' || overflowY === 'scroll') return node
	}
	return document.documentElement
}

/** Gap kept between a fitted popover and the edge of its scroller. */
const FIT_MARGIN_PX = 8

/**
 * Svelte action capping a popover's height to the room left below its top
 * in the scroller, which clips it otherwise. The room is measured again
 * whenever the scroller resizes: on mobile, it shrinks once the keyboard
 * opens, which happens after the popover shows.
 */
export function fitInScroller(el: HTMLElement) {
	const scroller = findScroller(el)
	const fit = () => {
		const room =
			scroller.getBoundingClientRect().bottom -
			el.getBoundingClientRect().top -
			FIT_MARGIN_PX
		el.style.setProperty('--fit-height', `${Math.max(room, 0)}px`)
	}
	const observer = new ResizeObserver(fit)
	observer.observe(scroller)
	fit()
	return {
		destroy() {
			observer.disconnect()
		},
	}
}

/**
 * Svelte action opening a popover above or below its parent, wherever the
 * scroller shows it whole, by setting `data-side` and `--fit-height`. The
 * parent is scrolled into view first: on mobile, the keyboard can open over
 * it. Placed again when the scroller or the popover's content resizes.
 */
export function placeInScroller(el: HTMLElement) {
	const anchor = el.parentElement
	if (!anchor) return
	const scroller = findScroller(el)
	const place = () => {
		const box = scroller.getBoundingClientRect()
		// The bottom padding keeps the end of the list clear of what overlays
		// the scroller there: the status bar, a phone's safe area.
		const covered = parseFloat(getComputedStyle(scroller).paddingBottom) || 0
		const view = {
			top: box.top + FIT_MARGIN_PX,
			bottom: box.bottom - Math.max(covered, FIT_MARGIN_PX),
		}
		const row = anchor.getBoundingClientRect()
		if (row.bottom > view.bottom) scroller.scrollTop += row.bottom - view.bottom
		else if (row.top < view.top) scroller.scrollTop -= view.top - row.top
		const { side, room } = popoverPlace(
			anchor.getBoundingClientRect(),
			// Its whole height, whatever the current cap.
			el.scrollHeight + el.offsetHeight - el.clientHeight,
			view
		)
		el.dataset.side = side
		el.style.setProperty('--fit-height', `${room}px`)
	}
	const observer = new ResizeObserver(place)
	observer.observe(scroller)
	observer.observe(el)
	place()
	return {
		destroy() {
			observer.disconnect()
		},
	}
}
