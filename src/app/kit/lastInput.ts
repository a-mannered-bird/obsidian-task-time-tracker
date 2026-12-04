const SETTLE_MS = 1000

/**
 * Runs once nothing was clicked or typed in the element for a second, so that
 * what moves its content does not move it from under the next click. Returns
 * the cancel.
 */
export function afterLastInput(el: HTMLElement, run: () => void): () => void {
	const { win } = el
	const stop = () => {
		win.clearTimeout(timer)
		el.removeEventListener('pointerdown', restart)
		el.removeEventListener('keydown', restart)
	}
	const finish = () => {
		stop()
		run()
	}
	const restart = () => {
		win.clearTimeout(timer)
		timer = win.setTimeout(finish, SETTLE_MS)
	}
	let timer = win.setTimeout(finish, SETTLE_MS)
	el.addEventListener('pointerdown', restart)
	el.addEventListener('keydown', restart)
	return stop
}
