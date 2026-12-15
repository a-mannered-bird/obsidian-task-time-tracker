import type { Menu } from 'obsidian'
import {
	colorChoices,
	forGoals,
	mainTag,
	tagColor,
	tagColorTitle,
	taskColorOrigin,
} from 'core/model/chartColors'
import type TaskTimeTracker from 'main'
import { openColorMenu } from 'app/kit/colorMenu'
import { openTaskManager } from 'app/manage/TaskManagerModal'
import { setTagColors } from 'app/manage/tagActions'
import { setTaskColors } from 'app/manage/taskActions'

/** What the menu of a block offers for its task, whatever lane it is in. */
export function addTaskItems(
	plugin: TaskTimeTracker,
	menu: Menu,
	taskName: string,
	tags: string[],
	position: { x: number; y: number }
) {
	const { taskColors, tagMappings } = plugin.settings
	// Also the way to the issues of a block too short for its warning button.
	menu.addItem((item) =>
		item
			.setTitle('Manage task')
			.setIcon('list-checks')
			.onClick(() => openTaskManager(plugin, taskName))
	)
	const origin = taskColorOrigin(taskName, tags, taskColors, tagMappings)
	menu.addItem((item) =>
		item
			.setTitle(`Color of ${taskName}…`)
			.setIcon('palette')
			.onClick(() =>
				openColorMenu(
					position,
					colorChoices(origin),
					(color) => void setTaskColors(plugin, [taskName], color)
				)
			)
	)
	const tag = mainTag(tags, tagMappings)
	if (tag === undefined) return
	menu.addItem((item) =>
		item
			.setTitle(tagColorTitle(tag, origin.own !== undefined))
			.setIcon('tags')
			.onClick(() =>
				openColorMenu(
					position,
					forGoals(colorChoices({ own: tagColor(tag, tagMappings) })),
					(color) => void setTagColors(plugin, [tag], color)
				)
			)
	)
}
