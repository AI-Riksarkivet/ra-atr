export { CLAUDE, claudeReader, costOf, tryClaude, type Used } from './claude.ts';
export { boxToPixels, splitBlocks, type About, type Block, type Finish } from './answer.ts';
export {
	ArchiveError,
	fetchPageImage,
	fetchPageText,
	fetchPicture,
	givesPictures,
	findVolume,
	pageImageUrl,
	pageThumbUrl,
	pictureIdIn,
	type ArchiveProblem,
	type ArchiveVolume,
} from './archive.ts';
export { ALL_HOLDINGS, holdingsIn, type Holding } from './holdings.ts';
export {
	findLibraryVolume,
	isWebAddress,
	manifestIn,
	LibraryError,
	pictureAddress,
	smallAddress,
	webAddress,
	type LibraryProblem,
	type LibraryVolume,
	type PictureSource,
} from './iiif.ts';
export { apiRoot, EndpointError, reach, type EndpointProblem } from './asking.ts';
export { carry, NO_PLACE, readWords, wordsIn } from './carry.ts';
export { Certainty, logSumExp, sureOfLine } from './confidence.ts';
export { answerOf, PROMPT } from './dialect.ts';
export {
	endpointReader,
	servedAt,
	type BlockAnswer,
	type BlockReader,
	type Endpoint,
	type EndpointReader,
	type Served,
} from './endpoint.ts';
export {
	PICTURE_KINDS_FILES,
	PICTURE_KINDS_SIZE,
	pictureFeed,
	pictureKindIn,
} from './picture-kinds.ts';
export {
	PICTURE_MEANING_FILES,
	PICTURE_MEANING_ROW,
	PICTURE_MEANING_SIZE,
	PICTURE_WORDS_FILE,
	PICTURE_WORDS_SIZE,
	pictureInput,
	questionOf,
} from './picture-meaning.ts';
export { meaningModelAt, rowFrom, rowOfWords, type MeaningServer } from './served-meaning.ts';
export { FINDER_NETWORKS, finderWeights, pagesOn, type FinderNetwork } from './finder.ts';
export {
	LEARNED_KINDS,
	suggestionsIn,
	type TaggerAnswers,
	TAGGER_FILES,
	TAGGER_KINDS,
	TAGGER_SIZE,
	TAGGER_SIZES,
	taggerInputs,
	taggerPieces,
	wantedOf,
	WordCutter,
	type Suggestion,
	type TaggerPiece,
	type Vocabulary,
	type Wanted,
} from './tagger.ts';
export { likeness, piecesOf, rowOf, SAGA, SMALL, type MeaningModel } from './meaning.ts';
export { arrangementFor, asOneSheet, isOpening, type Automatic, type Finding } from './finding.ts';
export {
	protocolReader,
	type FoundBlock,
	type FoundLine,
	type ProtocolReader,
	type ServedModel,
} from './model-protocol.ts';
export { hasLostTheText, hasRunAway, keptOf } from './loops.ts';
export { inside, type Standing } from './inside.ts';
export { MOST_CELLS } from './tables.ts';
export {
	mannerOf,
	readerAmong,
	wordsFor,
	type Named,
	type OwnPrompt,
	type Words,
} from './manners.ts';
export { isUpright } from './orientation.ts';
export { askLeave, asksFirst, barTo, besides } from './own-network.ts';
export { PAGE_READERS, titleOf } from './page-readers.ts';
export type { Pictures } from './pictures.ts';
export { classOfOpen } from './text.ts';
export { Silence } from './silence.ts';
export type { Pixels } from './thumbnail.ts';
export {
	lookedAt,
	readerWords,
	tokenSpans,
	type Geometry,
	type Look,
	type Others,
	type Pieces,
	type ReaderWord,
} from './words.ts';
export { type Given, isAstray } from './astray.ts';
export { passedOver } from './skipped.ts';
export { leftBeside, type Passage, type ReadLine } from './beside.ts';
export { placedLines, putIn, type Answer } from './put-in.ts';
export { grayOf } from './word-places/gray.ts';
export type { Gray } from './word-places/ink.ts';
export { boxed, placeable } from './word-places/known.ts';
export { placeOnPage, type LineToPlace } from './word-places/page.ts';
