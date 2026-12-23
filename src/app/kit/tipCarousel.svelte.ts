import { Platform } from 'obsidian'
import {
	markTipSeen,
	orderTips,
	type Tip,
	type TipDevice,
} from 'core/manage/tips'
import type TaskTimeTracker from 'main'

/** The tips of a run, changing by themselves until the user takes over. */
export class TipCarousel {
	// Runes in the constructor, fields only declared: see RowSelection.
	declare private index: number
	/** Which way the last change went: 1 to the next tip, -1 back. */
	declare direction: 1 | -1
	/** The user browses: a tip would slide away while being read again. */
	declare browsing: boolean

	constructor(
		readonly tips: readonly Tip[],
		private onSeen: (id: string) => void
	) {
		this.index = $state(0)
		this.direction = $state(1)
		this.browsing = $state(false)
	}

	get current(): Tip | null {
		return this.tips[this.index] ?? null
	}

	markSeen(): void {
		if (this.current) this.onSeen(this.current.id)
	}

	advance(): void {
		this.step(1)
	}

	/** A tip skipped by hand is dealt with, however short it showed. */
	browse(direction: 1 | -1): void {
		this.markSeen()
		this.browsing = true
		this.step(direction)
	}

	private step(direction: 1 | -1): void {
		this.direction = direction
		const { length } = this.tips
		if (length > 0) this.index = (this.index + direction + length) % length
	}
}

export type TipSession = {
	carousel: TipCarousel
	device: TipDevice
	/** Remembers the tips seen, once the screen showing them is gone. */
	end: () => void
}

/** The tips for a screen that keeps the user waiting, the unseen ones first. */
export function startTips(plugin: TaskTimeTracker): TipSession {
	const device = { isMobile: Platform.isMobile, isMacOS: Platform.isMacOS }
	let seen = false
	const carousel = new TipCarousel(
		orderTips(plugin.settings.seenTips, device),
		(id) => {
			plugin.settings.seenTips = markTipSeen(plugin.settings.seenTips, id)
			seen = true
		}
	)
	return {
		carousel,
		device,
		end: () => {
			if (seen) void plugin.saveSettings()
		},
	}
}
