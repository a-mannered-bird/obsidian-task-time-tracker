import { Setting } from 'obsidian'
import {
	isValidThreshold,
	isWarningUnit,
	MAX_WARNINGS,
	NEW_WARNING,
	sortThresholds,
	stepThreshold,
	thresholdInUnit,
	WARNING_UNIT_NAMES,
	type WarningThreshold,
} from 'core/goals/goalWarnings'
import { createStepper } from 'app/kit/stepper'

type WarningRowsOptions = {
	thresholds: WarningThreshold[]
	/** Each change, sorted; the rows keep their place until drawn again. */
	onChange: (thresholds: WarningThreshold[]) => void
	/** Rows are added under this class, to indent them under their heading. */
	cls?: string
}

/**
 * One row per threshold (a stepper, its unit, a remove button) and "Add
 * warning" below while there is room. Redraws itself on add and remove.
 */
export function renderWarningRows(
	container: HTMLElement,
	options: WarningRowsOptions
): void {
	const list = container.createDiv()
	let thresholds = [...options.thresholds]

	const changed = () => options.onChange(sortThresholds(thresholds))

	const draw = () => {
		list.empty()
		thresholds.forEach((threshold, index) => {
			const row = new Setting(list).setName(`Warning ${index + 1}`)
			if (options.cls) row.setClass(options.cls)
			const set = (next: WarningThreshold) => {
				thresholds = thresholds.map((old, at) => (at === index ? next : old))
				input.value = String(next.value)
				changed()
			}
			const input = createStepper(row.controlEl, {
				label: `Warning ${index + 1}`,
				lessLabel: 'Decrease',
				moreLabel: 'Increase',
				onStep: (direction) => set(stepThreshold(current(), direction)),
			})
			const current = () => thresholds[index] ?? NEW_WARNING
			input.value = String(threshold.value)
			input.min = '1'
			input.addEventListener('change', () => {
				const typed = { ...current(), value: Number(input.value) }
				if (isValidThreshold(typed)) set(typed)
				else input.value = String(current().value)
			})
			row.addDropdown((dropdown) => {
				for (const [unit, name] of Object.entries(WARNING_UNIT_NAMES))
					dropdown.addOption(unit, name)
				dropdown.selectEl.setAttr('aria-label', `Unit of warning ${index + 1}`)
				dropdown.setValue(threshold.unit).onChange((value) => {
					if (isWarningUnit(value)) set(thresholdInUnit(current(), value))
				})
			})
			row.addExtraButton((button) =>
				button
					.setIcon('x')
					.setTooltip('Remove warning')
					.onClick(() => {
						thresholds = thresholds.filter((_, at) => at !== index)
						changed()
						draw()
					})
			)
		})
		if (thresholds.length >= MAX_WARNINGS) return
		const add = new Setting(list)
		if (options.cls) add.setClass(options.cls)
		add.addButton((button) =>
			button.setButtonText('Add warning').onClick(() => {
				thresholds = [...thresholds, NEW_WARNING]
				changed()
				draw()
			})
		)
	}
	draw()
}
