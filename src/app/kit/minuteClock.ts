import type { Plugin } from 'obsidian'

const TICK_MS = 60 * 1000

/**
 * One clock for the plugin, so a goal's ring fills on the same tick that
 * plays its sound. It also ticks when the window gets the focus back, as
 * timers of a background window may be throttled.
 */
export class MinuteClock {
	private listeners = new Set<(now: Date) => void>()

	register(plugin: Plugin): void {
		const tick = () => {
			const now = new Date()
			for (const listener of this.listeners) listener(now)
		}
		plugin.registerInterval(window.setInterval(tick, TICK_MS))
		plugin.registerDomEvent(window, 'focus', tick)
	}

	/** Returns the unsubscribe. */
	onTick(listener: (now: Date) => void): () => void {
		this.listeners.add(listener)
		return () => this.listeners.delete(listener)
	}
}
