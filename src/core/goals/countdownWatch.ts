import { warningMinutes, type WarningThreshold } from './warningThresholds'

/** Something a running clock uses up: a time goal's target, an estimate. */
export type Countdown = {
	id: string
	/** In minutes; null when there is nothing to count down to. */
	target: number | null
	/** Minutes left before the target; negative once past it. */
	left: number | null
	/** A clock counting toward it runs. */
	running: boolean
	/** Not crossed or finished yet: what is over warns no more. */
	open: boolean
}

export type CountdownWarning<T extends Countdown> = {
	item: T
	/** Whole minutes left, rounded up: what the notice says. */
	left: number
}

/**
 * The warnings given so far, by note and countdown: the minutes left of each
 * threshold passed. A note met for the first time warns at once when a
 * clock runs inside a threshold, as Obsidian starting then is like a clock
 * started there.
 */
export class CountdownWatch {
	private given = new Map<string, Map<string, Set<number>>>()

	knows(path: string): boolean {
		return this.given.has(path)
	}

	/**
	 * The countdowns warning now. A threshold warns when its running clock
	 * reaches it, or a clock starts past it; one reached by the change of the
	 * note alone (a target lowered, a clock line edited) is only marked as
	 * given, the number being in view. `before` holds the countdowns as the
	 * note was before this change, read at the same time: a tick passes none.
	 * Several thresholds reached at once warn once, as the nearest. One
	 * warns again once the time left goes back above it.
	 */
	observe<T extends Countdown>(
		path: string,
		items: readonly T[],
		before: readonly Countdown[] | null,
		thresholds: (item: T) => WarningThreshold[]
	): CountdownWarning<T>[] {
		const known = this.given.get(path)
		const given = known ?? new Map<string, Set<number>>()
		this.given.set(path, given)
		const warnings: CountdownWarning<T>[] = []
		for (const item of items) {
			const { id, left, target } = item
			if (left === null || target === null) continue
			const marks = given.get(id) ?? new Set<number>()
			given.set(id, marks)
			for (const mark of marks) if (mark < left) marks.delete(mark)
			if (!item.running) continue
			const reached = warningMinutes(thresholds(item), target).filter(
				(mark) => mark >= left && !marks.has(mark)
			)
			if (reached.length === 0) continue
			for (const mark of reached) marks.add(mark)
			if (!item.open) continue
			const was = before?.find((other) => other.id === id)
			if (known && before && !was) continue
			const leftBefore = was?.running ? was.left : null
			const byTime = reached.some(
				(mark) => leftBefore === null || leftBefore <= mark
			)
			if (byTime) warnings.push({ item, left: Math.ceil(left) })
		}
		return warnings
	}

	forget(path: string): void {
		this.given.delete(path)
	}
}
