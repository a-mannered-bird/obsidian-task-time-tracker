import { Modal, Setting } from 'obsidian'
import type { GoalCard } from 'core/goals/goalCards'
import {
	isKnownSound,
	ownGoalSound,
	soundChoiceName,
	type GoalSoundType,
	type SoundChoice,
} from 'core/goals/goalSounds'
import {
	cardThresholds,
	ownGoalWarnings,
	warningSoundTypeOf,
} from 'core/goals/goalWarnings'
import {
	describeThresholds,
	NEW_WARNING,
	type WarningBase,
	type WarningThreshold,
} from 'core/goals/warningThresholds'
import type TaskTimeTracker from 'main'
import { setGoalWarnings } from './goalActions'
import { pickOwnWarningSound } from './SoundPickerModal'
import { renderWarningRows } from './warningRows'

type Mode = 'default' | 'none' | 'custom'

const MODE_NAMES: Record<Exclude<Mode, 'default'>, string> = {
	none: 'No warnings',
	custom: 'Custom',
}

function isMode(value: string): value is Mode {
	return value === 'default' || value === 'none' || value === 'custom'
}

/** The warnings and sound a goal or a task may have of its own. */
type OwnWarnings = {
	title: string
	desc: string
	base: WarningBase
	/** What it follows without its own, now and as the default. */
	general: WarningThreshold[]
	/** Its own; null when it follows the general ones, empty for none. */
	thresholds: WarningThreshold[] | null
	soundType: GoalSoundType
	/** Its own warning sound; null when it follows its type's. */
	sound: SoundChoice | null
	save: (
		thresholds: WarningThreshold[] | null,
		sound: SoundChoice | null
	) => Promise<void>
}

/**
 * Choose a time goal's own warnings and warning sound. Nothing changes
 * before Save. Resolves with whether it was saved.
 */
export function chooseGoalWarnings(
	plugin: TaskTimeTracker,
	card: Pick<GoalCard, 'key' | 'goal'>
): Promise<boolean> {
	const { settings } = plugin
	return chooseOwnWarnings(plugin, {
		title: 'Goal warnings',
		desc: 'While its clock runs, before the goal crosses.',
		base: 'target',
		general: cardThresholds(card, settings.typeWarnings),
		thresholds: ownGoalWarnings(settings.goalWarnings, card.key),
		soundType: warningSoundTypeOf(card.goal),
		sound: ownGoalSound(settings.goalWarningSounds, card.key),
		save: (thresholds, sound) =>
			setGoalWarnings(plugin, card.key, thresholds, sound),
	})
}

export function chooseOwnWarnings(
	plugin: TaskTimeTracker,
	warnings: OwnWarnings
): Promise<boolean> {
	return new Promise((resolve) => {
		new OwnWarningsModal(plugin, warnings, resolve).open()
	})
}

class OwnWarningsModal extends Modal {
	private mode: Mode
	private thresholds: WarningThreshold[]
	private sound: SoundChoice | null
	private saved = false

	constructor(
		private plugin: TaskTimeTracker,
		private warnings: OwnWarnings,
		private resolve: (saved: boolean) => void
	) {
		super(plugin.app)
		const own = warnings.thresholds
		this.mode = own === null ? 'default' : own.length ? 'custom' : 'none'
		this.thresholds = own ?? []
		this.sound = warnings.sound
	}

	onOpen(): void {
		this.setTitle(this.warnings.title)
		this.draw()
	}

	private draw(): void {
		const { contentEl } = this
		const { desc, base, general, soundType } = this.warnings
		contentEl.empty()
		new Setting(contentEl)
			.setName('Warnings')
			.setDesc(desc)
			.addDropdown((dropdown) => {
				dropdown.selectEl.setAttr('aria-label', 'Warnings')
				dropdown.addOption(
					'default',
					`Default (${describeThresholds(general)})`
				)
				for (const [mode, name] of Object.entries(MODE_NAMES))
					dropdown.addOption(mode, name)
				dropdown.setValue(this.mode).onChange((value) => {
					if (!isMode(value)) return
					this.mode = value
					if (value === 'custom' && this.thresholds.length === 0) {
						this.thresholds = general.length ? general : [NEW_WARNING]
					}
					this.draw()
				})
			})
		if (this.mode === 'custom') {
			renderWarningRows(contentEl, {
				thresholds: this.thresholds,
				base,
				cls: 'task-time-tracker-setting-indented',
				onChange: (thresholds) => (this.thresholds = thresholds),
			})
		}
		new Setting(contentEl).setName('Sound').addButton((button) =>
			button
				.setButtonText(this.soundName())
				.setDisabled(this.mode === 'none')
				.onClick(async () => {
					const picked = await pickOwnWarningSound(
						this.plugin,
						soundType,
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
						await this.warnings.save(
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

	/** What is saved: null follows the general ones, empty warns never. */
	private ownThresholds(): WarningThreshold[] | null {
		if (this.mode === 'default') return null
		return this.mode === 'none' ? [] : this.thresholds
	}

	private soundName(): string {
		const { typeSounds, customSounds } = this.plugin.settings
		if (this.sound !== null) return soundChoiceName(this.sound, customSounds)
		const general = typeSounds[this.warnings.soundType]
		return `Default (${soundChoiceName(general, customSounds)})`
	}

	onClose(): void {
		this.contentEl.empty()
		this.resolve(this.saved)
	}
}
