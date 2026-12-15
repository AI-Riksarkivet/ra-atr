/** Lightweight i18n for ra-atr — Swedish + English */

export type Locale = 'en' | 'sv';

const translations: Record<string, Record<Locale, string>> = {
	// Loading screen
	'app.title': { en: 'ra-atr', sv: 'ra-atr' },
	'app.description': {
		en: 'Transcribe handwritten Swedish historical documents. Run locally in your browser or connect to a GPU server.',
		sv: 'Transkribera handskrivna svenska historiska dokument. Kör lokalt i webbläsaren eller anslut till en GPU-server.',
	},
	'models.pipeline': { en: 'HTR Pipeline', sv: 'HTR-pipeline' },
	'models.ready': { en: 'Models Ready', sv: 'Modeller redo' },
	'models.downloading': { en: 'Downloading', sv: 'Laddar ner' },
	'models.download': { en: 'Download Models', sv: 'Ladda ner modeller' },
	'models.cached': {
		en: 'Cached after first download — loads instantly next time',
		sv: 'Cachad efter första nedladdningen — laddas direkt nästa gång',
	},
	'models.loading': {
		en: 'Loading cached models...',
		sv: 'Laddar cachade modeller...',
	},
	'models.info': {
		en: 'HTR models run entirely in your browser using ONNX Runtime. Total download: ~1.8 GB (cached after first load).',
		sv: 'HTR-modeller körs helt i din webbläsare med ONNX Runtime. Total nedladdning: ~1,8 GB (cachas efter första laddningen).',
	},
	'models.failed': { en: 'Download failed', sv: 'Nedladdning misslyckades' },
	'models.retry': { en: 'Retry', sv: 'Försök igen' },
	'model.choose': { en: 'Choose transcription model', sv: 'Välj transkriptionsmodell' },
	'model.needsWebGpu': {
		en: 'No graphics card with WebGPU found in this browser.',
		sv: 'Inget grafikkort med WebGPU hittades i den här webbläsaren.',
	},

	// Mode picker
	'mode.choose': { en: 'Choose inference mode', sv: 'Välj inferensläge' },
	'mode.gpu.title': { en: 'GPU server', sv: 'GPU-server' },
	'mode.gpu.desc': {
		en: 'Connect to a GPU server for much faster transcription. Requires a running server.',
		sv: 'Anslut till en GPU-server för mycket snabbare transkribering. Kräver en körande server.',
	},
	'mode.gpu.pro.fast': {
		en: 'Much faster — GPU-accelerated inference',
		sv: 'Mycket snabbare — GPU-accelererad inferens',
	},
	'mode.gpu.pro.nodownload': {
		en: 'No large download needed',
		sv: 'Ingen stor nedladdning behövs',
	},
	'mode.gpu.con.server': {
		en: 'Requires access to a GPU server',
		sv: 'Kräver tillgång till en GPU-server',
	},
	'mode.gpu.con.network': {
		en: 'Images are sent to the server for processing',
		sv: 'Bilder skickas till servern för bearbetning',
	},
	'mode.gpu.placeholder': { en: 'http://192.168.1.10:8080', sv: 'http://192.168.1.10:8080' },
	'mode.gpu.connect': { en: 'Connect', sv: 'Anslut' },
	'mode.gpu.connecting': { en: 'Connecting...', sv: 'Ansluter...' },
	'mode.gpu.connected': { en: 'Connected', sv: 'Ansluten' },
	'mode.gpu.error': {
		en: 'Could not connect. Check the URL and try again.',
		sv: 'Kunde inte ansluta. Kontrollera URL:en och försök igen.',
	},
	'mode.wasm.title': { en: 'Run in browser', sv: 'Kör i webbläsaren' },
	'mode.wasm.desc': {
		en: 'Download AI models (~1.8 GB) and run everything on your computer. No data leaves your device.',
		sv: 'Ladda ner AI-modeller (~1,8 GB) och kör allt på din dator. Ingen data lämnar din enhet.',
	},
	'mode.wasm.desc.prefix': {
		en: 'Download AI models',
		sv: 'Ladda ner AI-modeller',
	},
	'mode.wasm.desc.suffix': {
		en: 'and run everything on your computer. No data leaves your device.',
		sv: 'och kör allt på din dator. Ingen data lämnar din enhet.',
	},
	'mode.wasm.pro.private': {
		en: 'Fully private — nothing sent to a server',
		sv: 'Helt privat — inget skickas till en server',
	},
	'mode.wasm.pro.offline': {
		en: 'Works offline after first download',
		sv: 'Fungerar offline efter första nedladdningen',
	},
	'mode.wasm.con.slow': {
		en: 'Slower — uses your CPU, not a GPU',
		sv: 'Långsammare — använder din CPU, inte en GPU',
	},
	'mode.wasm.con.download': { en: 'Requires ~1.8 GB download', sv: 'Kräver ~1,8 GB nedladdning' },
	'mode.wasm.con.download.prefix': { en: 'Requires', sv: 'Kräver' },
	'mode.wasm.cached': { en: 'Models cached — ready to go', sv: 'Modeller cachade — redo att köra' },
	'mode.wasm.continue': { en: 'Continue', sv: 'Fortsätt' },

	// Model names
	'model.layout': { en: 'Layout Detection', sv: 'Layoutdetektering' },
	'model.layout.desc': { en: 'RTMDet regions', sv: 'RTMDet-regioner' },
	'model.yolo': { en: 'Line Detection', sv: 'Raddetektering' },
	'model.yolo.desc': { en: 'YOLO segments', sv: 'YOLO-segment' },
	'model.encoder': { en: 'Text Encoder', sv: 'Textkodare' },
	'model.encoder.desc': { en: 'TrOCR vision', sv: 'TrOCR-vision' },
	'model.decoder': { en: 'Text Decoder', sv: 'Textavkodare' },
	'model.decoder.desc': { en: 'TrOCR language', sv: 'TrOCR-språk' },
	'model.encoder.desc.minicpm': { en: 'MiniCPM-OCR vision', sv: 'MiniCPM-OCR-vision' },
	'model.decoder.desc.minicpm': {
		en: 'MiniCPM-OCR language model and token table',
		sv: 'MiniCPM-OCR-språkmodell och tokentabell',
	},
	'model.tokenizer': { en: 'Tokenizer', sv: 'Tokeniserare' },
	'model.tokenizer.desc': { en: 'Vocabulary', sv: 'Vokabulär' },

	// Upload panel
	'upload.drop': {
		en: 'Drop images here or click to upload',
		sv: 'Släpp bilder här eller klicka för att ladda upp',
	},
	'upload.hint1': {
		en: 'Upload scanned pages of handwritten documents.',
		sv: 'Ladda upp skannade sidor av handskrivna dokument.',
	},
	'upload.hint2': {
		en: 'Then press',
		sv: 'Tryck sedan på',
	},
	'upload.hint3': {
		en: 'to transcribe.',
		sv: 'för att transkribera.',
	},
	'upload.demo': { en: 'Try demo image', sv: 'Testa demobild' },
	'upload.loading': { en: 'Loading...', sv: 'Laddar...' },

	// Toolbar
	'toolbar.home': { en: 'Home', sv: 'Hem' },
	'toolbar.catalog': { en: 'Toggle catalog', sv: 'Visa/dölj katalog' },
	'toolbar.search': { en: 'Search catalog...', sv: 'Sök i katalog...' },
	'toolbar.transcriptions': {
		en: 'Toggle transcriptions',
		sv: 'Visa/dölj transkriptioner',
	},
	'toolbar.boxes': { en: 'Show line boxes', sv: 'Visa radbegränsningar' },
	'toolbar.hideBoxes': { en: 'Hide line boxes', sv: 'Dölj radbegränsningar' },
	'toolbar.textOverlay': {
		en: 'Show transcriptions on image',
		sv: 'Visa transkriptioner på bilden',
	},
	'toolbar.hideTextOverlay': {
		en: 'Hide text overlay',
		sv: 'Dölj textöverlägg',
	},
	'toolbar.selectMode': {
		en: 'Draw region to transcribe',
		sv: 'Rita region att transkribera',
	},
	'toolbar.panMode': {
		en: 'Switch to pan mode',
		sv: 'Byt till panoreringsläge',
	},
	'toolbar.transcribe': { en: 'Transcribe page', sv: 'Transkribera sida' },
	'toolbar.retranscribe': {
		en: 'Re-transcribe page',
		sv: 'Transkribera sida igen',
	},
	'toolbar.filters': { en: 'Image adjustments', sv: 'Bildjusteringar' },
	'toolbar.metadata': { en: 'Page metadata', sv: 'Sidmetadata' },
	'toolbar.fullscreen': { en: 'Fullscreen', sv: 'Helskärm' },
	'toolbar.print': { en: 'Print', sv: 'Skriv ut' },

	// Pending region
	'region.analyzing': { en: 'Analyzing...', sv: 'Analyserar...' },

	// Export
	'export.title': {
		en: 'Export transcriptions',
		sv: 'Exportera transkriptioner',
	},
	'export.plainText': { en: 'Plain text', sv: 'Ren text' },

	// GPU settings
	'gpu.title': { en: 'GPU Inference Server', sv: 'GPU-inferensserver' },
	'gpu.connect': { en: 'Connect', sv: 'Anslut' },
	'gpu.connectGpu': {
		en: 'Connect to GPU server',
		sv: 'Anslut till GPU-server',
	},
	'gpu.connected': { en: 'Connected', sv: 'Ansluten' },
	'gpu.failed': { en: 'Failed to connect', sv: 'Kunde inte ansluta' },
	'gpu.disconnect': {
		en: 'Disconnect (use WASM)',
		sv: 'Koppla från (använd WASM)',
	},
	'gpu.local': {
		en: 'Using local WASM inference',
		sv: 'Använder lokal WASM-inferens',
	},

	// Transcription panel
	'transcription.pressPlay': { en: 'Press', sv: 'Tryck' },
	'transcription.toTranscribe': {
		en: 'to transcribe this page',
		sv: 'för att transkribera denna sida',
	},
	'transcription.filter': {
		en: 'Filter transcriptions...',
		sv: 'Filtrera transkriptioner...',
	},
	'transcription.ready': { en: 'Ready', sv: 'Klar' },
	'transcription.noRegions': {
		en: 'No regions detected',
		sv: 'Inga regioner hittades',
	},

	// Page reader
	'reader.name': { en: 'Page reader (diffu)', sv: 'Sidläsare (diffu)' },
	'reader.desc': {
		en: 'Reads a whole page in one pass, block by block in reading order',
		sv: 'Läser en hel sida i ett svep, block för block i läsordning',
	},
	'reader.private': {
		en: 'Runs in your browser. Nothing is uploaded.',
		sv: 'Körs i din webbläsare. Inget laddas upp.',
	},
	'reader.ready': { en: 'Page reader ready', sv: 'Sidläsaren är redo' },
	'reader.starting': { en: 'Starting', sv: 'Startar' },
	'reader.step.selfcheck': { en: 'Checking the graphics card', sv: 'Kontrollerar grafikkortet' },
	'reader.step.download': { en: 'Downloading the model', sv: 'Laddar ner modellen' },
	'reader.step.session': { en: 'Preparing the model', sv: 'Förbereder modellen' },
	'reader.step.warmup': { en: 'Warming up', sv: 'Värmer upp' },
	'reader.fromDisk': {
		en: "from this browser's storage",
		sv: 'från webbläsarens lagring',
	},
	'reader.of': { en: 'of', sv: 'av' },
	'reader.cpu.title': {
		en: 'No graphics card with WebGPU found',
		sv: 'Inget grafikkort med WebGPU hittades',
	},
	'reader.cpu.body': {
		en: 'The page reader can run on the processor instead. It is slower (half a minute a page or more), needs several GB of memory, and reads the page at a reduced size, so small handwriting is read worse.',
		sv: 'Sidläsaren kan köras på processorn i stället. Det går långsammare (en halv minut per sida eller mer), kräver flera GB minne, och sidan läses i mindre storlek, så liten handstil läses sämre.',
	},
	'reader.cpu.continue': { en: 'Continue anyway', sv: 'Fortsätt ändå' },
	'reader.back': { en: 'Back', sv: 'Tillbaka' },
	'reader.failed': { en: 'The page reader did not load', sv: 'Sidläsaren kunde inte laddas' },
	'reader.read': { en: 'Read page', sv: 'Läs sidan' },
	'reader.reread': { en: 'Read page again', sv: 'Läs sidan igen' },
	'reader.shiftVolume': { en: 'Shift+click: whole volume', sv: 'Skift+klick: hela volymen' },
	'reader.stop': { en: 'Stop reading', sv: 'Avbryt läsningen' },
	'reader.region': {
		en: 'Draw a region to read as a page of its own (for example one page of an opening)',
		sv: 'Rita en region som läses som en egen sida (till exempel ena sidan i ett uppslag)',
	},
	'reader.readStep.prepare': { en: 'Preparing the image', sv: 'Förbereder bilden' },
	'reader.readStep.vision': { en: 'Looking at the page', sv: 'Tittar på sidan' },
	'reader.readStep.write': { en: 'Writing', sv: 'Skriver' },
	'reader.waiting': { en: 'Waiting', sv: 'Väntar' },
	'reader.status.incomplete': {
		en: 'Incomplete: the reading was cut off at the length limit. Read the page in regions.',
		sv: 'Ofullständig: läsningen bröts vid längdgränsen. Läs sidan i regioner.',
	},
	'reader.status.stopped': {
		en: 'Stopped: the reading is not complete.',
		sv: 'Avbruten: läsningen är inte fullständig.',
	},
	'reader.status.error': { en: 'The reading failed', sv: 'Läsningen misslyckades' },
	'reader.status.tooLarge': {
		en: 'The page is too large for this graphics card.',
		sv: 'Sidan är för stor för det här grafikkortet.',
	},
	'reader.status.readScaled': { en: 'Read scaled down', sv: 'Läs nedskalad' },
	'reader.status.scaled': {
		en: 'Read scaled down to {px} px on the longer side.',
		sv: 'Läst nedskalad till {px} px på längsta sidan.',
	},
	'reader.status.region': { en: 'Region', sv: 'Region' },
	'reader.notSaved': {
		en: 'Not saved to the server: pages read by the page reader stay in this browser tab.',
		sv: 'Sparas inte på servern: sidor som lästs av sidläsaren finns bara i den här webbläsarfliken.',
	},
	'reader.pressPlay': { en: 'to read the page', sv: 'för att läsa sidan' },

	// Theme
	'theme.toggle': { en: 'Toggle theme', sv: 'Byt tema' },
};

// Persisted locale state
const STORAGE_KEY = 'ra-atr-locale';

function getInitialLocale(): Locale {
	if (typeof localStorage !== 'undefined') {
		const stored = localStorage.getItem(STORAGE_KEY);
		if (stored === 'sv' || stored === 'en') return stored;
	}
	// Auto-detect from browser
	if (typeof navigator !== 'undefined') {
		const lang = navigator.language.toLowerCase();
		if (lang.startsWith('sv')) return 'sv';
	}
	return 'en';
}

let currentLocale = $state<Locale>(getInitialLocale());

export function getLocale(): Locale {
	return currentLocale;
}

export function setLocale(locale: Locale) {
	currentLocale = locale;
	if (typeof localStorage !== 'undefined') {
		localStorage.setItem(STORAGE_KEY, locale);
	}
}

export function t(key: string): string {
	const entry = translations[key];
	if (!entry) return key;
	return entry[currentLocale] ?? entry['en'] ?? key;
}

export function locale(): Locale {
	return currentLocale;
}
