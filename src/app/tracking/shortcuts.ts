import { Platform } from 'obsidian'
import {
	CONTROL_COMMANDS,
	setShortcutHint,
	shortcutHint,
	type ViewControl,
} from 'core/tracking/shortcuts'
import { printHotkey } from 'app/kit/hotkeys'
import type { TooltipAside } from 'app/kit/tooltip'
import type TaskTimeTracker from 'main'

/**
 * The shortcut of one of the plugin's commands, `''` when none is set, or
 * null on mobile, which has no keyboard shortcuts, and when it cannot be
 * read. Read when asked, so a shortcut set meanwhile shows.
 */
function shortcutOf(plugin: TaskTimeTracker, commandId: string): string | null {
	if (Platform.isMobile) return null
	return printHotkey(plugin.app, `${plugin.manifest.id}:${commandId}`)
}

/**
 * The tooltip line about a command's shortcut, or null for none: an aside,
 * secondary to what the control does.
 */
function commandHint(
	plugin: TaskTimeTracker,
	commandId: string
): TooltipAside | null {
	const name = plugin.commandNames.get(commandId)
	const shortcut = shortcutOf(plugin, commandId)
	return name === undefined || shortcut === null
		? null
		: { aside: shortcutHint(name, shortcut) }
}

export function controlHint(
	plugin: TaskTimeTracker,
	control: ViewControl
): TooltipAside | null {
	return commandHint(plugin, CONTROL_COMMANDS[control])
}

/**
 * The tooltip line naming a command's shortcut, or null when none is set:
 * for controls whose every tooltip would otherwise be an invitation to set
 * one, such as the tab bar's.
 */
export function setShortcutLine(
	plugin: TaskTimeTracker,
	commandId: string
): string | null {
	const shortcut = shortcutOf(plugin, commandId)
	return shortcut === null ? null : setShortcutHint(shortcut)
}

/**
 * A menu item's title with the command's shortcut after it, when one is
 * set; a menu has no tooltips, and an invitation on every item would
 * crowd it. A native menu (macOS) shows only the title's text, so the
 * brackets around the shortcut are in the text; Obsidian's own menu hides
 * them and sets the shortcut apart on the right instead.
 */
export function titleWithShortcut(
	plugin: TaskTimeTracker,
	title: string,
	control: ViewControl | undefined
): string | DocumentFragment {
	const shortcut = control && shortcutOf(plugin, CONTROL_COMMANDS[control])
	if (!shortcut) return title
	const fragment = new DocumentFragment()
	fragment.appendText(title)
	const bracket = (text: string) =>
		fragment.createSpan({ cls: 'task-time-tracker-native-only', text })
	bracket(' (')
	fragment.createSpan({
		cls: 'task-time-tracker-menu-shortcut',
		text: shortcut,
	})
	bracket(')')
	return fragment
}
