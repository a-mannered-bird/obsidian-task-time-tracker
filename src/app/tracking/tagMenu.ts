import { Menu } from 'obsidian'
import { clickPoint } from 'app/kit/clickPoint'
import { openColorMenu } from 'app/kit/colorMenu'
import { chooseTagEmoji, knownTags, setTagColors } from 'app/manage/tagActions'
import { openTagManager } from 'app/manage/TaskManagerModal'
import { colorChoices, tagColor } from 'core/model/chartColors'
import type TaskTimeTracker from 'main'

/**
 * The menu of a chip in the tag editor: its tag, across every note. `onopen`
 * is given each menu opened, the colors' included.
 */
export async function openTagMenu(
	plugin: TaskTimeTracker,
	event: MouseEvent,
	tag: string,
	onopen: (menu: Menu) => void
): Promise<void> {
	const point = clickPoint(event)
	await plugin.vaultTasks.ensureBuilt()
	const known = knownTags(plugin).includes(tag)
	const color = tagColor(tag, plugin.settings.tagMappings)

	const menu = new Menu()
	menu.addItem((item) =>
		item
			.setTitle(known ? 'Show in tag manager' : 'In the tag manager once saved')
			.setIcon('tags')
			.setDisabled(!known)
			.onClick(() => openTagManager(plugin, tag))
	)
	menu.addItem((item) =>
		item
			.setTitle('Change emoji…')
			.setIcon('smile-plus')
			.onClick(() => void chooseTagEmoji(plugin, tag))
	)
	menu.addItem((item) =>
		item
			.setTitle('Change color…')
			.setIcon('palette')
			.onClick(() =>
				onopen(
					openColorMenu(
						event,
						colorChoices({ own: color }),
						(next) => void setTagColors(plugin, [tag], next)
					)
				)
			)
	)
	onopen(menu)
	menu.showAtPosition(point, event.view?.document)
}
