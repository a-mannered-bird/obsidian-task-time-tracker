/** How long the vault stays quiet before the alerts trust its notes. */
export const SYNC_QUIET_MS = 5_000
/** The longest wait, for a vault that keeps changing. */
export const SYNC_WAIT_MAX_MS = 60_000
/**
 * A minute tick this late after the last one: the device was asleep (or
 * the app in the background), and a sync is probably on its way.
 */
export const WAKE_GAP_MS = 3 * 60_000

/**
 * The goal alerts' wait for sync after a start or a wake: the notes may
 * be stale then (a clock stopped on another device still runs here), so
 * nothing alerts until the vault has been quiet for a moment. A change
 * made on this device ends the wait, the user acting on what they see.
 * Times are epoch ms.
 */
export class SyncWait {
	private waiting: { since: number; lastActivity: number } | null
	private lastTick: number
	private missedFrom: number | null

	/** Waits from the start; `lastAwake` is the last tick of the last run. */
	constructor(now: number, lastAwake: number | null) {
		this.waiting = { since: now, lastActivity: now }
		this.lastTick = now
		this.missedFrom = lastAwake
	}

	get isWaiting(): boolean {
		return this.waiting !== null
	}

	/**
	 * When the device was last awake before the current wait (or the last
	 * one): the crossings since then were missed. Null when not known.
	 */
	get missedSince(): number | null {
		return this.missedFrom
	}

	/** A minute tick; true when it shows the device woke up, starting a wait. */
	tick(now: number): boolean {
		const last = this.lastTick
		this.lastTick = Math.max(last, now)
		if (now - last <= WAKE_GAP_MS) return false
		this.missedFrom = last
		this.waiting = { since: now, lastActivity: now }
		return true
	}

	/** Something in the vault changed: the wait goes on. */
	activity(now: number): void {
		if (this.waiting) this.waiting.lastActivity = now
	}

	/** When the wait can end, null when not waiting. */
	endsAt(): number | null {
		if (!this.waiting) return null
		const { since, lastActivity } = this.waiting
		return Math.min(lastActivity + SYNC_QUIET_MS, since + SYNC_WAIT_MAX_MS)
	}

	/** Ends the wait when it is due; true when it ended now. */
	settle(now: number): boolean {
		const endsAt = this.endsAt()
		if (endsAt === null || now < endsAt) return false
		this.waiting = null
		return true
	}

	/** A change made on this device; true when it ended a wait. */
	end(): boolean {
		const was = this.isWaiting
		this.waiting = null
		return was
	}
}
