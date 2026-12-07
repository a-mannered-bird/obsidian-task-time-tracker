import { Modal, Setting } from 'obsidian'
import { mount, unmount } from 'svelte'
import type { GoalCard } from 'core/goals/goalCards'
import {
	DEFAULT_TYPE_SOUNDS,
	GOAL_SOUND_TYPE_NAMES,
	goalSoundType,
	ownGoalSound,
	soundChoiceName,
	soundSections,
	type CustomSoundId,
	type GoalSoundType,
	type PlayableSound,
	type SoundChoice,
	type SoundSection,
} from 'core/goals/goalSounds'
import { customSoundRows, type CustomSoundRow } from 'core/goals/customSounds'
import type TaskTimeTracker from 'main'
import {
	addCustomSoundFile,
	removeCustomSoundAsked,
	replaceCustomSoundFile,
} from './customSounds'
import type { ListenEvents } from './goalSounds'
import SoundPicker from './SoundPicker.svelte'

/**
 * Choose a type's sound, listening to each first. Nothing changes before
 * Save, so listening around is safe; adding or removing a custom sound
 * applies at once, the list being shared. Resolves with the sound saved, or
 * null when cancelled or dismissed.
 */
export async function pickTypeSound(
	plugin: TaskTimeTracker,
	type: GoalSoundType
): Promise<SoundChoice | null> {
	const picked = await pickSound(plugin, {
		title: `${GOAL_SOUND_TYPE_NAMES[type]} sound`,
		sections: soundSections(type),
		initial: plugin.settings.typeSounds[type],
		afterRemoval: DEFAULT_TYPE_SOUNDS[type],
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
	const { settings, liveSettings } = plugin
	const type = goalSoundType(card.goal)
	return pickSound(plugin, {
		title: 'Goal sound',
		sections: soundSections(type, false),
		initial: ownGoalSound(settings.goalSounds, card.key),
		afterRemoval: null,
		fallback: () => {
			const { typeSounds, customSounds } = liveSettings.current
			const sound = typeSounds[type]
			return {
				label: `Default (${soundChoiceName(sound, customSounds)})`,
				sound,
			}
		},
	})
}

/** null: following the fallback row. */
type Picked = { sound: SoundChoice | null }

type PickerOptions = {
	title: string
	sections: SoundSection[]
	initial: SoundChoice | null
	afterRemoval: SoundChoice | null
	fallback?: () => { label: string; sound: SoundChoice }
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
		const { plugin } = this
		const { title, ...props } = this.options
		this.setTitle(title)
		this.picker = mount(SoundPicker, {
			target: this.contentEl,
			props: {
				...props,
				customs: () => this.customRows(),
				listen: (sound: PlayableSound, events: ListenEvents) =>
					plugin.sounds.listen(sound, events),
				onselect: (choice: SoundChoice | null) => (this.choice = choice),
				onadd: () => addCustomSoundFile(plugin),
				onremove: (id: CustomSoundId) => removeCustomSoundAsked(plugin, id),
				onreplace: (id: CustomSoundId) => replaceCustomSoundFile(plugin, id),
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

	private customRows(): CustomSoundRow[] {
		const { vault } = this.plugin.app
		return customSoundRows(
			this.plugin.liveSettings.current.customSounds,
			(path) => vault.getFileByPath(path) !== null
		)
	}
}
