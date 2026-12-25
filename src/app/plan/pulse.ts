/**
 * Svelte action pulsing the element each time `count` goes up. Not when it
 * appears: a layer coming back would replay the pulse of a task added earlier.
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
	return {
		update(next: number) {
			if (next > count) play()
			count = next
		},
	}
}
