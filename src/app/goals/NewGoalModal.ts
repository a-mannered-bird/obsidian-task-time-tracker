import {
	ButtonComponent,
	DropdownComponent,
	Modal,
	Setting,
	TextComponent,
	type App,
} from 'obsidian'
import type { AggregationRule, GoalPeriod } from 'core/model/types/goals'
import { PERIOD_CHOICES } from 'core/goals/periodCards'
import {
	HOW_OFTEN,
	howOftenCount,
	newGoalFrom,
	newGoalRuleChoices,
	TOTAL_SHOWS_HELP,
	type NewGoal,
	type NewGoalField,
	type NewGoalForm,
} from 'core/goals/newGoal'
import { focusInput } from 'app/kit/focusInput'
import { instantTooltip } from 'app/kit/tooltip'

type Created = Extract<NewGoal, { goal: unknown }>

type Options = {
	title: string
	/** The name typed in the picker. */
	name: string
	period: GoalPeriod
	/** The metric names in use, refused as a new goal's name. */
	known: string[]
}

/**
 * The new goal form: its name, number or yes/no, then a number goal's
 * target, unit, period and "Total shows", or a yes/no goal's direction and
 * how often. Resolves with the goal and the rule to save, or null when
 * dismissed.
 */
export function promptNewGoal(
	app: App,
	options: Options
): Promise<Created | null> {
	return new Promise((resolve) => {
		new NewGoalModal(app, options, resolve).open()
	})
}

const KIND_CHOICES: Record<NewGoalForm['kind'], string> = {
	metric: 'Number',
	check: 'Yes/no',
}

/** The setting's name as the control's accessible name. */
function labelled<T extends TextComponent | DropdownComponent>(
	component: T,
	label: string
): T {
	const el =
		component instanceof TextComponent ? component.inputEl : component.selectEl
	el.setAttribute('aria-label', label)
	return component
}

class NewGoalModal extends Modal {
	private created: Created | null = null
	private form: NewGoalForm
	private errorEls = new Map<NewGoalField, HTMLElement>()
	private cleanups: (() => void)[] = []

	constructor(
		app: App,
		private options: Options,
		private resolve: (created: Created | null) => void
	) {
		super(app)
		this.form = {
			name: options.name,
			kind: 'metric',
			targetUnit: '',
			period: options.period,
			rule: null,
			avoid: false,
			times: '',
		}
	}

	onOpen(): void {
		this.modalEl.addClass('task-time-tracker-text-prompt')
		this.setTitle(this.options.title)
		const { contentEl, form } = this

		const name = this.textField(contentEl, 'name', 'Name', 'distance')
		new Setting(contentEl).setName('Type').addDropdown((menu) =>
			labelled(menu, 'Type')
				.addOptions(KIND_CHOICES)
				.setValue(form.kind)
				.onChange((value) => {
					form.kind = value === 'check' ? 'check' : 'metric'
					this.showKind()
				})
		)

		const numberEl = contentEl.createDiv()
		const target = this.textField(
			numberEl,
			'targetUnit',
			'Target and unit',
			'10 km',
			'Or only the unit, for no target. Put < in front for at most, like <3 cups.'
		)
		this.periodDropdown(numberEl, 'Per', PERIOD_CHOICES)
		const rule = this.ruleDropdown(numberEl)
		target.text.inputEl.addEventListener('input', () => rule.refresh())

		const checkEl = contentEl.createDiv()
		new Setting(checkEl).setName('Goal').addDropdown((menu) =>
			labelled(menu, 'Goal')
				.addOptions({ do: 'Do it', avoid: 'Avoid it' })
				.setValue('do')
				.onChange((value) => {
					form.avoid = value === 'avoid'
					this.showCount()
				})
		)
		this.periodDropdown(checkEl, 'How often', [
			{ value: 'day', label: 'Every day' },
			...(['week', 'month', 'year'] as const).map((value) => ({
				value,
				label: HOW_OFTEN[value].choice,
			})),
		])
		const countEl = checkEl.createDiv()
		const count = this.textField(countEl, 'times', 'Days', '3')
		count.text.inputEl.inputMode = 'numeric'

		this.showKind = () => {
			numberEl.toggle(form.kind === 'metric')
			checkEl.toggle(form.kind === 'check')
		}
		this.showCount = () => {
			countEl.toggle(form.period !== 'day')
			if (form.period === 'day') return
			const { label, description } = howOftenCount(form.period, form.avoid)
			count.setting.setName(label).setDesc(description)
			count.text.inputEl.setAttribute('aria-label', label)
			count.text.setPlaceholder(form.avoid ? '0' : '3')
		}
		this.showKind()
		this.showCount()

		const buttons = contentEl.createDiv({ cls: 'modal-button-container' })
		new ButtonComponent(buttons)
			.setButtonText('Cancel')
			.onClick(() => this.close())
		new ButtonComponent(buttons)
			.setButtonText('Add goal')
			.setCta()
			.onClick(() => this.submit())

		// A name typed in the picker leaves the target to type next.
		focusInput(form.name.trim() ? target.text.inputEl : name.text.inputEl, {
			select: false,
		})
	}

	onClose(): void {
		for (const cleanup of this.cleanups) cleanup()
		this.contentEl.empty()
		this.resolve(this.created)
	}

	private showKind = (): void => {}
	private showCount = (): void => {}

	private textField(
		parent: HTMLElement,
		field: NewGoalField,
		label: string,
		placeholder: string,
		hint?: string
	): { setting: Setting; text: TextComponent } {
		const setting = new Setting(parent).setName(label)
		if (hint) setting.setDesc(hint)
		const text = labelled(new TextComponent(setting.controlEl), label)
			.setPlaceholder(placeholder)
			.setValue(this.form[field])
			.onChange((value) => {
				this.form[field] = value
			})
		text.inputEl.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') {
				event.preventDefault()
				this.submit()
			}
		})
		this.errorEls.set(
			field,
			parent.createEl('p', {
				cls: ['task-time-tracker-prompt-status', 'mod-errors-only', 'is-error'],
			})
		)
		return { setting, text }
	}

	private periodDropdown(
		parent: HTMLElement,
		label: string,
		choices: { value: GoalPeriod; label: string }[]
	): void {
		const { form } = this
		new Setting(parent).setName(label).addDropdown((menu) => {
			this.periodMenus.push(menu)
			labelled(menu, label)
				.addOptions(Object.fromEntries(choices.map((c) => [c.value, c.label])))
				.setValue(form.period)
				.onChange((value) => {
					form.period =
						choices.find((c) => c.value === value)?.value ?? form.period
					// The number and yes/no dropdowns share the period.
					for (const other of this.periodMenus) other.setValue(form.period)
					this.showCount()
				})
		})
	}

	private periodMenus: DropdownComponent[] = []

	/** "Total shows", its default named after the unit typed so far. */
	private ruleDropdown(parent: HTMLElement): { refresh: () => void } {
		const { form } = this
		const setting = new Setting(parent)
		const nameEl = setting.nameEl.createSpan({
			cls: 'task-time-tracker-has-tooltip',
			text: 'Total shows',
		})
		const tooltip = instantTooltip(nameEl, () => TOTAL_SHOWS_HELP)
		this.cleanups.push(() => tooltip.destroy())
		let menu: DropdownComponent | null = null
		const valueOf = (rule: AggregationRule | null) => rule ?? 'default'
		const refresh = () => {
			if (!menu) return
			menu.selectEl.empty()
			for (const choice of newGoalRuleChoices(form.targetUnit)) {
				menu.addOption(valueOf(choice.rule), choice.label)
			}
			menu.setValue(valueOf(form.rule))
		}
		setting.addDropdown((dropdown) => {
			menu = labelled(dropdown, 'Total shows')
			refresh()
			dropdown.onChange((value) => {
				form.rule =
					newGoalRuleChoices('').find((c) => valueOf(c.rule) === value)?.rule ??
					null
			})
		})
		return { refresh }
	}

	private submit(): void {
		const result = newGoalFrom(this.form, this.options.known)
		const errors = 'errors' in result ? result.errors : {}
		for (const [field, el] of this.errorEls) el.setText(errors[field] ?? '')
		if ('errors' in result) return
		this.created = result
		this.close()
	}
}
