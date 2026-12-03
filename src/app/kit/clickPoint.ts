/**
 * Where to open a menu for a click: at the pointer, or under the control
 * pressed from the keyboard, whose click has no position.
 */
export function clickPoint(event: MouseEvent): { x: number; y: number } {
	if (event.detail === 0 && event.target instanceof HTMLElement) {
		const { left, bottom } = event.target.getBoundingClientRect()
		return { x: left, y: bottom }
	}
	return { x: event.clientX, y: event.clientY }
}
