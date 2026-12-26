/** What an import of a file gives that is no code: the server is one file, with these in it. */
declare module '*.onnx' {
	const path: string;
	export default path;
}
declare module '*.wasm' {
	const path: string;
	export default path;
}
declare module '*.md' {
	const text: string;
	export default text;
}
