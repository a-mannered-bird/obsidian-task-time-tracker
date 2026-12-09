import { Modal, Setting } from 'obsidian'
import type { GoalCard } from 'core/goals/goalCards'
import {
	isKnownSound,
	ownGoalSound,
	soundChoiceName,
	type SoundChoice,
} from 'core/goals/goalSounds'
import {
	cardThresholds,
	describeThresholds,
	NEW_WARNING,
	ownGoalWarnings,
	warningSoundTypeOf,
	type WarningThreshold,
} from 'core/goals/goalWarnings'
import type TaskTimeTracker from 'main'
import { setGoalWarnings } from './goalActions'
import { pickGoalWarningSound } from './SoundPickerModal'
import { renderWarningRows } from './warningRows'

type Mode = 'default' | 'none' | 'custom'

const MODE_NAMES: Record<Exclude<Mode, 'default'>, string> = {
	none: 'No warnings',
	custom: 'Custom',
}

function isMode(value: string): value is Mode {
	return value === 'default' || value === 'none' || value === 'custom'
}

/**
 * Choose a time goal's own warnings and warning sound. Nothing changes
 * before Save. Resolves with whether it was saved.
 */
export function chooseGoalWarnings(
	plugin: TaskTimeTracker,
	card: Pick<GoalCard, 'key' | 'goal'>
): Promise<boolean> {
	return new Promise((resolve) => {
		new GoalWarningsModal(plugin, card, resolve).open()
	})
}

class GoalWarningsModal extends Modal {
	private mode: Mode
	private thresholds: WarningThreshold[]
	private sound: SoundChoice | null
	private saved = false

	constructor(
		private plugin: TaskTimeTracker,
		private card: Pick<GoalCard, 'key' | 'goal'>,
		private resolve: (saved: boolean) => void
	) {
		super(plugin.app)
		const { settings } = plugin
		const own = ownGoalWarnings(settings.goalWarnings, card.key)
		this.mode = own === null ? 'default' : own.length ? 'custom' : 'none'
		this.thresholds = own ?? []
		this.sound = ownGoalSound(settings.goalWarningSounds, card.key)
	}

	onOpen(): void {
		this.setTitle('Goal warnings')
		this.draw()
	}

	private kindThresholds(): WarningThreshold[] {
		return cardThresholds(this.card, this.plugin.settings.typeWarnings)
	}

	private draw(): void {
		const { contentEl } = this
		contentEl.empty()
		new Setting(contentEl)
			.setName('Warnings')
			.setDesc('While its clock runs, before the goal crosses.')
			.addDropdown((dropdown) => {
				dropdown.selectEl.setAttr('aria-label', 'Warnings')
				dropdown.addOption(
					'default',
					`Default (${describeThresholds(this.kindThresholds())})`
				)
				for (const [mode, name] of Object.entries(MODE_NAMES))
					dropdown.addOption(mode, name)
				dropdown.setValue(this.mode).onChange((value) => {
					if (!isMode(value)) return
					this.mode = value
					if (value === 'custom' && this.thresholds.length === 0) {
						const kind = this.kindThresholds()
						this.thresholds = kind.length ? kind : [NEW_WARNING]
					}
					this.draw()
				})
			})
		if (this.mode === 'custom') {
			renderWarningRows(contentEl, {
				thresholds: this.thresholds,
				cls: 'task-time-tracker-setting-indented',
				onChange: (thresholds) => (this.thresholds = thresholds),
			})
		}
		new Setting(contentEl).setName('Sound').addButton((button) =>
			button
				.setButtonText(this.soundName())
				.setDisabled(this.mode === 'none')
				.onClick(async () => {
					const picked = await pickGoalWarningSound(
						this.plugin,
						this.card,
						this.sound
					)
					if (!picked) return
					this.sound = picked.sound
					button.setButtonText(this.soundName())
				})
		)
		new Setting(contentEl)
			.addButton((button) =>
				button.setButtonText('Cancel').onClick(() => this.close())
			)
			.addButton((button) =>
				button
					.setButtonText('Save')
					.setCta()
					.onClick(async () => {
						await setGoalWarnings(
							this.plugin,
							this.card.key,
							this.ownThresholds(),
							// A custom sound removed in the picker: back to its type's.
							this.sound !== null &&
								isKnownSound(this.sound, this.plugin.settings.customSounds)
								? this.sound
								: null
						)
						this.saved = true
						this.close()
					})
			)
	}

	/** What is saved: null follows the kind, empty warns never. */
	private ownThresholds(): WarningThreshold[] | null {
		if (this.mode === 'default') return null
		return this.mode === 'none' ? [] : this.thresholds
	}

	private soundName(): string {
		const { typeSounds, customSounds } = this.plugin.settings
		if (this.sound !== null) return soundChoiceName(this.sound, customSounds)
		const type = warningSoundTypeOf(this.card.goal)
		return `Default (${soundChoiceName(typeSounds[type], customSounds)})`
	}

	onClose(): void {
		this.contentEl.empty()
		this.resolve(this.saved)
	}
}
