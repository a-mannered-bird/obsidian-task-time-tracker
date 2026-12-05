import { Modal, Setting } from 'obsidian'
import { mount, unmount } from 'svelte'
import {
	GOAL_SOUND_TYPE_NAMES,
	soundSections,
	type BuiltInSound,
	type GoalSoundType,
	type SoundChoice,
} from 'core/goals/goalSounds'
import type TaskTimeTracker from 'main'
import SoundPicker from './SoundPicker.svelte'

/**
 * Choose a type's sound, listening to each first. Nothing changes before
 * Save, so listening around is safe. Resolves with the sound saved, or null
 * when cancelled or dismissed.
 */
export function pickTypeSound(
	plugin: TaskTimeTracker,
	type: GoalSoundType
): Promise<SoundChoice | null> {
	return new Promise((resolve) => {
		new SoundPickerModal(plugin, type, resolve).open()
	})
}

class SoundPickerModal extends Modal {
	private choice: SoundChoice
	private saved = false
	private picker: ReturnType<typeof mount> | undefined

	constructor(
		private plugin: TaskTimeTracker,
		private type: GoalSoundType,
		private resolve: (choice: SoundChoice | null) => void
	) {
		super(plugin.app)
		this.choice = plugin.settings.typeSounds[type]
	}

	onOpen(): void {
		this.setTitle(`${GOAL_SOUND_TYPE_NAMES[this.type]} sound`)
		this.picker = mount(SoundPicker, {
			target: this.contentEl,
			props: {
				sections: soundSections(this.type),
				initial: this.choice,
				listen: (sound: BuiltInSound, ended: () => void) =>
					this.plugin.sounds.listen(sound, ended),
				onselect: (choice: SoundChoice) => (this.choice = choice),
			},
		})
		new Setting(this.contentEl)
			.addButton((button) =>
				button.setButtonText('Cancel').onClick(() => this.close())
			)
			.addButton((button) =>
				button
					.setButtonText('Save')
					.setCta()
					.onClick(() => {
						this.saved = true
						this.close()
					})
			)
	}

	onClose(): void {
		this.plugin.sounds.stopPreview()
		if (this.picker) void unmount(this.picker)
		this.contentEl.empty()
		this.resolve(this.saved ? this.choice : null)
	}
}
