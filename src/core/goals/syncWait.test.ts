import { describe, expect, it } from 'vitest'
import {
	SYNC_QUIET_MS,
	SYNC_WAIT_MAX_MS,
	SyncWait,
	WAKE_GAP_MS,
} from './syncWait'

const MINUTE = 60_000

describe('SyncWait', () => {
	it('waits from the start until the vault is quiet', () => {
		const wait = new SyncWait(0, null)
		wait.activity(3_000)
		expect(wait.settle(3_000 + SYNC_QUIET_MS - 1)).toBe(false)
		expect(wait.isWaiting).toBe(true)
		expect(wait.settle(3_000 + SYNC_QUIET_MS)).toBe(true)
		expect(wait.isWaiting).toBe(false)
		expect(wait.settle(3_000 + SYNC_QUIET_MS)).toBe(false)
	})

	it('stops waiting at the cap, however busy the vault', () => {
		const wait = new SyncWait(0, null)
		for (let now = 0; now < SYNC_WAIT_MAX_MS; now += 1_000) wait.activity(now)
		expect(wait.endsAt()).toBe(SYNC_WAIT_MAX_MS)
		expect(wait.settle(SYNC_WAIT_MAX_MS)).toBe(true)
	})

	it('ends at once on a change made on the device', () => {
		const wait = new SyncWait(0, null)
		expect(wait.end()).toBe(true)
		expect(wait.endsAt()).toBeNull()
		expect(wait.end()).toBe(false)
	})

	it('misses what came after the last run, until a wake', () => {
		const wait = new SyncWait(10 * MINUTE, 2 * MINUTE)
		expect(wait.missedSince).toBe(2 * MINUTE)
		wait.end()

		expect(wait.tick(11 * MINUTE)).toBe(false)
		expect(wait.isWaiting).toBe(false)

		const woke = 11 * MINUTE + WAKE_GAP_MS + 1
		expect(wait.tick(woke)).toBe(true)
		expect(wait.isWaiting).toBe(true)
		expect(wait.missedSince).toBe(11 * MINUTE)
		expect(wait.endsAt()).toBe(woke + SYNC_QUIET_MS)
	})

	it('ignores activity while not waiting', () => {
		const wait = new SyncWait(0, null)
		wait.end()
		wait.activity(1_000)
		expect(wait.isWaiting).toBe(false)
	})
})
