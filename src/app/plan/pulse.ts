/**
 * Svelte action pulsing the element each time `count` goes up, and when it
 * appears with one: a task just planned may get its layer only once the note
 * is read again. 0 never pulses.
 */
export function pulse(el: HTMLElement, count: number) {
	let animation: Animation | null = null
	const play = () => {
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
		animation?.cancel()
		animation = el.animate(
			{ opacity: [1, 0.35, 1] },
			{
				id: 'task-time-tracker-pulse',
				duration: 600,
				iterations: 3,
				easing: 'ease-in-out',
			}
		)
	}
	if (count > 0) play()
	return {
		update(next: number) {
			if (next > count) play()
			count = next
		},
	}
}
