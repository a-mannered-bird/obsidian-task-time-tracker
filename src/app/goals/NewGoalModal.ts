import {
	ButtonComponent,
	DropdownComponent,
	Menu,
	Modal,
	Setting,
	TextComponent,
	type App,
} from 'obsidian'
import type { GoalPeriod } from 'core/model/types/goals'
import { PER_PERIOD_HINT, PERIOD_CHOICES } from 'core/goals/periodCards'
import {
	checkGoalFrom,
	HOW_OFTEN,
	howOftenCount,
	newGoalFrom,
	newGoalRuleChoices,
	NEW_GOAL_TOTAL_SHOWS_HINT,
	type NewGoal,
	type NewGoalField,
	type NewGoalForm,
} from 'core/goals/newGoal'
import { focusInput } from 'app/kit/focusInput'

type Created = Extract<NewGoal, { goal: unknown }>

type Options = {
	title: string
	period: GoalPeriod
} & (
	| {
			/** The name typed in the picker. */
			name: string
			/** The metric names in use, refused as a new goal's name. */
			known: string[]
	  }
	| {
			/**
			 * A yes/no metric already in use: the form asks only its goal and
			 * how often, its name and type being settled.
			 */
			existing: { metric: string; avoid: boolean }
	  }
)

/**
 * The new goal form: its name, number or yes/no, then a number goal's
 * target, unit, period and "Total shows", or a yes/no goal's direction and
 * how often; for an existing yes/no metric, those two alone. Resolves with
 * the goal and the rule to save, or null when dismissed.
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

/**
 * The rows added from `start` on. Rows sit directly in the modal, toggled
 * one by one: Obsidian spaces and separates settings by their place among
 * their siblings.
 */
function rowsFrom(parent: HTMLElement, start: number): HTMLElement[] {
	return Array.from(parent.children)
		.slice(start)
		.filter((el) => el instanceof HTMLElement)
}

class NewGoalModal extends Modal {
	private created: Created | null = null
	private form: NewGoalForm
	private errorEls = new Map<NewGoalField, HTMLElement>()

	constructor(
		app: App,
		private options: Options,
		private resolve: (created: Created | null) => void
	) {
		super(app)
		const existing = 'existing' in options ? options.existing : null
		this.form = {
			name: existing?.metric ?? ('name' in options ? options.name : ''),
			kind: existing ? 'check' : 'metric',
			targetUnit: '',
			period: options.period,
			rule: null,
			avoid: existing?.avoid ?? false,
			times: '',
		}
	}

	onOpen(): void {
		this.modalEl.addClass(
			'task-time-tracker-text-prompt',
			'task-time-tracker-new-goal'
		)
		this.setTitle(this.options.title)
		const { contentEl, form } = this

		// An existing metric's name and type are settled: no rows for them.
		const fields =
			'existing' in this.options ? null : this.nameAndNumberRows(contentEl)
		const numberRows = fields?.numberRows ?? []

		const checkStart = contentEl.childElementCount
		const goal = new Setting(contentEl).setName('Goal').addDropdown((menu) =>
			labelled(menu, 'Goal')
				.addOptions({ do: 'Do it', avoid: 'Avoid it' })
				.setValue(form.avoid ? 'avoid' : 'do')
				.onChange((value) => {
					form.avoid = value === 'avoid'
					this.showCount()
				})
		)
		this.periodDropdown(contentEl, 'How often', [
			{ value: 'day', label: 'Every day' },
			...(['week', 'month', 'year'] as const).map((value) => ({
				value,
				label: HOW_OFTEN[value].choice,
			})),
		])
		const countStart = contentEl.childElementCount
		const count = this.textField(contentEl, 'times', 'Days', '3')
		count.text.inputEl.inputMode = 'numeric'
		const countRows = rowsFrom(contentEl, countStart)
		const checkRows = rowsFrom(contentEl, checkStart).filter(
			(row) => !countRows.includes(row)
		)

		this.showKind = () => {
			for (const row of numberRows) row.toggle(form.kind === 'metric')
			for (const row of checkRows) row.toggle(form.kind === 'check')
			this.showCount()
		}
		this.showCount = () => {
			const shown = form.kind === 'check' && form.period !== 'day'
			for (const row of countRows) row.toggle(shown)
			if (!shown || form.period === 'day') return
			const { label, description } = howOftenCount(form.period, form.avoid)
			count.setting.setName(label).setDesc(description)
			count.text.inputEl.setAttribute('aria-label', label)
			count.text.setPlaceholder(form.avoid ? '0' : '3')
		}
		this.showKind()

		const buttons = contentEl.createDiv({ cls: 'modal-button-container' })
		new ButtonComponent(buttons)
			.setButtonText('Cancel')
			.onClick(() => this.close())
		new ButtonComponent(buttons)
			.setButtonText('Add goal')
			.setCta()
			.onClick(() => this.submit())

		if (!fields) {
			goal.controlEl.querySelector('select')?.focus()
			return
		}
		// A name typed in the picker leaves the target to type next.
		focusInput(form.name.trim() ? fields.target : fields.name, {
			select: false,
		})
	}

	/**
	 * The name, type and number goal rows; the number rows follow the type,
	 * shown while it is a number.
	 */
	private nameAndNumberRows(contentEl: HTMLElement): {
		name: HTMLInputElement
		target: HTMLInputElement
		numberRows: HTMLElement[]
	} {
		const { form } = this
		const name = this.textField(contentEl, 'name', 'Goal name', 'distance')
		new Setting(contentEl).setName('Type').addDropdown((menu) =>
			labelled(menu, 'Type')
				.addOptions(KIND_CHOICES)
				.setValue(form.kind)
				.onChange((value) => {
					form.kind = value === 'check' ? 'check' : 'metric'
					this.showKind()
				})
		)
		const numberStart = contentEl.childElementCount
		const target = this.textField(
			contentEl,
			'targetUnit',
			'Target and unit',
			'10 km',
			'Or only the unit, for no target. Put < in front for at most, like <3 cups.'
		)
		this.periodDropdown(contentEl, 'Per', PERIOD_CHOICES, PER_PERIOD_HINT)
		const rule = this.ruleDropdown(contentEl)
		target.text.inputEl.addEventListener('input', () => rule.refresh())
		return {
			name: name.text.inputEl,
			target: target.text.inputEl,
			numberRows: rowsFrom(contentEl, numberStart),
		}
	}

	onClose(): void {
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
		choices: { value: GoalPeriod; label: string }[],
		hint?: string
	): void {
		const { form } = this
		const setting = new Setting(parent).setName(label)
		if (hint) setting.setDesc(hint)
		setting.addDropdown((menu) => {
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

	/**
	 * "Total shows", its default named after the unit typed so far. A menu,
	 * not a select: its rows carry examples that the closed button leaves
	 * out, where a select repeats its option's text.
	 */
	private ruleDropdown(parent: HTMLElement): { refresh: () => void } {
		const { form } = this
		const setting = new Setting(parent)
			.setName('Total shows')
			.setDesc(NEW_GOAL_TOTAL_SHOWS_HINT)
		const button = setting.controlEl.createEl('button', {
			cls: 'dropdown',
			attr: { 'aria-haspopup': 'menu', 'aria-label': 'Total shows' },
		})
		const choices = () => newGoalRuleChoices(form.targetUnit)
		const refresh = () => {
			const shown = choices().find((choice) => choice.rule === form.rule)
			button.setText(shown?.label ?? '')
		}
		button.addEventListener('click', () => {
			const menu = new Menu()
			for (const choice of choices()) {
				// Plain text: native menus drop any styling of a fragment.
				const title = choice.example
					? `${choice.label} · ${choice.example}`
					: choice.label
				menu.addItem((item) =>
					item
						.setTitle(title)
						.setChecked(choice.rule === form.rule)
						.onClick(() => {
							form.rule = choice.rule
							refresh()
						})
				)
			}
			const rect = button.getBoundingClientRect()
			menu.showAtPosition(
				{ x: rect.left, y: rect.bottom },
				button.ownerDocument
			)
		})
		refresh()
		return { refresh }
	}

	private submit(): void {
		if (!('known' in this.options)) {
			const check = checkGoalFrom(this.form, this.form.name)
			this.errorEls.get('times')?.setText('error' in check ? check.error : '')
			if ('error' in check) return
			this.created = { goal: check.goal, rule: null }
			this.close()
			return
		}
		const result = newGoalFrom(this.form, this.options.known)
		const errors = 'errors' in result ? result.errors : {}
		for (const [field, el] of this.errorEls) el.setText(errors[field] ?? '')
		if ('errors' in result) return
		this.created = result
		this.close()
	}
}
