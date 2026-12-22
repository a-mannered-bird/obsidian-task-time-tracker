type PinchHandlers = {
	/** Two fingers landed, their middle at this height of the window. */
	onstart: (middle: number) => void
	/**
	 * The fingers moved, at most once per frame: how many times further apart
	 * than when they landed, and where their middle is now.
	 */
	onpinch: (ratio: number, middle: number) => void
	/** Fewer than two fingers are left; the last `onpinch` may still follow. */
	onend?: () => void
}

function spreadOf([a, b]: Touch[]): number {
	return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0
}

function middleOf([a, b]: Touch[]): number {
	return a && b ? (a.clientY + b.clientY) / 2 : 0
}

/**
 * Tells of two-finger pinches on an element, whose `touch-action` must leave
 * them to the page (`pan-y`). Returns what stops it.
 *
 * Moves are told from the landing, not step by step: the fingers' moves
 * arrive one at a time, so their middle wobbles between frames, and zooms
 * around wobbling anchors add up to a drift.
 */
export function listenToPinch(
	element: HTMLElement,
	{ onstart, onpinch, onend }: PinchHandlers
): () => void {
	let landed: { spread: number; targets: EventTarget[] } | null = null
	let frame = 0

	function onTouchStart(event: TouchEvent) {
		if (event.touches.length !== 2) return
		const touches = Array.from(event.touches)
		const spread = spreadOf(touches)
		if (spread === 0) return
		forgetTargets()
		landed = { spread, targets: touches.map((touch) => touch.target) }
		// A touch keeps the target it landed on, even one the zoom removes
		// from the page (a label redrawn with more room): its events then no
		// longer reach the element.
		for (const target of landed.targets) {
			target.addEventListener('touchmove', onMove, { passive: false })
			target.addEventListener('touchend', onTouchEnd)
			target.addEventListener('touchcancel', onTouchEnd)
		}
		onstart(middleOf(touches))
	}

	function onTouchMove(event: TouchEvent) {
		if (!landed || event.touches.length < 2) return
		if (event.cancelable) event.preventDefault()
		const touches = Array.from(event.touches)
		const ratio = spreadOf(touches) / landed.spread
		const middle = middleOf(touches)
		// One per frame: each zoom sets the scroll from the layout the previous
		// one left, so two in a frame would anchor off target.
		window.cancelAnimationFrame(frame)
		frame = window.requestAnimationFrame(() => onpinch(ratio, middle))
	}

	function onMove(event: Event) {
		if (event instanceof TouchEvent) onTouchMove(event)
	}

	function onTouchEnd(event: Event) {
		if (!landed) return
		if (event instanceof TouchEvent && event.touches.length >= 2) return
		// The frame still pending carries the pinch's last step: it lands.
		forgetTargets()
		onend?.()
	}

	function forgetTargets() {
		for (const target of landed?.targets ?? []) {
			target.removeEventListener('touchmove', onMove)
			target.removeEventListener('touchend', onTouchEnd)
			target.removeEventListener('touchcancel', onTouchEnd)
		}
		landed = null
	}

	element.addEventListener('touchstart', onTouchStart, { passive: true })
	// There from the start, and not passive: a browser may ignore a
	// preventDefault from a listener added once the fingers have landed.
	element.addEventListener('touchmove', onTouchMove, { passive: false })
	return () => {
		window.cancelAnimationFrame(frame)
		forgetTargets()
		element.removeEventListener('touchstart', onTouchStart)
		element.removeEventListener('touchmove', onTouchMove)
	}
}
