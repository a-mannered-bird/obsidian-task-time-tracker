import { untrack } from 'svelte'

/**
 * Calls `changed` with a value read from `plugin.liveSettings`, once soon
 * after the call and then each time it is replaced, for what is not drawn by
 * a Svelte component. Returns the function that stops it.
 */
export function followSetting<Value>(
	read: () => Value,
	changed: (value: Value) => void
): () => void {
	return $effect.root(() => {
		const value = $derived(read())
		$effect(() => {
			const current = value
			untrack(() => changed(current))
		})
	})
}
