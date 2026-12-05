/** Audio clips are embedded in main.js by esbuild's binary loader. */
declare module '*.mp3' {
	const bytes: Uint8Array
	export default bytes
}
