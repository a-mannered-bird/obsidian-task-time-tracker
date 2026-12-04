import type { Plugin } from 'obsidian'
import { describeCelebration } from 'core/goals/allGoals'
import type { GoalCard } from 'core/goals/goalCards'
import { cardColor, type MetricSettings } from 'core/goals/goalStyle'
import type { TagMapping } from 'core/model/types/tags'
import { Confetti } from './confetti'
import { showCelebrationNotice } from './goalNotices'

type ColorSettings = {
	metricSettings: MetricSettings
	tagMappings: TagMapping[]
}

/** What happens on screen when a day's goals are all reached. */
export class GoalCelebration {
	private readonly confetti = new Confetti()
	/** The open Goals tabs, by element, with the note each shows. */
	private readonly tabs = new Map<HTMLElement, string>()

	constructor(private readonly settings: () => ColorSettings) {}

	register(plugin: Plugin): void {
		plugin.register(() => this.confetti.close())
	}

	/** Told by a Goals tab, whose header makes the notice redundant. */
	showsNote(tab: HTMLElement, path: string): () => void {
		this.tabs.set(tab, path)
		return () => this.tabs.delete(tab)
	}

	/** The goals of the note at `path` are all reached. */
	celebrate(path: string, cards: GoalCard[]): void {
		const { metricSettings, tagMappings } = this.settings()
		const colors = cards.map((card) =>
			cardColor(card, metricSettings, tagMappings)
		)
		this.confetti.celebrate(path, [...new Set(colors)])
		const message = describeCelebration(cards)
		if (message && !this.isInView(path)) showCelebrationNotice(message)
	}

	/** The goals of the note at `path` are not all reached, or no longer. */
	cancel(path: string): void {
		this.confetti.cancel(path)
	}

	/** A tab in a collapsed sidebar or behind another one is not shown. */
	private isInView(path: string): boolean {
		return [...this.tabs].some(
			([tab, shown]) => shown === path && tab.isShown()
		)
	}
}
