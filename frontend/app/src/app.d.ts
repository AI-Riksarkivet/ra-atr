// WebGPU's types (GPUAdapter, GPUDevice, ...) for the page reader's worker.
/// <reference types="@webgpu/types" />

/** Where the site serves the ONNX Runtime's files (`/ort/<version>/`), set by vite.config.ts. */
declare const __ORT_BASE__: string;
/** Where pdf.js' own files are served from. */
declare const __PDF_BASE__: string;
/** Which version of the app this is: package.json's number and the commit, set by vite.config.ts. */
declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;

declare namespace App {
	interface Error {
		/** In the program's own words, for whoever looks for the cause (hooks.client.ts). */
		detail?: string;
		/** The page is there, but could not be fetched. */
		isMissing?: boolean;
	}
}
