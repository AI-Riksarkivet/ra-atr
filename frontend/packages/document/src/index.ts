export {
	EXPORT_FORMATS,
	exportPages,
	exportTraining,
	fileName,
	hasContentFor,
	outlinePage,
	previewPage,
	type ExportedFile,
	type ExportFormat,
	type ExportOptions,
	type FormatId,
	type Outline,
} from './export.ts';
export type { DocumentPart } from './formats/docx.ts';
export { hasPictures } from './formats/cutouts.ts';
export type { Sheet } from './formats/xlsx.ts';
export {
	croppedTo,
	arrangementOf,
	AS_SCANNED,
	isSamePart,
	partsOf,
	turnedBy,
	turnedOnce,
	wholeOf,
	type Arrangement,
} from './arrangement.ts';
export { fromBase64, toBase64 } from './base64.ts';
export {
	compareTexts,
	inAll,
	measureText,
	type Amount,
	type Apart,
	type ComparedLine,
	type Comparison,
	type Measured,
} from './compare/compare.ts';
export { placedAs } from './compare/places.ts';
export type { Transcription } from './import/blocks.ts';
export { readPdfText, type PdfPiece } from './import/pdf-text.ts';
export { readTranscription, TRANSCRIPTIONS } from './import/import.ts';
export { PICTURE_LISTS, readPictureList, type ListedPicture } from './import/picture-list.ts';
export {
	cellOfWords,
	classKey,
	isHeading,
	captionAt,
	isPictureKind,
	isShownAsPicture,
	isTable,
	tableRows,
} from './blocks.ts';
export { lostWords, standInColumns } from './columns.ts';
export { certaintyOf, certaintyOver, UNSURE_LINE, UNSURE_WORD } from './certainty.ts';
export { csvOf } from './formats/data.ts';
export type { PageImage } from './formats/pdf.ts';
export { byKind, KINDS, kindName, kindsOn, type Locale } from './kinds.ts';
export { placeBetween, roomFor, shareOf, type Room } from './between.ts';
export { writeText as pageText } from './formats/text.ts';
export {
	asRead,
	boundsOf,
	centredIn,
	areSeen,
	isSeen,
	isWorkedOn,
	pageName,
	placeOfLine,
	plainName,
	readerLineIds,
	type About,
	type BBox,
	type Line,
	type LineGroup,
	type LineWord,
	type Looked,
	type Page,
	type Point,
	type Rect,
	type Size,
} from './page.ts';
export {
	pagePoint,
	pageRect,
	isOnPart,
	partSize,
	scanPoint,
	scanRect,
	turned,
	type Part,
	type Turn,
} from './part.ts';
export { cellsOf, piecesOf, type Piece } from './pieces.ts';
export {
	carryTags,
	cutTags,
	joinTags,
	TAG_KINDS,
	taggedIn,
	tagKind,
	withTag,
	wordsTouched,
	type Tag,
	type TaggedText,
} from './tags.ts';
export {
	hasWordOf,
	linesThatFit,
	passagesOf,
	questionOf,
	Ranking,
	readyPage,
	type Fit,
	type PassageText,
	type Question,
	type ReadyPage,
} from './ranking.ts';
export { marginNotes, withNotesInPlace } from './margin.ts';
export { notesApart, type RegionPart } from './notes-apart.ts';
export { hasCutWords } from './whole-words.ts';
export { readingOrder } from './reading-order.ts';
export {
	findsIn,
	foundLines,
	PageText,
	partsOfFind,
	rangesOf,
	similarIn,
	typedFor,
	wordRanges,
	wordsAt,
	wordsWithin,
	type Find,
	type FoundLine,
	type FoundWord,
	type Range,
} from './search.ts';
