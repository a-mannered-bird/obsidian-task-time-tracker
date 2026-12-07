import { Modal, Setting } from 'obsidian'
import { mount, unmount } from 'svelte'
import type { GoalCard } from 'core/goals/goalCards'
import {
	GOAL_SOUND_TYPE_NAMES,
	goalSoundType,
	ownGoalSound,
	soundChoiceName,
	soundSections,
	type BuiltInSound,
	type GoalSoundType,
	type SoundChoice,
	type SoundSection,
} from 'core/goals/goalSounds'
import type TaskTimeTracker from 'main'
import SoundPicker from './SoundPicker.svelte'

/**
 * Choose a type's sound, listening to each first. Nothing changes before
 * Save, so listening around is safe. Resolves with the sound saved, or null
 * when cancelled or dismissed.
 */
export async function pickTypeSound(
	plugin: TaskTimeTracker,
	type: GoalSoundType
): Promise<SoundChoice | null> {
	const picked = await pickSound(plugin, {
		title: `${GOAL_SOUND_TYPE_NAMES[type]} sound`,
		sections: soundSections(type),
		initial: plugin.settings.typeSounds[type],
	})
	return picked?.sound ?? null
}

/**
 * Choose a goal's own sound, or its type's ("Default (…)", following later
 * changes of the type). Resolves with null when cancelled or dismissed.
 */
export function pickGoalSound(
	plugin: TaskTimeTracker,
	card: Pick<GoalCard, 'key' | 'goal'>
): Promise<Picked | null> {
	const { settings } = plugin
	const type = goalSoundType(card.goal)
	const typeSound = settings.typeSounds[type]
	return pickSound(plugin, {
		title: 'Goal sound',
		sections: soundSections(type, false),
		initial: ownGoalSound(settings.goalSounds, card.key),
		fallback: {
			label: `Default (${soundChoiceName(typeSound)})`,
			sound: typeSound,
		},
	})
}

/** null: following the fallback row. */
type Picked = { sound: SoundChoice | null }

type PickerOptions = {
	title: string
	sections: SoundSection[]
	initial: SoundChoice | null
	fallback?: { label: string; sound: SoundChoice }
}

function pickSound(
	plugin: TaskTimeTracker,
	options: PickerOptions
): Promise<Picked | null> {
	return new Promise((resolve) => {
		new SoundPickerModal(plugin, options, resolve).open()
	})
}

class SoundPickerModal extends Modal {
	private choice: SoundChoice | null
	private saved = false
	private picker: ReturnType<typeof mount> | undefined

	constructor(
		private plugin: TaskTimeTracker,
		private options: PickerOptions,
		private resolve: (picked: Picked | null) => void
	) {
		super(plugin.app)
		this.choice = options.initial
	}

	onOpen(): void {
		const { title, sections, initial, fallback } = this.options
		this.setTitle(title)
		this.picker = mount(SoundPicker, {
			target: this.contentEl,
			props: {
				sections,
				initial,
				fallback,
				listen: (sound: BuiltInSound, ended: () => void) =>
					this.plugin.sounds.listen(sound, ended),
				onselect: (choice: SoundChoice | null) => (this.choice = choice),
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
		this.resolve(this.saved ? { sound: this.choice } : null)
	}
}
