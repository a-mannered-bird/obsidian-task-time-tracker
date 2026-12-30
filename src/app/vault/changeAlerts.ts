import type { Notice } from 'obsidian'
import { ACTION_NOTICE_DURATION } from 'app/kit/notice'

const listeners = new Set<(path: string) => void>()

/** A change of the note raised a notice of its goals or estimates. */
export function changeAlerted(path: string): void {
	for (const listener of [...listeners]) listener(path)
}

/**
 * Lets an action's notice give way to those its change raises. They come
 * once Obsidian has read the note again, before or after the action is
 * done writing: watch from before the write.
 */
export class AlertWatch {
	private raised = false
	private notice: Notice | null = null

	constructor(private readonly path: string) {
		listeners.add(this.onAlert)
	}

	get hasAlerted(): boolean {
		return this.raised
	}

	/** Hide the notice if an alert still comes. */
	giveWay(notice: Notice | null): void {
		this.notice = notice
		window.setTimeout(() => this.stop(), ACTION_NOTICE_DURATION)
	}

	stop(): void {
		listeners.delete(this.onAlert)
	}

	private readonly onAlert = (path: string) => {
		if (path !== this.path) return
		this.raised = true
		this.notice?.hide()
		this.stop()
	}
}
