/**
 * Tells the views that notes changed. They recompute what they show from all
 * the notes at once, too much to do for each note of a vault-wide run: while
 * held, the changes add up to a single call.
 */
export class ViewUpdates {
	private listeners = new Set<() => void>()
	private holds = 0
	private missed = false

	/** Returns the unsubscribe function. */
	onChange(listener: () => void): () => void {
		this.listeners.add(listener)
		return () => this.listeners.delete(listener)
	}

	notify(): void {
		if (this.holds > 0) {
			this.missed = true
			return
		}
		for (const listener of this.listeners) listener()
	}

	/** Hold the calls back until the returned function is called. */
	hold(): () => void {
		this.holds++
		let released = false
		return () => {
			if (released) return
			released = true
			this.holds--
			if (this.holds > 0 || !this.missed) return
			this.missed = false
			this.notify()
		}
	}
}
