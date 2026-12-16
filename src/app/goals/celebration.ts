import { allGoalsState, describeCelebration } from 'core/goals/allGoals'
import { allGoalsStreak } from 'core/goals/allGoalsStreak'
import type { GoalCard } from 'core/goals/goalCards'
import { cardColor, cardShownIcon } from 'core/goals/goalStyle'
import { iconAvailable } from 'app/kit/icon'
import { typeSoundChain } from 'core/goals/goalSounds'
import { afterLastInput } from 'app/kit/lastInput'
import { periodRules } from 'app/kit/periodNotes'
import type TaskTimeTracker from 'main'
import { throwConfetti } from './confetti'
import { showCelebrationNotice } from './goalNotices'

/** The goals of a note taking part in "All goals reached", as they stand. */
type GoalDay = {
	path: string
	date: Date
	cards: GoalCard[]
	dayOver: boolean
}

/** An open Goals tab, whose banner takes part in the celebration. */
export type CelebratingTab = {
	path: string
	element: HTMLElement
	/** Keep the banner back, or let it show. */
	hold(held: boolean): void
	/** Bring the banner into view and animate it. */
	play(): void
}

/**
 * What happens once a day's goals are all reached. With the Goals tab in
 * view, it waits for the last click there: the goal reached may be on its way
 * further, and the banner moves the cards. Without the focus, what is to be
 * seen waits for the window to get it back.
 */
export class GoalCelebration {
	private readonly tabs = new Set<CelebratingTab>()
	private settling: { day: GoalDay; stop: () => void } | null = null
	private unseen: { path: string; stop: () => void } | null = null
	private stopConfetti: (() => void) | null = null
	/** The note whose banner the notice was asked to show. */
	private asked: string | null = null

	constructor(private readonly plugin: TaskTimeTracker) {}

	/** Told by a Goals tab as long as it shows a note. Returns the end. */
	showsNote(tab: CelebratingTab): () => void {
		this.tabs.add(tab)
		tab.hold(this.settling?.day.path === tab.path)
		if (this.asked === tab.path) {
			this.asked = null
			tab.play()
		}
		return () => this.tabs.delete(tab)
	}

	/** The goals of the note are now all reached. */
	celebrate(day: GoalDay): void {
		this.close()
		const tab = this.tabInView(day.path)
		if (!tab) {
			this.start(day)
			return
		}
		const stop = afterLastInput(tab.element, () => {
			const settled = this.settling?.day ?? day
			this.settling = null
			this.hold(day.path, false)
			this.start(settled)
		})
		this.settling = { day, stop }
		this.hold(day.path, true)
	}

	/** The note changed without completing its goals: they may be open again. */
	follow(day: GoalDay): void {
		const open = allGoalsState(day.cards) === 'open'
		if (this.settling?.day.path === day.path) {
			if (open) this.stopSettling()
			else this.settling.day = day
		}
		if (open && this.unseen?.path === day.path) this.stopUnseen()
	}

	close(): void {
		this.stopSettling()
		this.stopUnseen()
		this.stopConfetti?.()
		this.stopConfetti = null
	}

	private start(day: GoalDay): void {
		const { path, cards } = day
		this.plugin.sounds.play(
			typeSoundChain('celebration', this.plugin.settings.typeSounds)
		)
		const tab = this.tabInView(path)
		const win = tab?.element.win ?? window.activeWindow
		this.whenSeen(win, path, () => {
			const { metricSettings, tagMappings } = this.plugin.settings
			const colors = cards.map((card) =>
				cardColor(card, metricSettings, tagMappings)
			)
			this.stopConfetti = throwConfetti(win, [...new Set(colors)])
			this.tabInView(path)?.play()
		})
		if (!tab) void this.notify(day)
	}

	/** The streak reads every note, the first time after a start. */
	private async notify({ path, date, cards, dayOver }: GoalDay): Promise<void> {
		const { vaultTasks } = this.plugin
		await vaultTasks.ensureBuilt()
		const { count } = allGoalsStreak(
			vaultTasks.notes(),
			{ date, cards, dayOver },
			new Date(),
			periodRules(this.plugin.settings),
			this.plugin.settings.allGoalsLeftOut
		)
		const { metricSettings, tagMappings } = this.plugin.settings
		const message = describeCelebration(cards, count, (card) =>
			cardShownIcon(card, metricSettings, tagMappings, iconAvailable)
		)
		if (message)
			showCelebrationNotice(message, () => void this.openBanner(path))
	}

	private async openBanner(path: string): Promise<void> {
		const open = this.tabInView(path)
		if (open) {
			open.play()
			return
		}
		this.asked = path
		await this.plugin.openGoalsOf(path)
		// A tab that was only hidden shows the note already.
		if (this.asked !== path) return
		const shown = this.tabInView(path)
		if (!shown) return
		this.asked = null
		shown.play()
	}

	private whenSeen(win: Window, path: string, run: () => void): void {
		if (win.document.hasFocus()) {
			run()
			return
		}
		const onFocus = () => {
			this.unseen = null
			run()
		}
		win.addEventListener('focus', onFocus, { once: true })
		this.unseen = {
			path,
			stop: () => win.removeEventListener('focus', onFocus),
		}
	}

	private stopSettling(): void {
		if (!this.settling) return
		const { day, stop } = this.settling
		this.settling = null
		stop()
		this.hold(day.path, false)
	}

	private stopUnseen(): void {
		this.unseen?.stop()
		this.unseen = null
	}

	private hold(path: string, held: boolean): void {
		for (const tab of this.tabs) if (tab.path === path) tab.hold(held)
	}

	/** A tab in a collapsed sidebar or behind another one is not in view. */
	private tabInView(path: string): CelebratingTab | undefined {
		return [...this.tabs].find(
			(tab) => tab.path === path && tab.element.isShown()
		)
	}
}
