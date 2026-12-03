import { Modal } from 'obsidian'
import { mount, unmount } from 'svelte'
import { exactQuery } from 'core/manage/exactQuery'
import Manager from './Manager.svelte'
import type { ManagerTab } from './managerTable.svelte'
import type TaskTimeTracker from 'main'

/**
 * Task management panel on its Tasks tab: a table over every task of the
 * vault's daily notes, filtered down to `task` when given.
 */
export function openTaskManager(plugin: TaskTimeTracker, task?: string): void {
	new ManagerModal(plugin, 'tasks', {
		task: task === undefined ? '' : exactQuery(task),
	}).open()
}

/** The same panel on its Tags tab, filtered down to `tag` when given. */
export function openTagManager(plugin: TaskTimeTracker, tag?: string): void {
	new ManagerModal(plugin, 'tags', {
		tag: tag === undefined ? '' : exactQuery(tag),
	}).open()
}

/** The same panel on its Metrics tab, filtered to `metric` when given. */
export function openMetricManager(
	plugin: TaskTimeTracker,
	metric?: string
): void {
	new ManagerModal(plugin, 'metrics', { metric: metric ?? '' }).open()
}

/** The same panel on one of its tabs, showing only the rows with issues. */
export function openManagerIssues(
	plugin: TaskTimeTracker,
	tab: ManagerTab
): void {
	new ManagerModal(plugin, tab, { issuesOnly: true }).open()
}

/** The filters the panel opens with; `issuesOnly` is the opening tab's. */
type Filters = {
	task?: string
	tag?: string
	metric?: string
	issuesOnly?: boolean
}

class ManagerModal extends Modal {
	private view: ReturnType<typeof mount> | undefined

	constructor(
		private plugin: TaskTimeTracker,
		private tab: ManagerTab,
		private filters: Filters = {}
	) {
		super(plugin.app)
	}

	onOpen(): void {
		this.setTitle('Manage tracking data')
		this.modalEl.addClass('task-time-tracker-manager-modal')
		this.view = mount(Manager, {
			target: this.contentEl,
			props: {
				plugin: this.plugin,
				close: () => this.close(),
				tab: this.tab,
				taskQuery: this.filters.task ?? '',
				tagQuery: this.filters.tag ?? '',
				metricQuery: this.filters.metric ?? '',
				issuesOnly: this.filters.issuesOnly ?? false,
			},
		})
	}

	onClose(): void {
		if (this.view) void unmount(this.view)
		this.contentEl.empty()
		// Warnings dismissed, tags and goals only the settings know.
		this.plugin.issues.recheck()
	}
}
