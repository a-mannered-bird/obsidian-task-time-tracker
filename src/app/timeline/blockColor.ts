import { taskColor } from 'core/model/chartColors'
import type { TagMapping } from 'core/model/types/tags'

/**
 * Only colors chosen in settings: the stats cycle assigns colors by rank of
 * time worked, so a block would change color while its clock is dragged.
 */
export function blockColor(
	taskName: string,
	tags: string[],
	taskColors: Record<string, string>,
	tagMappings: TagMapping[]
): string {
	return (
		taskColor(taskName, tags, taskColors, tagMappings) ??
		'var(--interactive-accent)'
	)
}
