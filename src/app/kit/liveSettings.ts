import { createSubscriber } from 'svelte/reactivity'

/**
 * The plugin settings for Svelte components: the object is a plain one, so a
 * component reading it directly keeps what it showed when a manager, a menu
 * or a command changes it.
 *
 * Derive the field, not the object: saving replaces changed fields and keeps
 * the object, so `$derived(live.current.tagMappings)` updates on its change
 * alone.
 */
export class LiveSettings<Settings> {
	private update: (() => void) | null = null
	private readonly subscribe = createSubscriber((update) => {
		this.update = update
		return () => (this.update = null)
	})

	constructor(private read: () => Settings) {}

	get current(): Settings {
		this.subscribe()
		return this.read()
	}

	/** Call when the settings may have changed. */
	changed(): void {
		this.update?.()
	}
}
