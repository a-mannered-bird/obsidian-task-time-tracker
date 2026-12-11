/**
 * How many writes of one note are remembered until Obsidian reports them:
 * a write it never reports (the content did not change) must not stay
 * forever.
 */
const KEPT_PER_NOTE = 8

/**
 * The contents the plugin wrote to its notes, until each comes back as a
 * change of the note: a change holding one of them was made on this device.
 * Every write is kept, not only the last: two writes in a row (ending the day
 * writes its end, then ticks its tasks) can both be made before Obsidian
 * reports the first, which would otherwise pass for a change from outside
 * (a day's last limit then held without a celebration, CI 2026-12-11).
 */
export class OwnWrites {
	private pending = new Map<string, string[]>()

	/** The plugin is about to write `content` to the note at `path`. */
	expect(path: string, content: string): void {
		const contents = [...(this.pending.get(path) ?? []), content]
		this.pending.set(path, contents.slice(-KEPT_PER_NOTE))
	}

	/**
	 * Whether the note now holds a content the plugin wrote. That write and
	 * the ones before it are forgotten: Obsidian may report only the last of
	 * writes in quick succession.
	 */
	take(path: string, content: string): boolean {
		const contents = this.pending.get(path) ?? []
		const index = contents.lastIndexOf(content)
		if (index === -1) return false
		const later = contents.slice(index + 1)
		if (later.length) this.pending.set(path, later)
		else this.pending.delete(path)
		return true
	}

	forget(path: string): void {
		this.pending.delete(path)
	}
}
