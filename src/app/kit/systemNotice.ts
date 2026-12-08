import { Platform } from 'obsidian'
import { plainNoticeText } from 'core/model/noticeText'
import type TaskTimeTracker from 'main'

let isEnabled: () => boolean = () => false

/**
 * The web Notifications API of Obsidian's renderer. Granted without a
 * prompt on desktop (checked 2026-12-08, Obsidian 1.15 on macOS); the
 * system may still ask once. Mobile web views have no such notifications.
 */
export function supportsSystemNotices(): boolean {
	return !Platform.isMobile && typeof Notification !== 'undefined'
}

export function registerSystemNotices(plugin: TaskTimeTracker): void {
	isEnabled = () =>
		plugin.settings.systemNotifications && supportsSystemNotices()
	plugin.register(() => (isEnabled = () => false))
}

/**
 * The notice also as a notification of the system, while Obsidian is in
 * the background: a limit near matters most while you are in another app.
 * Silent, as the goal's own sound plays already.
 */
export function showSystemNotice(message: string): void {
	if (!isEnabled() || window.activeDocument.hasFocus()) return
	const notification = new Notification('Task Time Tracker', {
		body: plainNoticeText(message),
		silent: true,
	})
	notification.onclick = () => {
		window.activeWindow.focus()
		notification.close()
	}
}
