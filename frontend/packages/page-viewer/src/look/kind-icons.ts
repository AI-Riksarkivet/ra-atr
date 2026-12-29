/** A picture for each kind of block, where there is no room for its name. */
import type { Component } from 'svelte';
import {
	Asterisk,
	Captions,
	ChartColumn,
	Code,
	Hash,
	Heading1,
	Heading2,
	Image,
	Library,
	List,
	PanelBottom,
	PanelLeft,
	PanelTop,
	Sigma,
	SquareDashed,
	Table,
	TableOfContents,
	Tag,
	TextAlignStart,
	type LucideProps,
} from '@lucide/svelte';

const ICONS: ReadonlyMap<string, Component<LucideProps>> = new Map([
	['title', Heading1],
	['section-header', Heading2],
	['text', TextAlignStart],
	['list-item', List],
	['toc', TableOfContents],
	['table', Table],
	['picture', Image],
	['chart', ChartColumn],
	['formula', Sigma],
	['code', Code],
	['caption', Captions],
	['footnote', Asterisk],
	['marginalia', PanelLeft],
	['bibliography', Library],
	['page-header', PanelTop],
	['page-footer', PanelBottom],
	['page-number', Hash],
	['', SquareDashed],
]);

/** By `classKey`; one kind that only the model has a word for looks like another. */
export const kindIcon = (kind: string): Component<LucideProps> => ICONS.get(kind) ?? Tag;
