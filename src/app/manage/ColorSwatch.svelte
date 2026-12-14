<script lang="ts">
	import {
		colorChoices,
		forGoals,
		describeColorOrigin,
		type ColorOrigin,
	} from 'core/model/chartColors'
	import { openColorMenu } from 'app/kit/colorMenu'
	import { instantTooltip } from 'app/kit/tooltip'

	type Props = {
		/** The task, tag or goal it colors. */
		name: string
		origin: ColorOrigin
		onpick: (color: string | null) => void
		/** It shows on goals too: offer their palette. */
		forGoal?: boolean
	}

	const { name, origin, onpick, forGoal = false }: Props = $props()
</script>

<!-- Filled with an own color, a ring of an inherited one, dashed without any. -->
<button
	class="swatch"
	class:inherited={origin.own === undefined && origin.fallback !== undefined}
	class:unset={origin.own === undefined && origin.fallback === undefined}
	style:--swatch-color={origin.own ?? origin.fallback?.color}
	aria-label="Set color of {name}"
	use:instantTooltip={() => [{ aside: describeColorOrigin(origin) }]}
	onclick={(event) => {
		const choices = colorChoices(origin)
		openColorMenu(event, forGoal ? forGoals(choices) : choices, onpick)
	}}
></button>
