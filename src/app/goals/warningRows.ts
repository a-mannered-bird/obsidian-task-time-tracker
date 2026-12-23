import { Setting } from 'obsidian'
import {
	isValidThreshold,
	isWarningUnit,
	NEW_WARNING,
	sortThresholds,
	stepThreshold,
	thresholdInUnit,
	warningUnitNames,
	type WarningBase,
	type WarningThreshold,
} from 'core/goals/warningThresholds'
import { createStepper } from 'app/kit/stepper'

type WarningRowsOptions = {
	thresholds: WarningThreshold[]
	/** What the shares are taken of. */
	base: WarningBase
	/** Each change, sorted; the rows keep their place until drawn again. */
	onChange: (thresholds: WarningThreshold[]) => void
	/** Rows are added under this class, to indent them under their heading. */
	cls?: string
}

/**
 * One row per threshold (a stepper, its unit, a remove button) and "Add
 * warning" below. Redraws itself on add and remove.
 *
 * The rows go straight into `container`, before a comment marking their
 * place: in a wrapper of their own, the first and last would lose their
 * padding to Obsidian's rules for the first and last setting of a modal.
 */
export function renderWarningRows(
	container: HTMLElement,
	options: WarningRowsOptions
): void {
	const anchor = container.appendChild(document.createComment('warnings'))
	let drawn: HTMLElement[] = []
	let thresholds = [...options.thresholds]

	const changed = () => options.onChange(sortThresholds(thresholds))

	const place = (setting: Setting) => {
		container.insertBefore(setting.settingEl, anchor)
		drawn.push(setting.settingEl)
		return setting
	}

	const draw = () => {
		for (const element of drawn) element.remove()
		drawn = []
		thresholds.forEach((threshold, index) => {
			const row = place(new Setting(container)).setName(`Warning ${index + 1}`)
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
				for (const [unit, name] of Object.entries(
					warningUnitNames(options.base)
				))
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
		const add = place(new Setting(container))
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
