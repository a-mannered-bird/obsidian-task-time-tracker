import type { App } from 'obsidian'
import type { GoalPeriod } from 'core/model/types/goals'
import { typedPeriod } from 'core/goals/goalEdits'
import { PER_PERIOD_HINT, PERIOD_CHOICES } from 'core/goals/periodCards'
import { promptText } from './TextPromptModal'

/**
 * promptText with a "Per" choice under the field, starting on `period`; a
 * period typed after the value (`30 km @week`) wins over it.
 */
export async function promptPerPeriod(
	app: App,
	options: Parameters<typeof promptText>[1],
	period: GoalPeriod
): Promise<{ text: string; period: GoalPeriod } | null> {
	let chosen = period
	const { validate } = options
	const typed = await promptText(app, {
		...options,
		validate: validate && ((text) => validate(typedPeriod(text, chosen).text)),
		dropdown: {
			label: 'Per',
			hint: PER_PERIOD_HINT,
			options: PERIOD_CHOICES,
			value: period,
			onChange: (value) => {
				chosen = PERIOD_CHOICES.find((c) => c.value === value)?.value ?? chosen
			},
		},
	})
	return typed === null ? null : typedPeriod(typed, chosen)
}
