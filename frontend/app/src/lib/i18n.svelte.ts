/** The interface in Swedish and English. A key that is not in the table is a type error where it is used. */

import { keep, recall } from '#lib/kept.ts';

export type Locale = 'en' | 'sv';

const translations = {
	'app.title': { en: 'RA-ATR', sv: 'RA-ATR' },
	cancel: { en: 'Cancel', sv: 'Avbryt' },
	close: { en: 'Close', sv: 'Stäng' },
	done: { en: 'Done', sv: 'Klar' },
	remove: { en: 'Remove', sv: 'Ta bort' },
	save: { en: 'Save', sv: 'Spara' },
	show: { en: 'Show', sv: 'Visa' },
	tryAgain: { en: 'Try again', sv: 'Försök igen' },
	undo: { en: 'Undo', sv: 'Ångra' },
	redo: { en: 'Redo', sv: 'Gör om' },
	opensNewTab: { en: '(opens in a new tab)', sv: '(öppnas i en ny flik)' },
	ownWindow: { en: 'Open the app in its own window', sv: 'Öppna appen i ett eget fönster' },
	notices: { en: 'Notices', sv: 'Meddelanden' },
	'notices.close': { en: 'Close the notice', sv: 'Stäng meddelandet' },

	// The frame
	'nav.skip': { en: 'Skip to the content', sv: 'Hoppa till innehållet' },
	'nav.home': { en: '{app}, to the start page', sv: '{app}, till startsidan' },
	'nav.catalogue': { en: 'Catalogue', sv: 'Arkivkatalog' },
	'nav.search': { en: 'Search', sv: 'Sök' },
	'nav.label': { en: 'Parts of the app', sv: 'Appens delar' },
	'trail.label': { en: 'Where you are', sv: 'Var du är' },
	'trail.found': { en: 'Back to results', sv: 'Tillbaka till träffarna' },
	'trail.back.page': { en: 'Back to page {n}', sv: 'Tillbaka till sida {n}' },
	'trail.back.volume': { en: 'Back to {name}', sv: 'Tillbaka till {name}' },
	'trail.pages': { en: 'All pages', sv: 'Alla sidor' },
	settings: { en: 'Settings', sv: 'Inställningar' },
	'settings.language': { en: 'Language', sv: 'Språk' },
	'settings.mode': { en: 'Light or dark', sv: 'Ljust eller mörkt' },
	'mode.light': { en: 'Light', sv: 'Ljust' },
	'mode.dark': { en: 'Dark', sv: 'Mörkt' },
	'mode.system': { en: 'As the computer is set', sv: 'Som datorn är inställd' },
	'settings.theme': { en: 'Theme', sv: 'Tema' },
	'theme.ink': { en: 'Ink', sv: 'Bläck' },
	'theme.ink.about': {
		en: 'Neutral greys, a blue-violet accent',
		sv: 'Neutrala gråtoner, blåviolett accent',
	},
	'theme.fjord': { en: 'Fjord', sv: 'Fjord' },
	'theme.fjord.about': {
		en: 'Cool blue-grey, a sea-glass teal',
		sv: 'Kall blågrå, sjögrön accent',
	},
	'theme.paper': { en: 'Paper', sv: 'Papper' },
	'theme.paper.about': { en: 'Warm paper, a sealing-wax red', sv: 'Varmt papper, lackröd accent' },
	'theme.ember': { en: 'Ember', sv: 'Glöd' },
	'theme.ember.about': { en: 'Cream, a burnt orange', sv: 'Gräddvitt, bränd orange' },
	'theme.moss': { en: 'Moss', sv: 'Mossa' },
	'theme.moss.about': { en: 'Green-grey, a forest green', sv: 'Grågrönt, skogsgrön accent' },
	'theme.contrast': { en: 'Contrast', sv: 'Kontrast' },
	'theme.contrast.about': {
		en: 'Black and white, for the clearest text',
		sv: 'Svart och vitt, för tydligast text',
	},
	accent: { en: 'Accent colour', sv: 'Accentfärg' },
	'accent.theme': { en: 'The theme’s own', sv: 'Temats egen' },
	'accent.about': {
		en: 'The colour of what is chosen and what to press. Where it would be hard to read, it is made lighter or darker.',
		sv: 'Färgen på det som är valt och det man trycker på. Där den vore svår att läsa görs den ljusare eller mörkare.',
	},
	'settings.speed': { en: 'Frame rate (FPS)', sv: 'Bildfrekvens (FPS)' },
	'settings.speed.hidden': { en: 'Not shown', sv: 'Visas inte' },
	'settings.speed.shown': { en: 'Shown', sv: 'Visas' },
	'settings.licences': { en: 'Licences', sv: 'Licenser' },
	'settings.licences.save': { en: 'Save the licences', sv: 'Spara licenserna' },

	// Going to a volume, a part of the app or a command by typing
	'goto.title': { en: 'Go to', sv: 'Gå till' },
	'goto.about': {
		en: 'Go to a volume, or find a command',
		sv: 'Gå till en volym, eller hitta ett kommando',
	},
	'goto.start': { en: 'Start page', sv: 'Startsidan' },
	'goto.deeds': { en: 'Commands', sv: 'Kommandon' },
	'goto.engine': { en: 'Choose the model that reads', sv: 'Välj modell som läser' },
	'goto.dark': { en: 'Dark mode', sv: 'Mörkt läge' },
	'goto.light': { en: 'Light mode', sv: 'Ljust läge' },
	'goto.search': { en: 'Search all pages for “{words}”', sv: 'Sök efter ”{words}” på alla sidor' },

	// The list of all keys
	'keys.title': { en: 'Keyboard shortcuts', sv: 'Kortkommandon' },
	'keys.about': {
		en: 'They work wherever you are, but not in a field, a menu or a dialog.',
		sv: 'De fungerar var du än är, utom i ett fält, en meny eller en dialogruta.',
	},
	'keys.or': { en: 'or', sv: 'eller' },
	'keys.gallery': { en: 'To the gallery', sv: 'Till galleriet' },
	'keys.read': { en: 'Read the page, or read it again', sv: 'Läs sidan, eller läs den igen' },
	'keys.leave': {
		en: 'Put the tool away and choose nothing',
		sv: 'Lägg undan verktyget och välj inget',
	},
	'keys.bare': { en: 'Hide or show the marks', sv: 'Dölj eller visa markeringarna' },
	'keys.line.before': { en: 'The line before', sv: 'Föregående rad' },
	'keys.line.after': { en: 'The next line', sv: 'Nästa rad' },
	'keys.earlier': {
		en: 'Move the chosen region or line earlier in the text',
		sv: 'Flytta den valda regionen eller raden tidigare i texten',
	},
	'keys.later': {
		en: 'Move it later in the text',
		sv: 'Flytta den senare i texten',
	},
	'keys.along': {
		en: 'In the text: the next word, or cell of a table',
		sv: 'I texten: nästa ord, eller cell i en tabell',
	},
	'keys.along.words': { en: 'In a table: word by word', sv: 'I en tabell: ord för ord' },
	'keys.check': {
		en: 'Right as it is, and on to the next unsure line',
		sv: 'Stämmer som den är, och vidare till nästa osäkra rad',
	},
	'keys.remove': {
		en: 'Remove the chosen region or line, or empty the cell',
		sv: 'Ta bort vald region eller rad, eller töm cellen',
	},
	'keys.find.next': { en: 'The next find', sv: 'Nästa träff' },
	'keys.find.before': { en: 'The find before', sv: 'Föregående träff' },
	'keys.editing': { en: 'Correcting a line', sv: 'När du rättar en rad' },
	'keys.save.next': {
		en: 'Save and take the next line, or cell of a table',
		sv: 'Spara och ta nästa rad, eller cell i en tabell',
	},
	'keys.save.before': {
		en: 'Save and take the line or cell before',
		sv: 'Spara och ta föregående rad eller cell',
	},
	'keys.save.not': { en: 'Leave the line as it was', sv: 'Lämna raden som den var' },
	'keys.line.join': {
		en: 'At the beginning of a line: join it with the one above',
		sv: 'I början av en rad: slå ihop den med raden ovanför',
	},
	'keys.pan': {
		en: 'Move over the page after a press on it, with Shift faster',
		sv: 'Flytta över sidan efter ett tryck på den, med Skift snabbare',
	},
	'keys.table': { en: 'Enlarged table', sv: 'Förstorad tabell' },
	'keys.cell.beside': {
		en: 'The cell beside, above or below',
		sv: 'Cellen bredvid, ovanför eller nedanför',
	},
	'keys.cell.next': { en: 'The next cell', sv: 'Nästa cell' },
	'keys.cell.before': { en: 'The cell before', sv: 'Föregående cell' },
	'keys.cell.ends': {
		en: 'The first or last cell of the row',
		sv: 'Radens första eller sista cell',
	},
	'keys.cell.corners': {
		en: 'The first or last cell of the table',
		sv: 'Tabellens första eller sista cell',
	},
	'keys.cell.screens': { en: 'A screenful up or down', sv: 'En skärm uppåt eller nedåt' },
	'keys.cell.write': {
		en: 'Correct the cell; typing writes it anew',
		sv: 'Rätta cellen; att skriva ersätter den',
	},
	'keys.cell.empty': { en: 'Empty the chosen cells', sv: 'Töm de valda cellerna' },
	'keys.cells.more': { en: 'Choose several cells', sv: 'Välj flera celler' },
	'keys.cells.far': {
		en: 'Choose to the end of the row or the table, or a screenful more',
		sv: 'Välj till radens eller tabellens slut, eller en skärm till',
	},
	'keys.cells.all': { en: 'Choose the whole table', sv: 'Välj hela tabellen' },
	'keys.cells.unpick': {
		en: 'Let go of the chosen cells; once more: back to the page',
		sv: 'Släpp de valda cellerna; en gång till: tillbaka till sidan',
	},
	'keys.pages': { en: 'Gallery', sv: 'Galleri' },
	'keys.tile.beside': {
		en: 'The page beside, above or below',
		sv: 'Sidan bredvid, ovanför eller nedanför',
	},
	'keys.tile.ends': { en: 'The first or last page', sv: 'Första eller sista sidan' },
	'keys.tile.open': { en: 'Open the page', sv: 'Öppna sidan' },
	'keys.pick': { en: 'Select the page, or let go of it', sv: 'Välj sidan, eller välj bort den' },
	'keys.pick.row': {
		en: 'Select all from the last selected page to this one',
		sv: 'Välj alla från den senast valda sidan till den här',
	},
	'keys.pick.all': { en: 'Select all pages shown', sv: 'Välj alla sidor som visas' },
	'keys.unpick': { en: 'Let go of the selected pages', sv: 'Avmarkera de valda sidorna' },
	'keys.search': { en: 'Search the volume', sv: 'Sök i volymen' },
	'keys.search.all': { en: 'Search in all volumes', sv: 'Sök i alla volymer' },
	'keys.replace.undo': { en: 'Take a replacement back', sv: 'Ångra en ersättning' },
	'keys.replace.redo': { en: 'Make it again', sv: 'Gör om den' },
	'keys.larger': {
		en: 'Larger pictures, in fewer columns',
		sv: 'Större bilder, i färre kolumner',
	},
	'keys.smaller': {
		en: 'Smaller pictures, in more columns',
		sv: 'Mindre bilder, i fler kolumner',
	},
	'keys.fit': { en: 'The app chooses the number of columns', sv: 'Appen väljer antalet kolumner' },
	'keys.everywhere': { en: 'Everywhere', sv: 'Överallt' },
	'keys.window.larger': { en: 'Everything larger', sv: 'Allt större' },
	'keys.window.smaller': { en: 'Everything smaller', sv: 'Allt mindre' },
	'keys.window.usual': { en: 'The usual size', sv: 'Vanlig storlek' },

	// The start page
	'start.question': { en: 'What do you want to read?', sv: 'Vad vill du läsa?' },
	'start.what': {
		en: 'Pictures of handwriting and print become text, which you can correct, search and export.',
		sv: 'Bilder av handskrift och tryck blir text som du kan rätta, söka i och exportera.',
	},
	'start.line': {
		en: 'A handwritten line of a moving certificate from 1773',
		sv: 'En handskriven rad ur ett flyttningsbevis från 1773',
	},

	'add.drop': {
		en: 'Drop pictures, a PDF or a folder here',
		sv: 'Släpp bilder, en PDF eller en mapp här',
	},
	'add.choose': { en: 'Choose files', sv: 'Välj filer' },
	'add.opening': { en: 'Opening {name}', sv: 'Öppnar {name}' },
	'add.opened.one': { en: '{names} is open', sv: '{names} är öppnad' },
	'add.opened.many': { en: '{names} are open', sv: '{names} är öppnade' },
	'add.files.one': { en: '{n} file', sv: '{n} fil' },
	'add.files.many': { en: '{n} files', sv: '{n} filer' },
	'add.dropping': { en: 'Let go to open them', sv: 'Släpp för att öppna dem' },
	'add.kinds': {
		en: 'JPEG, PNG, TIFF or PDF, also with their transcriptions or in a ZIP file, or a saved volume. A copied picture can be pasted.',
		sv: 'JPEG, PNG, TIFF eller PDF, även med transkriptioner eller i en ZIP-fil, eller en sparad volym. En kopierad bild går att klistra in.',
	},
	'add.folder': { en: 'Choose a folder', sv: 'Välj en mapp' },
	'add.filter': {
		en: 'Pictures, PDFs, transcriptions, ZIP files and saved volumes',
		sv: 'Bilder, PDF:er, transkriptioner, ZIP-filer och sparade volymer',
	},
	'add.failed': {
		en: 'This could not be read: {why}',
		sv: 'Det här gick inte att läsa: {why}',
	},
	'add.withheld': {
		en: 'Files do not reach the app that way here. Choose them on the start page.',
		sv: 'Filer når inte appen på det sättet här. Välj dem på startsidan.',
	},
	'add.refused': {
		en: '{name} is of a kind that cannot be opened here. Save it as JPEG, PNG or PDF first.',
		sv: '{name} är av en sort som inte kan öppnas här. Spara den som JPEG, PNG eller PDF först.',
	},
	'add.gone': {
		en: '{name} could not be read. It was moved or deleted, its disk is not connected, or you may not open it.',
		sv: '{name} gick inte att läsa. Filen har flyttats eller raderats, disken är inte ansluten, eller så får du inte öppna den.',
	},
	'add.several': {
		en: '{n} files could not be opened: {names}. They are damaged, locked with a password, or cannot be read.',
		sv: '{n} filer gick inte att öppna: {names}. De är skadade, låsta med ett lösenord eller går inte att läsa.',
	},
	'add.locked': {
		en: '{name} is locked with a password. Save it without one, and open that.',
		sv: '{name} är låst med ett lösenord. Spara den utan lösenord och öppna den i stället.',
	},
	'add.broken': {
		en: '{name} could not be opened: it is damaged, or not what its name says.',
		sv: '{name} gick inte att öppna: filen är skadad, eller något annat än namnet säger.',
	},
	'add.noPicture': {
		en: '{name} could not be opened: it is damaged, or not a picture that can be shown here. If another program can open it, save it there as JPEG or PNG.',
		sv: '{name} gick inte att öppna: filen är skadad, eller ingen bild som kan visas här. Om ett annat program kan öppna den, spara den där som JPEG eller PNG.',
	},
	'add.unreachable': {
		en: 'To open {name}, a part of ra-atr has to be fetched first. Check the network and try again.',
		sv: 'För att öppna {name} måste en del av ra-atr hämtas först. Kontrollera nätverket och försök igen.',
	},
	'add.packed': {
		en: '{name} is packed in a way that cannot be opened here. Unpack it first, and open its folder.',
		sv: '{name} är packad på ett sätt som inte går att öppna här. Packa upp den först och öppna mappen.',
	},
	'add.nothing': {
		en: 'There is nothing in {name} that can be opened here.',
		sv: 'Det finns inget i {name} som kan öppnas här.',
	},
	'add.empty': {
		en: 'There are no pictures in {folder}.',
		sv: 'Det finns inga bilder i {folder}.',
	},
	'add.skipped.one': {
		en: '{name} was left out: it is of a kind that cannot be opened here.',
		sv: '{name} togs inte med: filen är av en sort som inte kan öppnas här.',
	},
	'add.skipped.many': {
		en: '{n} files were left out, {name} among them: they are of a kind that cannot be opened here.',
		sv: '{n} filer togs inte med, bland dem {name}: de är av en sort som inte kan öppnas här.',
	},
	'add.links.one': {
		en: '{name} was left out: it is a link to a file or folder elsewhere. Open the one that it leads to.',
		sv: '{name} togs inte med: det är en länk till en fil eller mapp på annan plats. Öppna den som länken leder till.',
	},
	'add.links.many': {
		en: '{n} links to files or folders elsewhere were left out, {name} among them. Open what they lead to.',
		sv: '{n} länkar till filer eller mappar på annan plats togs inte med, bland dem {name}. Öppna det som de leder till.',
	},
	'add.ownText': {
		en: 'The PDF’s own text is on {pages}',
		sv: 'PDF-filens egen text står på {pages}',
	},
	'list.taken': { en: 'Described in {names}: {pages}', sv: 'Beskrivna i {names}: {pages}' },
	'list.alone': {
		en: '{name} holds no pages. If it says what some pictures are, open it together with them, or while you look at their volume.',
		sv: '{name} innehåller inga sidor. Om den säger vad några bilder är, öppna den tillsammans med dem, eller medan du tittar på deras volym.',
	},
	'list.left.one': {
		en: '{name} was left out: it is no list of these pictures, with a column for the file and one for the title, date or reference code.',
		sv: '{name} togs inte med: den är ingen lista över de här bilderna, med en kolumn för filen och en för titel, datum eller referenskod.',
	},
	'list.left.many': {
		en: '{n} files were left out, {name} among them: they are no lists of these pictures, with a column for the file and one for the title, date or reference code.',
		sv: '{n} filer togs inte med, bland dem {name}: de är inga listor över de här bilderna, med en kolumn för filen och en för titel, datum eller referenskod.',
	},
	'add.other': {
		en: '{name} is not a volume that was saved in ra-atr, or it is damaged.',
		sv: '{name} är ingen volym som sparats i ra-atr, eller så är filen skadad.',
	},
	'add.newer': {
		en: '{name} was saved in a newer version of ra-atr than this one. Reload the page, or update the desktop app, and open it again.',
		sv: '{name} sparades i en nyare version av ra-atr än den här. Ladda om sidan, eller uppdatera skrivbordsappen, och öppna den igen.',
	},
	'saved.notWhole': { en: 'The file is not whole', sv: 'Filen är inte hel' },
	'saved.without.texts.one': {
		en: 'The text of page {pages} cannot be read any more.',
		sv: 'Texten på sidan {pages} går inte längre att läsa.',
	},
	'saved.without.texts.many': {
		en: 'The texts of {n} pages cannot be read any more: {pages}.',
		sv: 'Texterna på {n} sidor går inte längre att läsa: {pages}.',
	},
	'saved.without.versions.one': {
		en: 'Another text of page {pages} is missing.',
		sv: 'En annan text på sidan {pages} saknas.',
	},
	'saved.without.versions.many': {
		en: 'Other texts of {n} pages are missing: {pages}.',
		sv: 'Andra texter på {n} sidor saknas: {pages}.',
	},
	'saved.without.pictures.one': {
		en: 'The picture of page {pages} is missing.',
		sv: 'Bilden av sidan {pages} saknas.',
	},
	'saved.without.pictures.many': {
		en: 'The pictures of {n} pages are missing: {pages}.',
		sv: 'Bilderna av {n} sidor saknas: {pages}.',
	},

	// Transcriptions
	'import.page': { en: 'Import a transcription', sv: 'Importera en transkription' },
	'import.volume': { en: 'Import transcriptions', sv: 'Importera transkriptioner' },
	'import.volume.how': {
		en: 'A page that has a text already keeps it. The imported one is put beside it, to compare or to use.',
		sv: 'En sida som redan har en text behåller den. Den importerade läggs bredvid, att jämföra med eller använda.',
	},
	'import.drop': {
		en: 'Drop the files or their folder here',
		sv: 'Släpp filerna eller deras mapp här',
	},
	'import.dropping': { en: 'Let go to import them', sv: 'Släpp för att importera dem' },
	'import.kinds': {
		en: 'PAGE XML, ALTO or plain text, also in a ZIP file. A file goes to the page whose picture has its name: 0012.xml to 0012.jpg.',
		sv: 'PAGE XML, ALTO eller ren text, även i en ZIP-fil. En fil hamnar på sidan vars bild har samma namn: 0012.xml på 0012.jpg.',
	},
	'import.filter': { en: 'Transcriptions', sv: 'Transkriptioner' },
	'import.refused': {
		en: '{name} is of a kind that cannot be imported. Take PAGE XML, ALTO or plain text.',
		sv: '{name} är av en sort som inte går att importera. Ta PAGE XML, ALTO eller ren text.',
	},
	'import.empty': {
		en: 'There are no transcriptions in {folder}.',
		sv: 'Det finns inga transkriptioner i {folder}.',
	},
	'import.others.one': {
		en: '{names} fits no page. A file goes to the page whose picture has its name: 0012.xml to 0012.jpg.',
		sv: '{names} hör inte till någon sida. En fil hamnar på sidan vars bild har samma namn: 0012.xml på 0012.jpg.',
	},
	'import.others.many': {
		en: '{n} files fit no page: {names}. A file goes to the page whose picture has its name: 0012.xml to 0012.jpg.',
		sv: '{n} filer hör inte till någon sida: {names}. En fil hamnar på sidan vars bild har samma namn: 0012.xml på 0012.jpg.',
	},
	'import.damaged.one': {
		en: '{names} could not be read: the file is damaged.',
		sv: '{names} gick inte att läsa: filen är skadad.',
	},
	'import.damaged.many': {
		en: '{n} files could not be read, as they are damaged: {names}.',
		sv: '{n} filer gick inte att läsa eftersom de är skadade: {names}.',
	},
	'import.left.others.one': {
		en: '{names} fits no page.',
		sv: '{names} hör inte till någon sida.',
	},
	'import.left.others.many': {
		en: '{n} files fit no page: {names}.',
		sv: '{n} filer hör inte till någon sida: {names}.',
	},
	'import.left.damaged.one': { en: '{names} is damaged.', sv: '{names} är skadad.' },
	'import.left.damaged.many': {
		en: '{n} files are damaged: {names}.',
		sv: '{n} filer är skadade: {names}.',
	},
	'import.blank.one': {
		en: 'There is no text of a page in {name}.',
		sv: 'Det finns ingen text från en sida i {name}.',
	},
	'import.blank.many': {
		en: 'There is no text of a page in these {n} files.',
		sv: 'Det finns ingen text från en sida i de här {n} filerna.',
	},
	'imported.text': {
		en: 'The text from {file} is on the page',
		sv: 'Texten från {file} står på sidan',
	},
	'imported.version': {
		en: '{file} is imported, beside the text on the page',
		sv: '{file} är importerad, bredvid texten på sidan',
	},
	'imported.page': { en: 'Text imported for page {n}', sv: 'Text importerad till sida {n}' },
	'imported.pages': { en: 'Text imported for {pages}', sv: 'Text importerad till {pages}' },
	'imported.beside.it': {
		en: 'The page had a text already. The imported one is beside it, to compare or to use.',
		sv: 'Sidan hade redan en text. Den importerade finns bredvid, att jämföra med eller använda.',
	},
	'imported.beside.one': {
		en: '{n} page had a text already. The imported one is beside it, to compare or to use.',
		sv: '{n} sida hade redan en text. Den importerade finns bredvid, att jämföra med eller använda.',
	},
	'imported.beside.many': {
		en: '{n} pages had a text already. The imported one is beside it, to compare or to use.',
		sv: '{n} sidor hade redan en text. Den importerade finns bredvid, att jämföra med eller använda.',
	},
	'imported.also.one': {
		en: '{n} other page has the text of its file already.',
		sv: '{n} annan sida har redan texten i sin fil.',
	},
	'imported.also.many': {
		en: '{n} other pages have the texts of their files already.',
		sv: '{n} andra sidor har redan texterna i sina filer.',
	},
	'imported.same.one': {
		en: 'Page {page} has this text already',
		sv: 'Sidan {page} har redan den här texten',
	},
	'imported.same.many': {
		en: 'The {n} pages have these texts already',
		sv: 'De {n} sidorna har redan de här texterna',
	},
	'archive.title': { en: 'From an archive or library', sv: 'Från arkiv eller bibliotek' },
	'archive.how': {
		en: 'Riksarkivet: a reference code, an image ID, or the address of a page in its image viewer. Another library: the address of the volume’s IIIF manifest.',
		sv: 'Riksarkivet: referenskod, bild-ID eller adressen till en sida i bildvisaren. Ett annat bibliotek: adressen till volymens IIIF-manifest.',
	},
	'archive.such': { en: 'Such as R0001203', sv: 'Till exempel R0001203' },
	'archive.open': { en: 'Open', sv: 'Öppna' },
	'holdings.open': { en: 'Look through Riksarkivet', sv: 'Bläddra i Riksarkivet' },
	'holdings.about': {
		en: 'Find a volume by its subject or its time, without knowing its reference code. Most names in it are in Swedish.',
		sv: 'Hitta en volym efter ämne eller tid, utan att kunna referenskoden.',
	},
	'holdings.close': { en: 'Close the list', sv: 'Stäng listan' },
	'holdings.here': { en: 'Open already', sv: 'Redan öppen' },
	'holdings.path': { en: 'Where in the archive', sv: 'Var i arkivet' },
	'holdings.narrow': { en: 'Search in this list', sv: 'Sök i den här listan' },
	'holdings.nothing': {
		en: 'Riksarkivet has no pictures here.',
		sv: 'Riksarkivet har inga bilder här.',
	},
	'holdings.none': { en: 'Nothing in this list has “{what}”', sv: 'Inget i listan har ”{what}”' },
	'holdings.more': {
		en: 'The first {n} of {total}. Search in the list to see others.',
		sv: 'De första {n} av {total}. Sök i listan för att se andra.',
	},
	'holdings.away': {
		en: 'Riksarkivet’s picture server does not answer just now.',
		sv: 'Riksarkivets bildserver svarar inte just nu.',
	},
	'choose.all': { en: 'Open all {n} pages', sv: 'Öppna alla {n} sidor' },
	'choose.some': { en: 'Choose pages', sv: 'Välj sidor' },
	'choose.field': { en: 'Pages', sv: 'Sidor' },
	'choose.such': { en: 'Such as 12–40, 55', sv: 'Till exempel 12–40, 55' },
	'choose.how': {
		en: 'Write their numbers or press their pictures.',
		sv: 'Skriv deras nummer eller tryck på bilderna.',
	},
	'choose.later': {
		en: 'More pages can be added later, in the menu beside the volume’s name.',
		sv: 'Fler sidor går att lägga till senare, i menyn bredvid volymens namn.',
	},
	'choose.cut': {
		en: 'A scan that shows two pages is cut in two, such as 12 left and 12 right. The volume can then have more pages than it says here.',
		sv: 'En bild som visar två sidor delas i två, till exempel 12 vänster och 12 höger. Volymen kan då få fler sidor än det står här.',
	},
	'choose.add.one': { en: 'Add {n} page', sv: 'Lägg till {n} sida' },
	'choose.add.many': { en: 'Add {n} pages', sv: 'Lägg till {n} sidor' },
	'choose.add.all': { en: 'Add all {n} that are left', sv: 'Lägg till alla {n} som är kvar' },
	'choose.added.one': { en: '{n} page is added to {name}', sv: '{n} sida är tillagd i {name}' },
	'choose.added.many': {
		en: '{n} pages are added to {name}',
		sv: '{n} sidor är tillagda i {name}',
	},
	'choose.looking': { en: 'Looking for its pages', sv: 'Letar efter sidorna' },
	'choose.whole': {
		en: 'All pages of the volume are open already.',
		sv: 'Alla sidor i volymen är redan öppna.',
	},
	'choose.page': { en: 'Page {n}', sv: 'Sida {n}' },
	'choose.none': { en: 'No page chosen', sv: 'Ingen sida vald' },
	'choose.open.one': { en: 'Open {n} page', sv: 'Öppna {n} sida' },
	'choose.open.many': { en: 'Open {n} pages', sv: 'Öppna {n} sidor' },
	'choose.open.already': { en: '{n}, open', sv: '{n}, öppen' },
	'choose.here.one': { en: '{n} of them is open already', sv: '{n} av dem är redan öppen' },
	'choose.here.many': { en: '{n} of them are open already', sv: '{n} av dem är redan öppna' },
	'choose.already.one': { en: 'Page {pages} is open already', sv: 'Sida {pages} är redan öppen' },
	'choose.already.many': {
		en: 'Pages {pages} are open already',
		sv: 'Sidorna {pages} är redan öppna',
	},
	'choose.past': {
		en: 'The volume ends with page {n}',
		sv: 'Volymen slutar med sida {n}',
	},
	'choose.unknown': {
		en: 'The volume has no page “{what}”',
		sv: 'Volymen har ingen sida ”{what}”',
	},
	'library.not.away': {
		en: '{host} does not answer, or does not let other web pages fetch from it. Save the pictures from its own page and open the files here instead.',
		sv: '{host} svarar inte, eller låter inte andra webbsidor hämta därifrån. Spara bilderna från dess egen sida och öppna filerna här i stället.',
	},
	'library.not.notManifest': {
		en: 'There is no IIIF manifest at that address. Libraries often show it as a link called “IIIF” or “Manifest” beside the volume.',
		sv: 'Det finns inget IIIF-manifest på den adressen. Biblioteken visar det ofta som en länk som heter ”IIIF” eller ”Manifest” vid volymen.',
	},
	'library.not.none': {
		en: 'The manifest from {host} has no pictures in it.',
		sv: 'Manifestet från {host} innehåller inga bilder.',
	},
	'archive.not.catalogue': {
		en: 'Riksarkivet’s catalogue, which knows the reference codes, does not answer. The image ID (such as R0001203) or the address of a page in the image viewer opens the volume without it.',
		sv: 'Riksarkivets katalog, som känner till referenskoderna, svarar inte. Bild-ID (till exempel R0001203) eller adressen till en sida i bildvisaren öppnar volymen utan den.',
	},
	'archive.not.pictures': {
		en: 'Riksarkivet’s picture server does not answer just now. Try again in a while, or check the network if nothing else loads either.',
		sv: 'Riksarkivets bildserver svarar inte just nu. Försök igen om en stund, eller kontrollera nätverket om inget annat heller går att hämta.',
	},
	'archive.not.texts': {
		en: 'Riksarkivet’s server with the texts does not answer just now',
		sv: 'Riksarkivets server med texterna svarar inte just nu',
	},
	'archive.text.fetch': { en: 'Fetch Riksarkivet’s text', sv: 'Hämta Riksarkivets text' },
	'archive.text.about': {
		en: 'Riksarkivet has had a program read these pages. Opening a page fetches its text by itself. Fetch all of them to search the whole volume.',
		sv: 'Riksarkivet har låtit ett program läsa de här sidorna. När en sida öppnas hämtas dess text av sig själv. Hämta alla för att söka i hela volymen.',
	},
	'archive.text.coming': { en: 'Fetching Riksarkivet’s text', sv: 'Hämtar Riksarkivets text' },
	'archive.text.here': { en: 'Riksarkivet’s text is here', sv: 'Riksarkivets text är hämtad' },
	'archive.text.stopped': {
		en: 'Stopped. The rest can be fetched later',
		sv: 'Stoppat. Resten kan hämtas senare',
	},
	'archive.not.unknown': {
		en: 'Riksarkivet’s catalogue has nothing called {name}.',
		sv: 'Riksarkivets katalog har inget som heter {name}.',
	},
	'archive.not.unclear': {
		en: '“{name}” is no reference code (they begin with SE/), image ID or address. To find a volume without one, press “Look through Riksarkivet”.',
		sv: '”{name}” är ingen referenskod (de börjar med SE/), inget bild-ID och ingen adress. Tryck på ”Bläddra i Riksarkivet” för att hitta en volym utan den.',
	},
	'archive.not.none': {
		en: 'Riksarkivet has no pictures of {name}.',
		sv: 'Riksarkivet har inga bilder av {name}.',
	},
	'examples.title': { en: 'Examples', sv: 'Exempel' },
	'examples.try': { en: 'Try one of these', sv: 'Prova en av de här' },
	'examples.try.about': {
		en: 'They come with the app and have been read already.',
		sv: 'De följer med appen och är redan lästa.',
	},
	'examples.back': { en: 'Bring back the examples', sv: 'Hämta tillbaka exemplen' },
	'reads.with': { en: 'Read with:', sv: 'Läses med:' },
	'reads.change': { en: 'Change', sv: 'Byt' },
	'volumes.title': { en: 'Volumes', sv: 'Volymer' },
	'volumes.one': { en: '{n} volume', sv: '{n} volym' },
	'volumes.many': { en: '{n} volumes', sv: '{n} volymer' },
	'volumes.read.one': { en: '{n} read', sv: '{n} läst' },
	'volumes.read.many': { en: '{n} read', sv: '{n} lästa' },
	'volumes.partly.one': { en: '{n} in part', sv: '{n} delvis' },
	'volumes.partly.many': { en: '{n} in part', sv: '{n} delvis' },
	'volumes.all': { en: 'All {n} volumes', sv: 'Alla {n} volymer' },
	'volumes.latest': { en: 'Latest volumes', sv: 'Senaste volymerna' },
	'volumes.more': { en: 'Open more', sv: 'Öppna fler' },
	'start.go': { en: 'Open something', sv: 'Öppna något' },
	'volumes.none': { en: 'No volumes yet', sv: 'Inga volymer än' },
	'volumes.none.why': {
		en: 'What you open is kept here: a picture, a PDF, a folder, or a volume of an archive’s.',
		sv: 'Det du öppnar finns kvar här: en bild, en PDF, en mapp eller en volym från ett arkiv.',
	},
	'volumes.none.read.one': { en: 'not read', sv: 'inte läst' },
	'volumes.none.read.many': { en: 'not read', sv: 'inte lästa' },
	'volumes.all.read.one': { en: 'read', sv: 'läst' },
	'volumes.all.read.many': { en: 'all read', sv: 'alla lästa' },
	'volumes.yours': { en: 'Your volumes', sv: 'Dina volymer' },
	'volumes.goOn': { en: 'Go on where you were', sv: 'Fortsätt där du var' },
	'volumes.at': { en: 'Page {n} of {total}', sv: 'Sida {n} av {total}' },
	'volumes.unsure.one': { en: '{n} unsure line', sv: '{n} osäker rad' },
	'volumes.unsure.many': { en: '{n} unsure lines', sv: '{n} osäkra rader' },
	/** So many of all there are, of what is named beside it. */
	'n.of': { en: '{n} of {total}', sv: '{n} av {total}' },
	'volumes.count.one': { en: '{n} volume', sv: '{n} volym' },
	'volumes.count.many': { en: '{n} volumes', sv: '{n} volymer' },
	'pages.one': { en: '{n} page', sv: '{n} sida' },
	'pages.many': { en: '{n} pages', sv: '{n} sidor' },
	'pages.some': { en: '{n} of {total} pages', sv: '{n} av {total} sidor' },
	'pages.read.one': { en: '{n} read page', sv: '{n} läst sida' },
	'pages.read.many': { en: '{n} read pages', sv: '{n} lästa sidor' },
	'named.more': { en: '{n} more', sv: '{n} till' },

	// The archive's catalogue
	'catalogue.search': { en: 'Search the catalogue', sv: 'Sök i katalogen' },
	'catalogue.searching': { en: 'Searching', sv: 'Söker' },
	'catalogue.random': { en: 'A volume at random', sv: 'En slumpad volym' },
	'catalogue.none': { en: 'Nothing found', sv: 'Inget hittades' },
	'catalogue.failed': { en: 'The catalogue did not answer.', sv: 'Katalogen svarade inte.' },
	'catalogue.more': { en: 'Show more ({n} left)', sv: 'Visa fler ({n} kvar)' },

	// Volumes and pages
	'volume.opening.short': { en: 'Opening', sv: 'Öppnar' },
	'volume.opening': { en: 'Opening the volume', sv: 'Öppnar volymen' },
	'volume.menu': { en: 'More for {name}', sv: 'Mer för {name}' },
	'volume.rename': { en: 'Rename', sv: 'Byt namn' },
	'volume.addPages': { en: 'Add pages', sv: 'Lägg till sidor' },
	newScans: {
		en: 'New scans',
		sv: 'Nya bilder',
	},
	'newScans.none': {
		en: 'There are no scans in this folder yet',
		sv: 'Det finns inga bilder i mappen än',
	},
	'newScans.none.how': {
		en: 'Press New scans above to have each one read as it comes.',
		sv: 'Tryck på Nya bilder ovanför, så läses varje bild när den kommer.',
	},
	'newScans.none.on': {
		en: 'Each one is shown here and read as it comes.',
		sv: 'Varje bild visas här och läses när den kommer.',
	},
	'newScans.about': {
		en: 'Read scans as they come into the folder',
		sv: 'Läs bilder när de kommer in i mappen',
	},
	'newScans.title': {
		en: 'Read new scans in the folder',
		sv: 'Läs nya bilder i mappen',
	},
	'newScans.how': {
		en: 'What is unread here is read now, and every picture or PDF that is put into the folder later is added and read. This goes on until you stop it or close the app.',
		sv: 'Det som är oläst här läses nu, och varje bild eller PDF som läggs i mappen senare läggs till och läses. Det pågår tills du stoppar det eller stänger appen.',
	},
	'newScans.beside': {
		en: 'Put the text beside each scan, in the same folder',
		sv: 'Lägg texten bredvid varje bild, i samma mapp',
	},
	'newScans.beside.txt': {
		en: 'As plain text',
		sv: 'Som ren text',
	},
	'newScans.beside.page': {
		en: 'As PAGE XML',
		sv: 'Som PAGE XML',
	},
	'newScans.beside.alto': {
		en: 'As ALTO XML',
		sv: 'Som ALTO XML',
	},
	'newScans.beside.none': {
		en: 'No, only in the app',
		sv: 'Nej, bara i appen',
	},
	'newScans.start': {
		en: 'Start',
		sv: 'Börja',
	},
	'newScans.stop': {
		en: 'Stop reading new scans',
		sv: 'Sluta läsa nya bilder',
	},
	'newScans.waits': {
		en: 'Waiting for new scans',
		sv: 'Väntar på nya bilder',
	},
	'newScans.came.one': {
		en: '{n} new page',
		sv: '{n} ny sida',
	},
	'newScans.came.many': {
		en: '{n} new pages',
		sv: '{n} nya sidor',
	},
	'newScans.on.txt': {
		en: 'What comes into the folder is read, and its text is put beside it as plain text. No file that is there is changed.',
		sv: 'Det som kommer in i mappen läses, och texten läggs bredvid som ren text. Ingen fil som redan finns ändras.',
	},
	'newScans.on.page': {
		en: 'What comes into the folder is read, and its text is put beside it as PAGE XML. No file that is there is changed.',
		sv: 'Det som kommer in i mappen läses, och texten läggs bredvid som PAGE XML. Ingen fil som redan finns ändras.',
	},
	'newScans.on.alto': {
		en: 'What comes into the folder is read, and its text is put beside it as ALTO XML. No file that is there is changed.',
		sv: 'Det som kommer in i mappen läses, och texten läggs bredvid som ALTO XML. Ingen fil som redan finns ändras.',
	},
	'newScans.on.none': {
		en: 'What comes into the folder is added here and read.',
		sv: 'Det som kommer in i mappen läggs till här och läses.',
	},
	'newScans.away.short': {
		en: 'The folder cannot be reached',
		sv: 'Mappen går inte att nå',
	},
	'newScans.away': {
		en: 'The folder cannot be reached, perhaps because the drive is not connected. The app goes on trying.',
		sv: 'Mappen går inte att nå, kanske för att disken inte är ansluten. Appen fortsätter att försöka.',
	},
	'newScans.broken': {
		en: '{name} has come into the folder and cannot be opened',
		sv: '{name} har kommit in i mappen och går inte att öppna',
	},
	'newScans.isThere': {
		en: 'There is a {name} in the folder already. It was left as it is.',
		sv: 'Det finns redan en {name} i mappen. Den lämnades som den är.',
	},
	'newScans.notPut': {
		en: 'The text of {name} could not be put into the folder',
		sv: 'Texten till {name} kunde inte läggas i mappen',
	},
	'volume.name': { en: 'Name', sv: 'Namn' },
	'volume.save': { en: 'Save the whole volume', sv: 'Spara hela volymen' },
	'volume.saving': { en: 'Saving {name}', sv: 'Sparar {name}' },
	'volume.saved': { en: 'The whole volume is saved', sv: 'Hela volymen är sparad' },
	'volume.saved.files': {
		en: 'The file holds the pictures, the text and your corrections. Open it in ra-atr on any computer to go on there.',
		sv: 'Filen innehåller bilderna, texten och dina rättelser. Öppna den i ra-atr på vilken dator som helst och fortsätt där.',
	},
	'volume.saved.archive': {
		en: 'The file holds the text and your corrections; the pictures are at Riksarkivet. Open it in ra-atr on any computer to go on there.',
		sv: 'Filen innehåller texten och dina rättelser; bilderna finns hos Riksarkivet. Öppna den i ra-atr på vilken dator som helst och fortsätt där.',
	},
	'volume.saved.library': {
		en: 'The file holds the text and your corrections; the pictures are at {host}. Open it in ra-atr on any computer to go on there.',
		sv: 'Filen innehåller texten och dina rättelser; bilderna finns hos {host}. Öppna den i ra-atr på vilken dator som helst och fortsätt där.',
	},
	'volume.saved.examples': {
		en: 'The file holds the text and your corrections. Open it in ra-atr on any computer to go on there.',
		sv: 'Filen innehåller texten och dina rättelser. Öppna den i ra-atr på vilken dator som helst och fortsätt där.',
	},
	'volume.saved.without.one': {
		en: 'The volume is saved, but the picture of page {pages} is not in the file: it could not be found.',
		sv: 'Volymen är sparad, men bilden av sidan {pages} finns inte i filen: den gick inte att hitta.',
	},
	'volume.saved.without.many': {
		en: 'The volume is saved, but the pictures of {n} pages are not in the file: {pages}. They could not be found.',
		sv: 'Volymen är sparad, men bilderna av {n} sidor finns inte i filen: {pages}. De gick inte att hitta.',
	},
	'volume.notSaved': { en: 'The volume could not be saved', sv: 'Volymen gick inte att spara' },
	'volume.replace.title': { en: 'Replace {name}?', sv: 'Ersätt {name}?' },
	'volume.replace.body': {
		en: 'This volume is open here already. The one in the file takes its place, and what is here is removed.\n\nHere: {here}.\nIn the file, saved {at}: {there}.',
		sv: 'Volymen är redan öppen här. Den i filen tar dess plats, och det som finns här tas bort.\n\nHär: {here}.\nI filen, sparad {at}: {there}.',
	},
	'volume.replace': { en: 'Replace', sv: 'Ersätt' },
	'volume.close': { en: 'Remove from this computer', sv: 'Ta bort från den här datorn' },
	'volume.close.title': { en: 'Remove {name}?', sv: 'Ta bort {name}?' },
	'volume.close.read.one': {
		en: 'The text of the page that was read is removed. Save the volume as a file first if you want to go on with it later.',
		sv: 'Texten på den lästa sidan tas bort. Spara volymen som en fil först om du vill fortsätta med den senare.',
	},
	'volume.close.read.many': {
		en: 'The text of {n} read pages is removed. Save the volume as a file first if you want to go on with it later.',
		sv: 'Texten på {n} lästa sidor tas bort. Spara volymen som en fil först om du vill fortsätta med den senare.',
	},
	'volume.close.unread': {
		en: 'Nothing on it has been read. It can be opened again.',
		sv: 'Inget i den är läst. Den går att öppna igen.',
	},
	'volume.notHere': { en: 'This volume is not open', sv: 'Volymen är inte öppen' },
	'volume.notHere.why': {
		en: 'It was removed, or it was opened in another browser.',
		sv: 'Den har tagits bort, eller öppnats i en annan webbläsare.',
	},
	'volume.linked': { en: 'Open a volume from {host}?', sv: 'Öppna en volym från {host}?' },
	'volume.linked.why': {
		en: 'The link leads to a volume on that site, and nothing has been fetched from there yet. Open it if you know the site, or whoever sent you the link.',
		sv: 'Länken leder till en volym på den webbplatsen, och inget har hämtats därifrån än. Öppna den om du känner till webbplatsen, eller den som skickade länken.',
	},
	'volume.linked.open': { en: 'Open the volume', sv: 'Öppna volymen' },
	'volume.notHere.go': { en: 'To the volumes', sv: 'Till volymerna' },
	'page.number': { en: 'Page {n}', sv: 'Sida {n}' },
	'page.notHere': { en: 'There is no page {n}', sv: 'Det finns ingen sida {n}' },
	'page.notHere.why': { en: 'The volume has {pages}.', sv: 'Volymen har {pages}.' },
	'page.notHere.go': { en: 'Show the pages', sv: 'Visa sidorna' },
	'page.left': { en: '{n} left', sv: '{n} vänster' },
	'page.right': { en: '{n} right', sv: '{n} höger' },
	'page.missing': {
		en: 'There is no picture of this page.',
		sv: 'Det finns ingen bild av den här sidan.',
	},
	'page.unreadable': {
		en: 'It is not a picture that can be shown here. Save it as JPEG or PNG and open it again.',
		sv: 'Det är ingen bild som kan visas här. Spara den som JPEG eller PNG och öppna den igen.',
	},
	'page.noFile': { en: 'Its file is missing.', sv: 'Bildens fil saknas.' },
	'page.gone': {
		en: 'The file of the picture can no longer be read. Connect its disk and try again.',
		sv: 'Bildens fil går inte längre att läsa. Anslut dess disk och försök igen.',
	},
	'page.unreachable': {
		en: 'The picture could not be fetched. Check the network and try again.',
		sv: 'Bilden kunde inte hämtas. Kontrollera nätverket och försök igen.',
	},
	'page.unsent': {
		en: 'Riksarkivet did not send the picture. Try again in a while.',
		sv: 'Riksarkivet skickade inte bilden. Försök igen om en stund.',
	},
	'page.library.unsent': {
		en: '{host} did not send the picture. Try again in a while.',
		sv: '{host} skickade inte bilden. Försök igen om en stund.',
	},
	'page.status.unread': { en: 'Not read', sv: 'Inte läst' },
	'page.status.cover': { en: 'Cover or card', sv: 'Omslag eller kort' },
	'page.status.empty': { en: 'Empty', sv: 'Tom' },
	'page.status.waiting': { en: 'Waiting', sv: 'Väntar' },
	'page.status.reading': { en: 'Reading', sv: 'Läser' },
	'page.status.read': { en: 'Read', sv: 'Läst' },
	'page.status.checked': { en: 'Checked', sv: 'Granskad' },
	'page.status.partly': { en: 'Read in part', sv: 'Delvis läst' },
	'page.status.failed': { en: 'Failed', sv: 'Misslyckades' },
	'page.status.noPicture': { en: 'Cannot be shown', sv: 'Kan inte visas' },
	'details.title': { en: 'About the volume', sv: 'Om volymen' },
	'details.page': { en: 'About this page', sv: 'Om sidan' },
	'details.try': { en: 'Try this:', sv: 'Prova:' },
	'details.licence': { en: 'Licence:', sv: 'Licens:' },
	'details.licence.of': { en: 'Licence', sv: 'Licens' },
	'details.licence.unsaid': {
		en: 'The library does not say. Ask it before you publish the pictures.',
		sv: 'Biblioteket säger inget. Fråga det innan du publicerar bilderna.',
	},
	'details.credit': { en: 'The library says', sv: 'Biblioteket säger' },
	'details.manifest': { en: 'Manifest', sv: 'Manifest' },
	'details.pageName': { en: 'Page', sv: 'Sida' },
	'details.called': { en: 'Title', sv: 'Titel' },
	'details.reference': { en: 'Reference code', sv: 'Referenskod' },
	'details.date': { en: 'Date', sv: 'Tid' },
	'details.creator': { en: 'Creator', sv: 'Arkivbildare' },
	'details.fonds': { en: 'Archive', sv: 'Arkiv' },
	'details.series': { en: 'Series', sv: 'Serie' },
	'details.description': { en: 'Description', sv: 'Beskrivning' },
	'details.source': { en: 'At Riksarkivet', sv: 'Hos Riksarkivet' },
	'details.file': { en: 'File', sv: 'Fil' },
	'details.size': { en: 'Size', sv: 'Storlek' },
	'details.pixels': { en: '{width} × {height} pixels', sv: '{width} × {height} pixlar' },

	// Where the text is kept
	'kept.here': { en: 'Kept on this computer', sv: 'Sparas på den här datorn' },
	'kept.here.why': {
		en: 'The browser can clear it by itself: when the disk is full, and Safari after a week without a visit. Save the whole volume to have it elsewhere too.',
		sv: 'Webbläsaren kan rensa det på egen hand: när disken är full, och Safari efter en vecka utan besök. Spara hela volymen för att ha den på fler ställen.',
	},
	// All that is kept, in the settings
	'here.open': { en: 'Kept on this computer…', sv: 'Sparat på den här datorn…' },
	here: { en: 'Kept on this computer', sv: 'Sparat på den här datorn' },
	'here.about': {
		en: 'Your volumes with their pictures and texts, and the models that you have downloaded. Your settings, your keys and the log take next to nothing.',
		sv: 'Dina volymer med bilder och texter, och modellerna som du har laddat ner. Dina inställningar, dina nycklar och loggen tar nästan ingen plats.',
	},
	'here.measuring': { en: 'Adding up the sizes', sv: 'Räknar ihop storlekarna' },
	'here.models': { en: 'Models', sv: 'Modeller' },
	'here.finders': {
		en: 'Find pages, regions and lines',
		sv: 'Hitta sidor, regioner och rader',
	},
	'here.inAll': { en: 'In all, about', sv: 'Totalt ungefär' },
	'here.remove': { en: 'Remove everything', sv: 'Ta bort allt' },
	'here.remove.title': {
		en: 'Remove everything from this computer?',
		sv: 'Ta bort allt från den här datorn?',
	},
	'here.remove.body': {
		en: 'Every volume goes, with its pictures, its text and your corrections. So do the models, your settings, your keys and the log. Other windows of the app stop what they are doing.',
		sv: 'Alla volymer tas bort, med bilder, text och dina rättelser. Det gör också modellerna, dina inställningar, dina nycklar och loggen. Andra fönster med appen avbryter det de håller på med.',
	},
	'here.remove.server': {
		en: 'What is on the server stays there.',
		sv: 'Det som finns på servern är kvar där.',
	},
	'here.remove.warning': {
		en: 'A text that you have not exported, and a volume that you have not saved as a file, cannot be brought back.',
		sv: 'En text som du inte har exporterat och en volym som du inte har sparat som en fil går inte att få tillbaka.',
	},
	'cleared.removing': { en: 'Removing everything', sv: 'Tar bort allt' },
	'cleared.waits': { en: 'Close the other windows', sv: 'Stäng de andra fönstren' },
	'cleared.waits.about': {
		en: 'The app is open in another window or tab. The rest is removed as soon as that is closed.',
		sv: 'Appen är öppen i ett annat fönster eller en annan flik. Resten tas bort så fort det är stängt.',
	},
	'cleared.done': { en: 'Everything is removed', sv: 'Allt är borttaget' },
	'cleared.done.about': {
		en: 'The app keeps nothing on this computer any more, and you can close the window. If you open the app again, it begins as the first time, with the examples.',
		sv: 'Appen har inget kvar på den här datorn, och du kan stänga fönstret. Om du öppnar appen igen börjar den som första gången, med exemplen.',
	},
	'cleared.failed': { en: 'Not everything could be removed', sv: 'Allt gick inte att ta bort' },
	'cleared.failed.about': {
		en: 'Close other windows of the app, and try again.',
		sv: 'Stäng andra fönster med appen och försök igen.',
	},
	'cleared.again': { en: 'Open the app again', sv: 'Öppna appen igen' },
	'kept.hereOnly': { en: 'Kept on this computer only', sv: 'Sparas bara på den här datorn' },
	'kept.hereOnly.why': {
		en: 'The server keeps lines, and has no place for regions with their kinds. Save the whole volume to have it elsewhere too.',
		sv: 'Servern sparar rader, och har ingen plats för regioner med sina typer. Spara hela volymen för att ha den på fler ställen.',
	},
	'kept.there': { en: 'Kept on the server', sv: 'Sparas på servern' },
	'kept.saving': { en: 'Saving', sv: 'Sparar' },
	'kept.without.one': { en: '1 file missing', sv: '1 fil saknas' },
	'kept.without.many': { en: '{n} files missing', sv: '{n} filer saknas' },
	'kept.left.one': { en: '{name} is missing', sv: '{name} saknas' },
	'kept.left.many': { en: '{n} files are missing', sv: '{n} filer saknas' },
	'kept.left.why.one': {
		en: 'The app was closed before it was copied, or it was not in the file of the volume. Choose it once more, and it is back in its place.',
		sv: 'Appen stängdes innan den hade kopierats, eller så fanns den inte i volymens fil. Välj den en gång till, så är den tillbaka på sin plats.',
	},
	'kept.left.why.many': {
		en: 'The app was closed before they were copied, or they were not in the file of the volume. Choose them once more, and each is back in its place.',
		sv: 'Appen stängdes innan de hade kopierats, eller så fanns de inte i volymens fil. Välj dem en gång till, så är de tillbaka på sina platser.',
	},
	'kept.left.choose': { en: 'Choose files', sv: 'Välj filer' },
	'kept.left.none': {
		en: 'None of these files is missing here',
		sv: 'Ingen av de filerna saknas här',
	},
	'kept.lost.one': { en: '{name} could not be copied', sv: '{name} gick inte att kopiera' },
	'kept.lost.many': { en: '{n} files could not be copied', sv: '{n} filer gick inte att kopiera' },
	'kept.lost.why.one': {
		en: 'It can no longer be read. Connect its disk again, or open the file from where it is now.',
		sv: 'Filen går inte längre att läsa. Anslut dess disk igen, eller öppna filen där den ligger nu.',
	},
	'kept.lost.why.many': {
		en: 'They can no longer be read, {name} among them. Connect their disk again, or open them from where they are now.',
		sv: 'De går inte längre att läsa, bland dem {name}. Anslut disken igen, eller öppna dem där de ligger nu.',
	},
	'windows.waits': {
		en: 'ra-atr is open in another window or tab, in an older version. Close it there, and this one goes on.',
		sv: 'ra-atr är öppen i ett annat fönster eller en annan flik, i en äldre version. Stäng den där, så fortsätter den här.',
	},
	'windows.outdated': {
		en: 'A newer version of ra-atr is open in another window or tab. What you do in this one is not kept any more.',
		sv: 'En nyare version av ra-atr är öppen i ett annat fönster eller en annan flik. Det du gör i den här sparas inte längre.',
	},
	'windows.load': { en: 'Load the newer version', sv: 'Ladda den nyare versionen' },
	'kept.notThere': { en: 'Not saved on the server', sv: 'Inte sparat på servern' },
	'kept.nowhere': { en: 'Not kept', sv: 'Sparas inte' },
	'kept.nowhere.why': {
		en: 'This browser keeps nothing for the app, or its storage is full. What is read is gone when the tab is closed: save the whole volume before that, from its menu.',
		sv: 'Webbläsaren sparar inget åt appen, eller så är lagringen full. Det som läses försvinner när fliken stängs: spara hela volymen innan dess, från dess meny.',
	},

	// What reads
	'engine.title': { en: 'Read with', sv: 'Välj läsmodell' },
	'engine.button.here': { en: 'Reads on this computer with', sv: 'Läser på den här datorn med' },
	'engine.button.server': { en: 'Reads on a server with', sv: 'Läser på en server med' },
	'engine.about': {
		en: 'The model that turns the picture into text, and where it runs.',
		sv: 'Modellen som gör bilden till text, och var den körs.',
	},
	'engine.later': {
		en: 'Another model can be chosen when this reading is done.',
		sv: 'En annan modell kan väljas när läsningen är klar.',
	},
	'engine.page': { en: 'Read this page with', sv: 'Läs den här sidan med' },
	'engine.page.about': {
		en: 'The text that the page has now is kept, and you can compare the two.',
		sv: 'Texten som sidan har nu sparas, och du kan jämföra de två.',
	},
	'engine.page.repeat': {
		en: 'This model has read the page already. Choose another one.',
		sv: 'Den här modellen har redan läst sidan. Välj en annan.',
	},
	'engine.where': { en: 'Where pages are read', sv: 'Var sidorna läses' },
	awake: {
		en: 'Keep the computer awake while the app works',
		sv: 'Håll datorn vaken medan appen arbetar',
	},
	'awake.about': {
		en: 'For as long as this window can be seen. The screen stays on, and does not lock.',
		sv: 'Så länge det här fönstret syns. Skärmen är på och låses inte.',
	},
	'awake.now': {
		en: 'The computer is kept awake until this is done, as long as this window can be seen',
		sv: 'Datorn hålls vaken tills det här är klart, så länge fönstret syns',
	},
	rest: { en: 'Free the memory after reading', sv: 'Frigör minnet efter läsningen' },
	twice: {
		en: 'Read a page again if a part was passed over',
		sv: 'Läs en sida igen om något hoppades över',
	},
	'twice.about': {
		en: 'Now and then the model leaves out a part of a page. ra-atr sees it by the ink that has no text, and reads the page once more, or only that part. That happens on some pages in a hundred.',
		sv: 'Ibland utelämnar modellen en del av en sida. ra-atr ser det på bläcket som saknar text och läser sidan en gång till, eller bara den delen. Det händer på några sidor av hundra.',
	},
	'read.gained.one': {
		en: 'A part had been passed over. It was read after the rest, which gave 1 word more.',
		sv: 'En del hade hoppats över. Den lästes efter resten, vilket gav 1 ord till.',
	},
	'read.gained.many': {
		en: 'A part had been passed over. It was read after the rest, which gave {n} words more.',
		sv: 'En del hade hoppats över. Den lästes efter resten, vilket gav {n} ord till.',
	},
	'rest.about': {
		en: 'When nothing has been read for {n} minutes, the model leaves the memory, which other programs can then use. It starts again by itself when you read.',
		sv: 'När inget har lästs på {n} minuter lämnar modellen minnet, som andra program då kan använda. Den startar igen av sig själv när du läser.',
	},
	'rest.now': { en: 'Free the memory', sv: 'Frigör minnet' },
	'rest.now.about': {
		en: 'The model starts again when you read',
		sv: 'Modellen startar igen när du läser',
	},
	bell: { en: 'Tell me when the reading is done', sv: 'Säg till när läsningen är klar' },
	'bell.about': {
		en: 'With a notification from the computer, while you are in another window. You also hear of it when the reading has waited for five minutes, such as for a server that does not answer.',
		sv: 'Med en notis från datorn, medan du är i ett annat fönster. Du får också veta när läsningen har väntat i fem minuter, till exempel på en server som inte svarar.',
	},
	'bell.sample': {
		en: 'This is how you hear that the reading is done',
		sv: 'Så här får du veta att läsningen är klar',
	},
	'bell.denied': {
		en: 'The browser does not show this page’s notifications',
		sv: 'Webbläsaren visar inte sidans notiser',
	},
	'bell.denied.do': {
		en: 'You can allow them in its settings for this page.',
		sv: 'Du kan tillåta dem i dess inställningar för sidan.',
	},
	'meanwhile.framed': {
		en: 'The page that the app is shown in does not allow this. In its own window the app can do it. What is open here does not come along.',
		sv: 'Sidan som appen visas i tillåter inte det här. I ett eget fönster kan appen göra det. Det som är öppet här följer inte med.',
	},
	'meanwhile.barred': {
		en: 'This browser cannot do that.',
		sv: 'Den här webbläsaren kan inte det.',
	},
	leave: { en: 'Close anyway', sv: 'Stäng ändå' },
	'leave.reading': { en: 'Close before all is read?', sv: 'Stänga innan allt är läst?' },
	'leave.rest.one': {
		en: '{n} page is not read yet. What has been read is kept, and the rest can be read another time.',
		sv: '{n} sida är inte läst än. Det som är läst sparas, och resten kan läsas en annan gång.',
	},
	'leave.rest.many': {
		en: '{n} pages are not read yet. What has been read is kept, and the rest can be read another time.',
		sv: '{n} sidor är inte lästa än. Det som är läst sparas, och resten kan läsas en annan gång.',
	},
	'leave.saving': { en: 'Close before the file is saved?', sv: 'Stänga innan filen är sparad?' },
	'leave.saving.about': { en: 'It is not finished yet.', sv: 'Den är inte färdig än.' },
	'leave.copying': {
		en: 'Close before the pictures are copied?',
		sv: 'Stänga innan bilderna är kopierade?',
	},
	'leave.copying.about': {
		en: 'Pages whose picture is not copied yet would have none the next time.',
		sv: 'Sidor vars bild inte är kopierad än skulle sakna den nästa gång.',
	},
	'leave.unkept': { en: 'Close and lose the text?', sv: 'Stänga och förlora texten?' },
	'leave.unkept.about': {
		en: 'This computer does not keep what was read. Save the volume as a file or export its text first.',
		sv: 'Den här datorn sparar inte det som är läst. Spara volymen som en fil eller exportera texten först.',
	},
	'engine.where.here': { en: 'On this computer', sv: 'På den här datorn' },
	'engine.where.here.about': {
		en: 'The model is downloaded once and runs here. No page leaves the computer.',
		sv: 'Modellen laddas ner en gång och körs här. Ingen sida lämnar datorn.',
	},
	'engine.where.server': { en: 'On a server', sv: 'På en server' },
	'engine.where.server.about': {
		en: 'Pages are sent to a server with a graphics card that you name. Nothing is downloaded.',
		sv: 'Sidorna skickas till en server med grafikkort som du anger. Inget laddas ner.',
	},
	'engine.where.claude': { en: 'With Claude', sv: 'Med Claude' },
	'engine.where.claude.about': {
		en: 'Pages are sent to Anthropic, whose model Claude reads them. You need an API key there, and pay for each page.',
		sv: 'Sidorna skickas till Anthropic, vars modell Claude läser dem. Du behöver en API-nyckel där, och betalar för varje sida.',
	},
	'engine.takes.card': {
		en: 'While it reads, it takes {n} GB of the graphics card’s memory.',
		sv: 'Medan den läser tar den {n} GB av grafikkortets minne.',
	},
	'engine.takes.processor': {
		en: 'While it reads, it takes {n} GB of memory.',
		sv: 'Medan den läser tar den {n} GB minne.',
	},
	'fit.card': {
		en: 'Runs here, on the graphics card{maker}',
		sv: 'Går att köra här, på grafikkortet{maker}',
	},
	'fit.builtIn': {
		en: 'Runs slowly here, on the graphics built into the processor{maker}',
		sv: 'Går långsamt här, på grafiken som är inbyggd i processorn{maker}',
	},
	'fit.builtIn.windows': {
		en: 'If the computer has a graphics card of its own as well: set the browser to “High performance” in Windows, under Settings › System › Display › Graphics, and start it again.',
		sv: 'Om datorn också har ett eget grafikkort: ställ in webbläsaren på ”Höga prestanda” i Windows, under Inställningar › System › Bildskärm › Grafik, och starta om den.',
	},
	'fit.processor': {
		en: 'Runs slowly here, on the processor',
		sv: 'Går långsamt här, på processorn',
	},
	'fit.memory': {
		en: 'May not run here: the computer has little memory (about {n} GB)',
		sv: 'Går kanske inte att köra här: datorn har lite minne (cirka {n} GB)',
	},
	'fit.memory.do': {
		en: 'While it reads, a model takes 4 to 6 GB. Close other programs first, or read on a server.',
		sv: 'Medan den läser tar en modell 4 till 6 GB. Stäng andra program först, eller läs på en server.',
	},
	'fit.phone': {
		en: 'May not run here: a phone or tablet gives a page little memory',
		sv: 'Går kanske inte att köra här: en telefon eller surfplatta ger en sida lite minne',
	},
	'fit.phone.do': {
		en: 'Read on a server instead, or on a computer.',
		sv: 'Läs på en server i stället, eller på en dator.',
	},
	'fit.needsCard': { en: 'Needs a graphics card', sv: 'Behöver ett grafikkort' },
	'fit.insecure.do': {
		en: 'Browsers let a page use the graphics card only over https, or from the computer itself (localhost).',
		sv: 'Webbläsare låter en sida använda grafikkortet bara över https, eller från datorn själv (localhost).',
	},
	'fit.noWebGpu.do': {
		en: 'The newest Chrome, Edge, Firefox and Safari can, on most computers.',
		sv: 'Den senaste versionen av Chrome, Edge, Firefox och Safari kan det, på de flesta datorer.',
	},
	'fit.noWebGpu.desktop': {
		en: 'On Linux the desktop app cannot. Open ra-atr in Chrome instead, or read on a server.',
		sv: 'I Linux kan skrivbordsappen inte det. Öppna ra-atr i Chrome i stället, eller läs på en server.',
	},
	'fit.noCard.do': {
		en: 'If the computer has one, turn on graphics acceleration in the browser’s settings and start the browser again.',
		sv: 'Om datorn har ett: slå på grafikacceleration i webbläsarens inställningar och starta om webbläsaren.',
	},
	'here.card': {
		en: 'This computer has a graphics card that the browser can use{maker}.',
		sv: 'Datorn har ett grafikkort som webbläsaren kan använda{maker}.',
	},
	'here.builtIn': {
		en: 'The graphics of this computer are built into the processor{maker}, and slow.',
		sv: 'Datorns grafik är inbyggd i processorn{maker}, och långsam.',
	},
	'here.insecure': {
		en: 'The app was not opened over https, so it cannot use a graphics card. The processor reads instead, which is slow.',
		sv: 'Appen är inte öppnad över https och kan därför inte använda något grafikkort. Processorn läser i stället, och det går långsamt.',
	},
	'here.noWebGpu': {
		en: 'This browser cannot use the graphics card. The processor reads instead, which is slow.',
		sv: 'Webbläsaren kan inte använda grafikkortet. Processorn läser i stället, och det går långsamt.',
	},
	'here.noCard': {
		en: 'The browser has found no graphics card that it can use. The processor reads instead, which is slow.',
		sv: 'Webbläsaren har inte hittat något grafikkort som den kan använda. Processorn läser i stället, och det går långsamt.',
	},
	'here.memory': {
		en: 'The computer has little memory (about {n} GB), so a model may not run here.',
		sv: 'Datorn har lite minne (cirka {n} GB), så en modell går kanske inte att köra här.',
	},
	'here.phone': {
		en: 'A phone or tablet gives a page little memory, so a model may not run here.',
		sv: 'En telefon eller surfplatta ger en sida lite minne, så en modell går kanske inte att köra här.',
	},
	'pace.here': {
		en: 'A page has taken about {time} here.',
		sv: 'En sida har tagit cirka {time} här.',
	},
	'pace.processor': {
		en: 'A page takes about {time} on an ordinary laptop.',
		sv: 'En sida tar cirka {time} på en vanlig bärbar dator.',
	},
	'pace.builtIn': { en: 'A page can take a minute.', sv: 'En sida kan ta en minut.' },
	'pace.seconds': { en: 'seconds', sv: 'sekunder' },
	'pace.minutes': { en: 'minutes', sv: 'minuter' },
	'kind.handwriting': {
		en: 'Swedish handwriting and old print, 17th–19th century',
		sv: 'Svensk handskrift och äldre tryck, 1600–1800-talet',
	},
	'kind.print': {
		en: 'Typed pages and modern print, in many languages',
		sv: 'Maskinskrivna sidor och modernt tryck, på många språk',
	},
	'kind.medieval': {
		en: 'Medieval manuscripts in Latin, French, Spanish and German',
		sv: 'Medeltida handskrifter på latin, franska, spanska och tyska',
	},
	'engine.selected': { en: 'Selected', sv: 'Vald' },
	'engine.selected.now': { en: 'Selected now', sv: 'Vald nu' },
	'engine.model': { en: 'Model', sv: 'Modell' },
	small: { en: 'Small models that help', sv: 'Små modeller som hjälper till' },
	'small.about': {
		en: 'They run on this computer. Those for tags and meaning leave its memory after a minute without use.',
		sv: 'De körs på den här datorn. De för taggar och betydelse lämnar minnet efter en minut utan användning.',
	},
	'small.finders': { en: 'Find regions and lines', sv: 'Hitta regioner och rader' },
	'small.finders.when': {
		en: 'For the models that read line by line, and downloaded with the first of them.',
		sv: 'För modellerna som läser rad för rad. Laddas ner tillsammans med den första av dem.',
	},
	'small.tags': { en: 'Suggest tags', sv: 'Föreslå taggar' },
	'small.tags.when': {
		en: 'Finds names, places and dates. Loaded when you press Suggest tags.',
		sv: 'Hittar namn, platser och datum. Laddas när du trycker på Föreslå taggar.',
	},
	'small.pictures': { en: 'Suggest what pictures show', sv: 'Föreslå vad bilder visar' },
	'small.pictures.when': {
		en: 'Tells seals, stamps, photographs, maps and drawings apart. Loaded when you press Suggest kinds, among the pictures of a volume.',
		sv: 'Skiljer på sigill, stämplar, fotografier, kartor och teckningar. Laddas när du trycker på Föreslå typer, bland en volyms bilder.',
	},
	'small.likeness': { en: 'Find similar pictures', sv: 'Hitta liknande bilder' },
	'small.likeness.when': {
		en: 'Finds pictures that are alike, or that show what you write. Loaded when you press Similar, or look for pictures in a volume or in all of them. Words take {size} more.',
		sv: 'Hittar bilder som liknar varandra, eller som visar det du skriver. Laddas när du trycker på Liknande, eller söker bilder i en volym eller i alla. Ord tar {size} till.',
	},
	'small.meaning': { en: 'Search by meaning', sv: 'Sök på betydelse' },
	'small.meaning.when': {
		en: 'Finds pages that say it in other words. Loaded once you choose Meaning beneath the search field.',
		sv: 'Hittar sidor som säger det med andra ord. Laddas när du väljer Betydelse under sökfältet.',
	},
	'engine.advised': { en: 'Recommended', sv: 'Rekommenderas' },
	'engine.time': { en: 'Time per page', sv: 'Tid per sida' },
	'engine.size': { en: 'Download', sv: 'Nedladdning' },
	'engine.more': { en: 'About the model', sv: 'Om modellen' },
	'engine.more.about': {
		en: 'Its page on Hugging Face: who made it, how well it reads, and its licence',
		sv: 'Modellens sida på Hugging Face: vem som har gjort den, hur bra den läser och vilken licens den har',
	},
	'engine.licence': { en: 'Licence', sv: 'Licens' },
	'engine.credit': {
		en: 'If you publish what you made with it, name Riksarkivet and the model.',
		sv: 'Om du publicerar det du har gjort med den, ange Riksarkivet och modellen.',
	},
	'engine.kept': { en: 'Downloaded', sv: 'Nedladdad' },
	'engine.former': { en: 'New version, {size}', sv: 'Ny version, {size}' },
	'engine.server': { en: 'Server', sv: 'Server' },
	'engine.on.claude': { en: 'Anthropic', sv: 'Anthropic' },
	'engine.on.card': { en: 'WebGPU', sv: 'WebGPU' },
	'engine.on.builtIn': { en: 'WebGPU', sv: 'WebGPU' },
	'engine.on.processor': { en: 'Processor', sv: 'Processor' },
	'engine.connect': { en: 'Connect', sv: 'Anslut' },
	'engine.connecting.short': { en: 'Connecting', sv: 'Ansluter' },
	'engine.connecting': { en: 'Connecting to the server', sv: 'Ansluter till servern' },
	'engine.start': { en: 'Start', sv: 'Starta' },
	'engine.isKept': {
		en: 'It is downloaded already and only has to start.',
		sv: 'Den är redan nedladdad och behöver bara starta.',
	},
	'engine.download': { en: 'Download ({size})', sv: 'Ladda ner ({size})' },
	'engine.willKeep': {
		en: 'It is kept, so this is done once.',
		sv: 'Den sparas, så det görs en gång.',
	},
	'engine.isBegun': {
		en: 'Part of it is here already and is not downloaded again.',
		sv: 'En del av den finns redan här och laddas inte ner igen.',
	},
	'engine.isFormer': {
		en: 'There is a new version. It takes the place of the one on this computer.',
		sv: 'Det finns en ny version. Den ersätter den som finns på datorn.',
	},
	'engine.remove': { en: 'Remove from this computer', sv: 'Ta bort från datorn' },
	'engine.remove.title': { en: 'Remove {name}?', sv: 'Ta bort {name}?' },
	'engine.remove.body': {
		en: 'Its files are deleted from this computer. The text it has read stays. To read with it again, it has to be downloaded again ({size}).',
		sv: 'Filerna raderas från datorn. Texten som den har läst finns kvar. För att läsa med den igen måste den laddas ner på nytt ({size}).',
	},
	'engine.opening': { en: 'Opening the model', sv: 'Öppnar modellen' },
	'engine.steps': { en: 'Steps of the start', sv: 'Startens steg' },
	'engine.step.selfcheck': { en: 'Check', sv: 'Kontroll' },
	'engine.step.download': { en: 'Files', sv: 'Filer' },
	'engine.step.session': { en: 'Model', sv: 'Modell' },
	'engine.step.warmup': { en: 'Warm-up', sv: 'Uppvärmning' },
	'engine.readyHere': {
		en: 'Ready. Pages are read on this computer.',
		sv: 'Redo. Sidorna läses på den här datorn.',
	},
	'engine.notKept': {
		en: 'The browser has not kept the model: it had no room, or this is a private window. It is downloaded again the next time.',
		sv: 'Webbläsaren har inte sparat modellen: den hade inte plats, eller så är det här ett privat fönster. Den laddas ner igen nästa gång.',
	},
	'engine.readyThere': {
		en: 'Ready. Pages are read on {name}.',
		sv: 'Redo. Sidorna läses på {name}.',
	},
	'engine.failed': { en: 'It could not be started', sv: 'Det gick inte att starta' },
	'engine.other': { en: 'Read with something else', sv: 'Läs med något annat' },
	'engine.needsToken': {
		en: 'The model is not public. Put your Hugging Face token in the console: sessionStorage.setItem("hf_token", "…")',
		sv: 'Modellen är inte publik. Ange din Hugging Face-token i konsolen: sessionStorage.setItem("hf_token", "…")',
	},
	'engine.phase.off': { en: 'Not started', sv: 'Inte startad' },
	'engine.phase.asking': { en: 'Waits for your answer', sv: 'Väntar på ditt svar' },
	'engine.phase.loading': { en: 'Starting', sv: 'Startar' },
	'engine.phase.ready': { en: 'Ready', sv: 'Redo' },
	'engine.phase.away': { en: 'Waits for the server', sv: 'Väntar på servern' },
	'engine.phase.away.model': { en: 'Waits for the network', sv: 'Väntar på nätverket' },
	'engine.phase.failed': { en: 'Failed', sv: 'Misslyckades' },
	'away.unreachable': {
		en: 'The server has not answered since {time}',
		sv: 'Servern har inte svarat sedan {time}',
	},
	'away.busy': {
		en: 'The server has not been able to read since {time}',
		sv: 'Servern har inte kunnat läsa sedan {time}',
	},
	'away.closed': {
		en: 'The server has not let this app in since {time}',
		sv: 'Servern har inte släppt in den här appen sedan {time}',
	},
	'away.claudeAway': {
		en: 'Anthropic has not answered since {time}',
		sv: 'Anthropic har inte svarat sedan {time}',
	},
	'away.closed.key': {
		en: 'If it has a new key, connect it again with that one.',
		sv: 'Har den fått en ny nyckel behöver du ansluta den igen med den.',
	},
	'away.answer': {
		en: 'No server that can read pages has been there since {time}',
		sv: 'Där har inte funnits någon server som kan läsa sidor sedan {time}',
	},
	'away.pictures.reading': {
		en: 'The app tries again by itself, and goes on reading as soon as they come.',
		sv: 'Appen försöker igen av sig själv, och läser vidare så fort de kommer.',
	},
	'away.reading': {
		en: 'The app tries again by itself, and goes on reading as soon as the server is back.',
		sv: 'Appen försöker igen av sig själv, och läser vidare så fort servern är tillbaka.',
	},
	'away.idle': {
		en: 'The app tries again by itself until the server is back.',
		sv: 'Appen försöker igen av sig själv tills servern är tillbaka.',
	},
	'away.pictures': {
		en: 'Riksarkivet has sent no pictures since {time}',
		sv: 'Riksarkivet har inte skickat några bilder sedan {time}',
	},
	'away.network': { en: 'The download was cut off at {time}', sv: 'Nedladdningen bröts {time}' },
	'away.network.do': {
		en: 'What has arrived is kept. The app goes on by itself when the connection is back.',
		sv: 'Det som har kommit fram är sparat. Appen fortsätter när anslutningen är tillbaka.',
	},
	'away.now': { en: 'Try now', sv: 'Försök nu' },
	'reader.starting': { en: 'Starting', sv: 'Startar' },
	'reader.step.selfcheck': { en: 'Checking the graphics card', sv: 'Kontrollerar grafikkortet' },
	'reader.step.download': { en: 'Downloading the model', sv: 'Laddar ner modellen' },
	'reader.step.session': { en: 'Preparing the model', sv: 'Förbereder modellen' },
	'reader.step.warmup': { en: 'Warming up', sv: 'Värmer upp' },
	'reader.cpu.body': {
		en: '{name} can run on the processor instead. {pace} It takes several GB of memory, and the page is read at a smaller size, so small handwriting is read worse.',
		sv: '{name} kan köras på processorn i stället. {pace} Det tar flera GB minne, och sidan läses i mindre storlek, så liten handstil läses sämre.',
	},
	'reader.cpu.continue': { en: 'Continue anyway', sv: 'Fortsätt ändå' },

	// A server of the person's own
	'server.address': { en: 'Address', sv: 'Adress' },
	'server.key': { en: 'API key', sv: 'API-nyckel' },
	'server.withKey': { en: 'The server wants a key', sv: 'Servern kräver en nyckel' },
	'server.connected': { en: 'Connected', sv: 'Ansluten' },
	'server.disconnect': { en: 'Disconnect', sv: 'Koppla från' },
	'server.about': {
		en: 'The address is enough: the app asks the server what it can read.',
		sv: 'Adressen räcker: appen frågar servern vad den kan läsa.',
	},
	'server.shutIn': {
		en: 'Shown inside another page, as here, the app only reaches servers on the internet. To use one on your own computer or network, open the app in its own window. What is open here does not come along.',
		sv: 'Inuti en annan sida, som här, når appen bara servrar på internet. Öppna den i ett eget fönster för att använda en på din egen dator eller i ditt nätverk. Det som är öppet här följer inte med.',
	},
	'server.browserAsks': {
		en: 'If your browser asks whether the app may reach your computer or network, say yes.',
		sv: 'Svara ja om webbläsaren frågar om appen får nå din dator eller ditt nätverk.',
	},
	'server.reading': { en: 'Read pages', sv: 'Läsa sidor' },
	'pictureServer.about': {
		en: 'A server of its own, with EmbeddingGemma 2. When you press Similar, the pictures of the volume are sent there, and nothing is downloaded.',
		sv: 'En egen server, med EmbeddingGemma 2. När du trycker på Liknande skickas volymens bilder dit, och inget laddas ner.',
	},
	'pictureServer.other': {
		en: 'A server answers there, but it does not have EmbeddingGemma 2',
		sv: 'Där svarar en server, men den har inte EmbeddingGemma 2',
	},
	'server.technical': {
		en: 'For whoever sets up the server',
		sv: 'För den som sätter upp servern',
	},
	'server.kinds': {
		en: 'It either offers a model that reads pictures over OpenAI’s API, as vLLM does: Swemotron-HTR, Nemotron or another. Or it speaks the model protocol, for line models such as YOLO with TrOCR.',
		sv: 'Den erbjuder antingen en modell som läser bilder över OpenAI:s API, som vLLM gör: Swemotron-HTR, Nemotron eller en annan. Eller så talar den modellprotokollet, för radmodeller som YOLO med TrOCR.',
	},
	'server.model': { en: 'Model', sv: 'Modell' },
	'server.how': { en: 'How to start one', sv: 'Så startar du en' },
	'server.care': {
		en: 'Check what it writes: on old handwriting, many models write fluent text that is not on the page.',
		sv: 'Kontrollera det den skriver: på gammal handskrift skriver många modeller flytande text som inte står på sidan.',
	},
	// Claude, with a key of the person's own
	'claude.leaves': {
		en: 'The picture of each page that you read leaves this computer, straight to Anthropic. Only read pages that you may send there.',
		sv: 'Bilden av varje sida som du läser lämnar den här datorn, direkt till Anthropic. Läs bara sidor som du får skicka dit.',
	},
	'claude.keeps': {
		en: 'Anthropic keeps what is sent to this model for 30 days.',
		sv: 'Anthropic sparar det som skickas till den här modellen i 30 dagar.',
	},
	'claude.costs': {
		en: 'A page costs about 5 US cents, reckoned from Anthropic’s prices. One with much text costs more. Here you see what your pages have cost.',
		sv: 'En sida kostar ungefär 5 amerikanska cent, räknat på Anthropics priser. En med mycket text kostar mer. Här ser du vad dina sidor har kostat.',
	},
	'claude.key.about': {
		en: 'The key is kept in this window until you close it, and is sent to nobody but Anthropic.',
		sv: 'Nyckeln sparas i det här fönstret tills du stänger det, och skickas inte till någon annan än Anthropic.',
	},
	'claude.key.get': { en: 'Get a key', sv: 'Skaffa en nyckel' },
	'claude.connect': { en: 'Read with Claude', sv: 'Läs med Claude' },
	'claude.spent.none': { en: 'No page read yet', sv: 'Ingen sida läst än' },
	'claude.spent.one': {
		en: '1 page read on this visit, for about {cost}',
		sv: '1 sida läst den här gången, för ungefär {cost}',
	},
	'claude.spent.many': {
		en: '{n} pages read on this visit, for about {cost}',
		sv: '{n} sidor lästa den här gången, för ungefär {cost}',
	},
	'claude.spent.about': {
		en: 'By Anthropic’s prices. A page that you stop costs something too, and is not counted here.',
		sv: 'Enligt Anthropics priser. En sida som du avbryter kostar också något, och räknas inte här.',
	},
	prompt: { en: 'Prompt', sv: 'Prompt' },
	'prompt.changed': { en: 'your own', sv: 'din egen' },
	'prompt.label': { en: 'What the model is asked', sv: 'Vad modellen får för instruktion' },
	'prompt.known': {
		en: 'This model reads best when it is asked like this.',
		sv: 'Den här modellen läser bäst när den får den här instruktionen.',
	},
	'prompt.general': {
		en: 'A general prompt: the app does not know this model. Those who made it may recommend another.',
		sv: 'En allmän prompt: appen känner inte till den här modellen. De som har gjort den kan rekommendera en annan.',
	},
	'prompt.own': {
		en: 'Your own prompt for this model. It is kept in this browser.',
		sv: 'Din egen prompt för den här modellen. Den sparas i den här webbläsaren.',
	},
	'prompt.none': {
		en: 'Empty: the model is given the picture alone.',
		sv: 'Tomt: modellen får bara bilden.',
	},
	'prompt.reset': { en: 'Use the usual prompt', sv: 'Använd den vanliga prompten' },
	'prompt.holds': {
		en: 'Later pages are read with this prompt, too.',
		sv: 'Även senare sidor läses med den här prompten.',
	},
	'prompt.repeat': {
		en: 'The page has been read with this prompt already.',
		sv: 'Sidan är redan läst med den här prompten.',
	},
	regions: { en: 'Ask for regions', sv: 'Be om regioner' },
	'regions.about': {
		en: 'The model says of each part of the text what it is and where on the page it stands. This takes about twice as long, sometimes more, and small models often get the places wrong.',
		sv: 'Modellen säger för varje del av texten vad den är och var på sidan den står. Det tar ungefär dubbelt så lång tid, ibland mer, och små modeller anger ofta fel plats.',
	},
	'regions.adds': {
		en: 'The app adds how the regions are to be written down.',
		sv: 'Appen lägger till hur regionerna ska skrivas ner.',
	},
	// What a text was read with, behind the name of its model
	'prompt.quote': { en: '“{words}”', sv: '”{words}”' },
	'prompt.picture': { en: 'the picture alone', sv: 'bara bilden' },
	'prompt.regions': { en: 'with regions', sv: 'med regioner' },
	'prompt.usual': { en: 'the usual one', sv: 'den vanliga' },

	// What can be wrong with what reads, and what to do about it
	'trouble.detail': { en: 'Technical details', sv: 'Tekniska detaljer' },
	'trouble.address': { en: 'That is not an address', sv: 'Det är ingen adress' },
	'trouble.address.do': {
		en: 'Write it as http://name:8000.',
		sv: 'Skriv den som http://namn:8000.',
	},
	'trouble.insecure': {
		en: 'The browser does not let this page ask that server',
		sv: 'Webbläsaren låter inte den här sidan fråga den servern',
	},
	'trouble.insecure.do': {
		en: 'The page came over https, and the server is on http. Give the server a certificate, or open the app over http from the server’s own network.',
		sv: 'Sidan kom över https och servern ligger på http. Ge servern ett certifikat, eller öppna appen över http från serverns eget nätverk.',
	},
	'trouble.framed': {
		en: 'Inside another page, the app cannot reach your own servers',
		sv: 'Inuti en annan sida når appen inte dina egna servrar',
	},
	'trouble.framed.do': {
		en: 'The browser does not allow it. Open the app in its own window and connect there. What is open here does not come along.',
		sv: 'Webbläsaren tillåter det inte. Öppna appen i ett eget fönster och anslut där. Det som är öppet här följer inte med.',
	},
	'trouble.barred': {
		en: 'The browser does not let the app reach your computer or network',
		sv: 'Webbläsaren låter inte appen nå din dator eller ditt nätverk',
	},
	'trouble.barred.do': {
		en: 'Connect again and say yes when it asks. If it does not ask any more, allow it in the browser’s settings for this site.',
		sv: 'Anslut igen och svara ja när den frågar. Frågar den inte längre, tillåt det i webbläsarens inställningar för den här webbplatsen.',
	},
	'trouble.overHttps': {
		en: 'This page came over https. From here a server on http can only be asked in your own network: one on the internet needs a certificate.',
		sv: 'Den här sidan kom över https. En server på http går härifrån bara att fråga i ditt eget nätverk: en på internet behöver ett certifikat.',
	},
	'trouble.unreachable': { en: 'The server does not answer', sv: 'Servern svarar inte' },
	'trouble.unreachable.do': {
		en: 'Check the address, and that the server is running. It looks the same from here when the server wants a key, or does not let this app in.',
		sv: 'Kontrollera adressen, och att servern är igång. Det ser likadant ut härifrån när servern kräver en nyckel, eller inte släpper in den här appen.',
	},
	'trouble.closed': {
		en: 'A server is there, but it does not let this app in',
		sv: 'Där finns en server, men den släpper inte in den här appen',
	},
	'trouble.closed.do': {
		en: 'If it wants a key, write it beside the address. Otherwise whoever runs the server has to let this app in.',
		sv: 'Skriv nyckeln bredvid adressen, om den kräver en. Annars behöver den som driver servern släppa in den här appen.',
	},
	'trouble.letIn': {
		en: 'The server has to allow requests from {origin} (CORS). vLLM does when it is started with --allowed-origins \'["{origin}"]\'.',
		sv: 'Servern måste tillåta anrop från {origin} (CORS). vLLM gör det när den startas med --allowed-origins \'["{origin}"]\'.',
	},
	'trouble.key': {
		en: 'The server wants a key, or another than it got',
		sv: 'Servern kräver en nyckel, eller en annan än den fick',
	},
	'trouble.key.do': {
		en: 'Write it beside the server’s address.',
		sv: 'Skriv den bredvid serverns adress.',
	},
	'trouble.busy': {
		en: 'The server cannot read right now',
		sv: 'Servern kan inte läsa just nu',
	},
	'trouble.busy.do': {
		en: 'It is starting, has too much to do, or is down behind its address. Try again in a while.',
		sv: 'Den håller på att starta, har för mycket att göra eller är nere bakom sin adress. Försök igen om en stund.',
	},
	'trouble.answer': {
		en: 'No server that can read pages is there',
		sv: 'Där finns ingen server som kan läsa sidor',
	},
	'trouble.answer.do': {
		en: 'Something answers at the address, but it offers no model that the app can use.',
		sv: 'Något svarar på adressen, men det erbjuder ingen modell som appen kan använda.',
	},
	'trouble.claudeKey': {
		en: 'Anthropic does not accept the API key',
		sv: 'Anthropic godtar inte API-nyckeln',
	},
	'trouble.claudeKey.do': {
		en: 'Check that all of it came along, and in the Claude Console that it is still valid and that the account has credit.',
		sv: 'Kontrollera att hela nyckeln kom med, och i Claude Console att den fortfarande gäller och att det finns pengar på kontot.',
	},
	'trouble.claudeAway': {
		en: 'Anthropic does not answer right now',
		sv: 'Anthropic svarar inte just nu',
	},
	'trouble.claudeAway.do': {
		en: 'Check your internet connection. Anthropic may also have too much to do, or want fewer pages at a time from your account. Try again in a while.',
		sv: 'Kontrollera din internetanslutning. Anthropic kan också ha för mycket att göra, eller vilja ha färre sidor åt gången från ditt konto. Försök igen om en stund.',
	},
	'trouble.graphics': {
		en: 'No graphics card that this browser can use',
		sv: 'Inget grafikkort som webbläsaren kan använda',
	},
	'trouble.graphics.do': {
		en: 'This model needs one. Choose another, or read on a server.',
		sv: 'Den här modellen kräver ett. Välj en annan, eller läs på en server.',
	},
	'trouble.memory': {
		en: 'The graphics card has too little free memory',
		sv: 'Grafikkortet har för lite ledigt minne',
	},
	'trouble.memory.do': {
		en: 'Close other tabs and programs that use the card, or read on a server.',
		sv: 'Stäng andra flikar och program som använder kortet, eller läs på en server.',
	},
	'trouble.unfit': {
		en: 'This graphics card does not compute the model correctly',
		sv: 'Det här grafikkortet räknar inte rätt med modellen',
	},
	'trouble.unfit.do': {
		en: 'Choose another model, or read on a server.',
		sv: 'Välj en annan modell, eller läs på en server.',
	},
	'trouble.broken': { en: 'The model stopped working', sv: 'Modellen slutade fungera' },
	'trouble.broken.do': {
		en: 'It is started again when you try again.',
		sv: 'Den startas om när du försöker igen.',
	},
	'trouble.network': { en: 'The download was cut off', sv: 'Nedladdningen bröts' },
	'trouble.network.do': {
		en: 'What has arrived is kept. Try again when the connection is back.',
		sv: 'Det som har kommit fram är sparat. Försök igen när anslutningen är tillbaka.',
	},

	// Reading
	'read.page': { en: 'Read the page', sv: 'Läs sidan' },
	'read.again': { en: 'Read again', sv: 'Läs igen' },
	'read.whole': { en: 'Read the whole page', sv: 'Läs hela sidan' },
	'read.with': { en: 'Read with {name}', sv: 'Läs med {name}' },
	'read.other': { en: 'Read with another model', sv: 'Läs med en annan modell' },
	'read.prompt': { en: 'Read with another prompt', sv: 'Läs med en annan prompt' },
	'read.regions': { en: 'Read again with regions', sv: 'Läs igen med regioner' },
	'read.download': {
		en: 'Download the model ({size}) and read',
		sv: 'Ladda ner modellen ({size}) och läs',
	},
	'read.volume': { en: 'Read all {n} pages', sv: 'Läs alla {n} sidor' },
	'read.some.one': { en: 'Read {n} page', sv: 'Läs {n} sida' },
	'read.some.many': { en: 'Read {n} pages', sv: 'Läs {n} sidor' },
	'read.rest.one': { en: 'Read the page left', sv: 'Läs sidan som är kvar' },
	'read.rest.many': { en: 'Read the {n} left', sv: 'Läs de {n} som är kvar' },
	'read.done': {
		en: 'The page is read: {regions}, {lines}',
		sv: 'Sidan är läst: {regions}, {lines}',
	},
	'read.stop': { en: 'Stop', sv: 'Stoppa' },
	'read.stop.what': { en: 'Stop the reading', sv: 'Stoppa läsningen' },
	'read.more': { en: 'More ways to read', sv: 'Fler sätt att läsa' },
	'read.loads': {
		en: 'Downloads the model first: {size}',
		sv: 'Laddar ner modellen först: {size}',
	},
	'read.at': { en: 'Reading {n} of {total}', sv: 'Läser {n} av {total}' },
	'read.waits': { en: 'Waits for pictures', sv: 'Väntar på bilder' },
	'read.waits.server': { en: 'Waits for the server', sv: 'Väntar på servern' },
	'time.left': { en: 'about {time} left', sv: 'cirka {time} kvar' },
	'time.moment': { en: 'less than a minute left', sv: 'mindre än en minut kvar' },
	'read.before.one': { en: '{n} page is read before it.', sv: '{n} sida läses före den.' },
	'read.before.many': { en: '{n} pages are read before it.', sv: '{n} sidor läses före den.' },
	'read.next': { en: 'Read it next', sv: 'Läs den härnäst' },
	'read.step.finding': { en: 'Finding the lines', sv: 'Letar efter raderna' },
	'read.step.left.one': { en: 'Reading, {n} line left', sv: 'Läser, {n} rad kvar' },
	'read.step.left.many': { en: 'Reading, {n} lines left', sv: 'Läser, {n} rader kvar' },
	'read.step.claude': { en: 'Claude reads', sv: 'Claude läser' },
	'read.step.server': { en: 'The server reads', sv: 'Servern läser' },
	'read.step.busy': {
		en: 'The server cannot read right now, and is asked again soon',
		sv: 'Servern kan inte läsa just nu, och frågas snart igen',
	},
	'reader.readStep.prepare': { en: 'Preparing the picture', sv: 'Förbereder bilden' },
	'reader.readStep.vision': { en: 'Looking at the page', sv: 'Tittar på sidan' },
	'reader.readStep.vision.region': { en: 'Looking at the region', sv: 'Tittar på regionen' },
	'reader.readStep.write': { en: 'Writing', sv: 'Skriver' },
	'download.title': { en: 'Download {name}?', sv: 'Ladda ner {name}?' },
	'download.body': {
		en: 'It is {size}. It is downloaded once, kept on this computer and runs here, so no page leaves it.',
		sv: 'Den är på {size}. Den laddas ner en gång, sparas på den här datorn och körs här, så ingen sida lämnar den.',
	},
	'download.new.title': {
		en: 'Download the new version of {name}?',
		sv: 'Ladda ner den nya versionen av {name}?',
	},
	'download.new.body': {
		en: 'The app reads with a new version of this model now. It is {size}, is downloaded once, and takes the place of the one on this computer.',
		sv: 'Appen läser nu med en ny version av modellen. Den är på {size}, laddas ner en gång och ersätter den som finns på datorn.',
	},
	'download.yes': { en: 'Download and read', sv: 'Ladda ner och läs' },
	'ended.broken': { en: 'The reading has stopped', sv: 'Läsningen har avbrutits' },
	'unfinished.title': { en: 'A reading was broken off', sv: 'En läsning avbröts' },
	'unfinished.one': { en: '{n} page is still to be read.', sv: '{n} sida är kvar att läsa.' },
	'unfinished.many': { en: '{n} pages are still to be read.', sv: '{n} sidor är kvar att läsa.' },
	'unfinished.goOn': { en: 'Go on', sv: 'Fortsätt' },
	'ended.one': { en: '{n} page is read', sv: '{n} sida är läst' },
	'ended.many': { en: '{n} pages are read', sv: '{n} sidor är lästa' },
	'ended.failed.one': { en: '{n} page could not be read', sv: '{n} sida kunde inte läsas' },
	'ended.failed.many': { en: '{n} pages could not be read', sv: '{n} sidor kunde inte läsas' },
	'ended.partly.one': { en: '{n} of them is incomplete', sv: '{n} av dem är ofullständig' },
	'ended.partly.many': { en: '{n} of them are incomplete', sv: '{n} av dem är ofullständiga' },
	'ended.page': { en: 'Page {n} is read', sv: 'Sida {n} är läst' },
	'ended.page.partly': {
		en: 'Page {n} is read, but not all of it',
		sv: 'Sida {n} är läst, men inte hela',
	},
	'ended.page.failed': { en: 'Page {n} could not be read', sv: 'Sida {n} kunde inte läsas' },
	'ended.kept.one': {
		en: '{n} page was not read again and has its former text',
		sv: '{n} sida lästes inte om och har kvar sin text',
	},
	'ended.kept.many': {
		en: '{n} pages were not read again and have their former text',
		sv: '{n} sidor lästes inte om och har kvar sin text',
	},
	'ended.page.kept': { en: 'Page {n} was not read again', sv: 'Sida {n} lästes inte om' },
	'again.title': { en: 'Read it again?', sv: 'Läsa den igen?' },
	'again.body.one': {
		en: 'The line you corrected, checked or tagged gives way to the new text. You can take that back with Undo.',
		sv: 'Raden du har rättat, granskat eller taggat ersätts av den nya texten. Du kan ta tillbaka det med Ångra.',
	},
	'again.body.many': {
		en: 'The {n} lines you corrected, checked or tagged give way to the new text. You can take that back with Undo.',
		sv: 'De {n} rader du har rättat, granskat eller taggat ersätts av den nya texten. Du kan ta tillbaka det med Ångra.',
	},
	'again.pages.body.one': {
		en: 'The line you corrected, checked or tagged gives way to the new text. The page keeps its former text as a version.',
		sv: 'Raden du har rättat, granskat eller taggat ersätts av den nya texten. Sidans förra text sparas som en version.',
	},
	'again.pages.body.many': {
		en: 'The {n} lines you corrected, checked or tagged give way to the new text. Each page keeps its former text as a version.',
		sv: 'De {n} rader du har rättat, granskat eller taggat ersätts av den nya texten. Varje sidas förra text sparas som en version.',
	},
	'again.whole.title': { en: 'Replace {lines}?', sv: 'Ersätta {lines}?' },
	'again.whole.body': {
		en: 'Your frame lies in a region of {lines}, and it is not known where on the page each of them is. So the new text takes the place of them all. You can take that back with Undo.',
		sv: 'Din ram ligger i en region med {lines}, och det är inte känt var på sidan var och en av dem står. Därför ersätter den nya texten dem alla. Du kan ta tillbaka det med Ångra.',
	},
	'again.whole.yes': { en: 'Replace them', sv: 'Ersätt dem' },
	'setback.failed': {
		en: 'Nothing was changed: your text is still here.',
		sv: 'Inget ändrades: din text är kvar.',
	},
	'setback.nothing': {
		en: 'No text was found this time. Your text is still here.',
		sv: 'Ingen text hittades den här gången. Din text är kvar.',
	},
	'setback.corrected': {
		en: 'This was not read again: you have corrected, checked or tagged lines since you asked for it.',
		sv: 'Det här lästes inte om: du har rättat, granskat eller taggat rader sedan du bad om det.',
	},
	'setback.stopped': {
		en: 'Stopped. Your text is still here.',
		sv: 'Stoppat. Din text är kvar.',
	},
	'reader.status.incomplete': {
		en: 'Incomplete: the reading broke off before it was done. Read what is missing as a region.',
		sv: 'Ofullständig: läsningen bröts innan den var klar. Läs det som saknas som en region.',
	},
	'reader.status.stopped': {
		en: 'Stopped: the reading is not complete.',
		sv: 'Stoppad: läsningen är inte fullständig.',
	},
	'reader.status.error': { en: 'The reading failed', sv: 'Läsningen misslyckades' },
	'reader.status.tooLarge': {
		en: 'The page is too large for this graphics card.',
		sv: 'Sidan är för stor för det här grafikkortet.',
	},
	'reader.status.readScaled': { en: 'Read it smaller', sv: 'Läs den mindre' },
	'reader.status.scaled': {
		en: 'Read at a smaller size, {n} px on the longer side.',
		sv: 'Läst i mindre storlek, {n} px på längsta sidan.',
	},

	'reader.status.astray': {
		en: 'The boxes do not fit the writing on this page. They may stand beside their text, or some of it was not read.',
		sv: 'Rutorna stämmer inte med skriften på sidan. De kan stå bredvid sin text, eller så har en del inte lästs.',
	},
	'reader.status.placeless': {
		en: 'The model did not say where on the page its text stands, so the picture shows no boxes for it.',
		sv: 'Modellen sa inte var på sidan texten står, så bilden visar inga rutor för den.',
	},

	// The tools over a page
	'tools.label': { en: 'Tools', sv: 'Verktyg' },
	'tools.pointer': { en: 'What a drag does', sv: 'Vad dragningar gör' },
	'tools.picture': { en: 'Picture', sv: 'Bild' },
	'tools.picture.about': {
		en: 'Make the page easier to see, cut it, crop it or turn it',
		sv: 'Gör sidan lättare att se, dela den, beskär den eller vrid den',
	},
	'tools.hand': { en: 'Move the page', sv: 'Flytta sidan' },
	'tools.lens': { en: 'Magnifier', sv: 'Lupp' },
	'tools.lens.table': {
		en: 'Shows the writing larger where the pointer is on the page',
		sv: 'Visar skriften större där pekaren är på sidan',
	},
	'tools.lens.about': {
		en: 'The scan nearer, where the pointer is. Hold the key for a quick look',
		sv: 'Bilden närmare, där pekaren är. Håll ned tangenten för en snabb titt',
	},
	'tools.region': { en: 'Draw a region', sv: 'Rita en region' },
	'tools.region.how': { en: 'Draw a frame', sv: 'Rita en ram' },
	'tools.region.does': { en: 'What to do with the frame', sv: 'Vad ramen är till för' },
	'tools.region.read': { en: 'Have it read', sv: 'Få den läst' },
	'tools.region.write': { en: 'Write it yourself', sv: 'Skriv själv' },
	'tools.region.later': {
		en: 'The page is being read. You can write in it when that is done.',
		sv: 'Sidan läses just nu. Du kan skriva i den när det är klart.',
	},
	'tools.marks': { en: 'Layers', sv: 'Lager' },
	'tools.regions': { en: 'Regions', sv: 'Regioner' },
	'tools.lines': { en: 'Lines', sv: 'Rader' },
	'tools.words': { en: 'Words', sv: 'Ord' },
	'tools.attention': { en: 'Attention', sv: 'Attention' },
	'tools.adjust': { en: 'Light and contrast', sv: 'Ljus och kontrast' },
	'tools.arrange': { en: 'Cut, crop and turn', sv: 'Dela, beskär och vrid' },
	'tools.fullscreen': { en: 'Full screen', sv: 'Helskärm' },
	'tools.fullscreen.about': {
		en: 'The app alone, without the browser round it',
		sv: 'Bara appen, utan webbläsaren runt om',
	},
	'tools.fullscreen.leave': { en: 'Leave the full screen', sv: 'Lämna helskärmen' },
	'tools.print': { en: 'Print', sv: 'Skriv ut' },
	'tools.print.about': {
		en: 'The picture on one sheet, and the text on the next',
		sv: 'Bilden på ett blad, och texten på nästa',
	},
	'adjust.brightness': { en: 'Brightness', sv: 'Ljusstyrka' },
	'adjust.contrast': { en: 'Contrast', sv: 'Kontrast' },
	'adjust.saturation': { en: 'Colour', sv: 'Färg' },
	'adjust.reset': { en: 'As the picture is', sv: 'Som bilden är' },
	'adjust.about': {
		en: 'Only how it is shown here. The model reads the picture as it is.',
		sv: 'Bara hur den visas här. Modellen läser bilden som den är.',
	},

	// The page itself
	// How a scan is made into pages
	'scan.title': {
		en: 'Cut, crop and turn the scan of page {n}',
		sv: 'Dela, beskär och vrid bilden av sida {n}',
	},
	'scan.title.many': {
		en: 'Cut, crop and turn {n} scans',
		sv: 'Dela, beskär och vrid {n} bilder',
	},
	'scan.all': {
		en: 'All {n} are done in the same way. Press one to see it large.',
		sv: 'Alla {n} görs på samma sätt. Tryck på en för att se den stor.',
	},
	'scan.all.more': { en: 'and {n} more', sv: 'och {n} till' },
	'scan.all.wait': {
		en: 'Some of the pages are being read. The scans can be cut when that is done.',
		sv: 'Några av sidorna läses just nu. Bilderna kan delas när det är klart.',
	},
	'scans.one': { en: '{n} scan', sv: '{n} bild' },
	'scans.many': { en: '{n} scans', sv: '{n} bilder' },
	'scans.made.one': { en: '{n} scan is changed', sv: '{n} bild är ändrad' },
	'scans.made.many': { en: '{n} scans are changed', sv: '{n} bilder är ändrade' },
	'scans.undo.one': { en: '{n} scan is as it was', sv: '{n} bild är som förut' },
	'scans.undo.many': { en: '{n} scans are as they were', sv: '{n} bilder är som förut' },
	'scans.redo.one': { en: '{n} scan is changed again', sv: '{n} bild är ändrad igen' },
	'scans.redo.many': { en: '{n} scans are changed again', sv: '{n} bilder är ändrade igen' },
	'scans.left.one': {
		en: '{n} was left alone: it is being read, was changed since, or its picture did not come.',
		sv: '{n} lämnades: den läses, har ändrats sedan dess eller så kom dess bild inte.',
	},
	'scans.left.many': {
		en: '{n} were left alone: they are being read, were changed since, or their pictures did not come.',
		sv: '{n} lämnades: de läses, har ändrats sedan dess eller så kom deras bilder inte.',
	},
	'scan.as': { en: 'Make it into', sv: 'Gör den till' },
	'scan.as.whole': { en: 'One page', sv: 'En sida' },
	'scan.as.whole.about': { en: 'The whole scan, as it is', sv: 'Hela bilden, som den är' },
	'scan.as.pages': { en: 'Cut at the gutter', sv: 'Dela vid vecket' },
	'scan.as.pages.about': {
		en: 'For a scan of an open book. The gutter is the fold in the middle: cut there, the scan becomes two pages, and each is read by itself.',
		sv: 'För en bild av en uppslagen bok. Delad vid vecket i mitten blir bilden två sidor, och varje sida läses för sig.',
	},
	'scan.as.crop': { en: 'Crop', sv: 'Beskär' },
	'scan.as.crop.about': {
		en: 'Keeps what is inside a frame. The rest is masked: it is not shown and not read.',
		sv: 'Behåller det som är innanför en ram. Resten maskas: det visas inte och läses inte.',
	},
	'scan.as.pages.how': {
		en: 'Pull the line to the fold. If the book lies askew, pull an end of the line. The arrow keys move it a little at a time.',
		sv: 'Dra linjen till vecket. Ligger boken snett, dra i linjens ena ände. Piltangenterna flyttar den lite i taget.',
	},
	'scan.as.crop.how': {
		en: 'Pull the frame’s edges and corners, or draw a new frame outside of it.',
		sv: 'Dra i ramens kanter och hörn, eller rita en ny ram utanför den.',
	},
	'scan.corners.how': {
		en: 'Pull each corner to where the leaf has its own. The small squares between them make more corners. Delete takes away the one you have chosen.',
		sv: 'Dra varje hörn dit bladet har sitt. De små rutorna mellan dem ger fler hörn. Delete tar bort det du har valt.',
	},
	'scan.shape': { en: 'What is kept', sv: 'Det som behålls' },
	'scan.shape.frame': { en: 'A frame', sv: 'En ram' },
	'scan.shape.corners': { en: 'Free corners', sv: 'Fria hörn' },
	'scan.corner': { en: 'Corner {n}, at {x} % and {y} %', sv: 'Hörn {n}, vid {x} % och {y} %' },
	'scan.corner.more': { en: 'Pull to make another corner', sv: 'Dra för att få ett hörn till' },
	'scan.as.turn': { en: 'Turn', sv: 'Vrid' },
	'scan.as.turn.about': {
		en: 'For a page that lies on its side or is upside down',
		sv: 'För en sida som ligger på sidan eller är upp och ner',
	},
	'scan.as.done': { en: 'done with this page', sv: 'gjort med den här sidan' },
	'scan.files': { en: 'Your files stay as they are.', sv: 'Dina filer ändras inte.' },
	'scan.turn.left': { en: 'To the left', sv: 'Åt vänster' },
	'scan.turn.right': { en: 'To the right', sv: 'Åt höger' },
	'scan.turn.page': { en: 'Turn page {n}', sv: 'Vrid sida {n}' },
	'scan.wait': {
		en: 'The page is being read. The scan can be cut when that is done.',
		sv: 'Sidan läses just nu. Bilden kan delas när det är klart.',
	},
	'scan.found': { en: 'Found on it', sv: 'Hittat på den' },
	'scan.found.none': { en: 'Nothing was found out about it.', sv: 'Inget hittades om den.' },
	'scan.found.looking': { en: 'Looking at the scan', sv: 'Tittar på bilden' },
	'scan.found.sure': { en: '{n} % sure', sv: '{n} % säkert' },
	'scan.found.use': { en: 'Do it so', sv: 'Gör så' },
	'scan.kind.two': { en: 'An opening of two pages', sv: 'Ett uppslag med två sidor' },
	'scan.kind.account': {
		en: 'An opening with one title over both pages',
		sv: 'Ett uppslag med en rubrik över båda sidorna',
	},
	'scan.kind.across': {
		en: 'An opening whose table runs over both pages',
		sv: 'Ett uppslag vars tabell går över båda sidorna',
	},
	'scan.kind.loose': { en: 'A loose sheet over the fold', sv: 'Ett löst blad över vecket' },
	'scan.kind.one': { en: 'One page', sv: 'En sida' },
	'scan.kind.card': { en: 'A cover or a card', sv: 'Ett omslag eller ett kort' },
	'scan.pages': { en: 'What comes of it', sv: 'Vad det blir' },
	'scan.itself': { en: 'Without asking', sv: 'Utan att fråga' },
	'scan.itself.cut': { en: 'Cut openings into two pages', sv: 'Dela uppslag i två sidor' },
	'scan.itself.turn': { en: 'Turn pages upright', sv: 'Vrid sidor rätt' },
	'scan.itself.skip': {
		en: 'Leave out covers, cards and empty pages when a volume is read',
		sv: 'Hoppa över omslag, kort och tomma sidor när en volym läses',
	},
	'scan.itself.about': {
		en: 'In every volume. The files stay as they are, and pages that have been read are left alone.',
		sv: 'I alla volymer. Filerna ändras inte, och sidor som är lästa lämnas i fred.',
	},
	'scan.tally.about': {
		en: 'How the scans are made into pages',
		sv: 'Hur bilderna görs till sidor',
	},
	'scan.tally.looking': {
		en: 'Looking at the scans: {n} of {total}',
		sv: 'Tittar på bilderna: {n} av {total}',
	},
	'scan.tally.cut.one': { en: '{n} scan cut in two', sv: '{n} bild delad i två' },
	'scan.tally.cut.many': { en: '{n} scans cut in two', sv: '{n} bilder delade i två' },
	'scan.tally.turned.one': { en: '{n} scan turned', sv: '{n} bild vriden' },
	'scan.tally.turned.many': { en: '{n} scans turned', sv: '{n} bilder vridna' },
	'scan.tally.none': { en: 'Scans as they are', sv: 'Bilderna som de är' },
	'scan.tally.partly': {
		en: '{n} of {total} scans have been looked at. The others are when they come into view, and before they are read.',
		sv: '{n} av {total} bilder är genomgångna. De andra gås igenom när de syns, och innan de läses.',
	},
	'scan.cut': { en: 'Where the scan is cut', sv: 'Var bilden delas' },
	'scan.cut.head': { en: 'Upper end of the cut', sv: 'Delningens övre ände' },
	'scan.cut.foot': { en: 'Lower end of the cut', sv: 'Delningens nedre ände' },
	'scan.edge.left': { en: 'Left edge', sv: 'Vänster kant' },
	'scan.edge.top': { en: 'Top edge', sv: 'Övre kant' },
	'scan.edge.right': { en: 'Right edge', sv: 'Höger kant' },
	'scan.edge.bottom': { en: 'Bottom edge', sv: 'Nedre kant' },
	'scan.at': { en: 'at {n} %', sv: 'vid {n} %' },
	'scan.done.pages': { en: 'Page {n} is two pages now.', sv: 'Sida {n} är två sidor nu.' },
	'scan.done.crop': { en: 'Page {n} is cropped.', sv: 'Sida {n} är beskuren.' },
	'scan.done.whole': { en: 'Page {n} is one page now.', sv: 'Sida {n} är en sida nu.' },
	'scan.done.turned': { en: 'Page {n} is turned.', sv: 'Sida {n} är vriden.' },
	'scan.done.moved': {
		en: 'The cut of page {n} is moved.',
		sv: 'Delningen av sida {n} är flyttad.',
	},
	'scan.lost.one': {
		en: 'One line that was read stands outside of it and will be removed.',
		sv: 'En läst rad står utanför och tas bort.',
	},
	'scan.lost.many': {
		en: '{n} lines that were read stand outside of it and will be removed.',
		sv: '{n} lästa rader står utanför och tas bort.',
	},
	'scan.offer.pages': { en: 'This scan shows two pages.', sv: 'Bilden visar två sidor.' },
	'scan.offer.whole': { en: 'This page is not upright.', sv: 'Sidan är inte rättvänd.' },
	'scan.offer.pages.do': { en: 'Cut it in two', sv: 'Dela den' },
	'scan.offer.whole.do': { en: 'Turn it', sv: 'Vrid den' },
	'scan.offer.leave': { en: 'Leave it', sv: 'Låt den vara' },

	'stage.failed': { en: 'The page cannot be shown', sv: 'Sidan kan inte visas' },
	'stage.fetching': { en: 'Fetching the picture', sv: 'Hämtar bilden' },
	'stage.opening': { en: 'Opening the picture', sv: 'Öppnar bilden' },
	'stage.drawnWithGpu': { en: 'Drawn by the graphics card', sv: 'Ritas av grafikkortet' },
	'stage.shownSmaller': {
		en: 'Shown at {drawn} of {full}: the graphics card takes no larger picture',
		sv: 'Visas i {drawn} av {full}: grafikkortet tar ingen större bild',
	},
	'stage.viewer': { en: 'image viewer', sv: 'bildvisare' },
	'zoom.controls': { en: 'Zoom', sv: 'Zoom' },
	'zoom.level': { en: 'Zoom level', sv: 'Zoomnivå' },
	'zoom.out': { en: 'Zoom out', sv: 'Zooma ut' },
	'zoom.in': { en: 'Zoom in', sv: 'Zooma in' },
	'zoom.fit': { en: 'Fit', sv: 'Hela sidan' },
	'zoom.fit.about': { en: 'The whole page in view', sv: 'Hela sidan syns' },
	'zoom.actual': { en: 'The picture’s own size', sv: 'Bildens egen storlek' },
	'pager.label': { en: 'Pages', sv: 'Sidor' },
	'pager.before': { en: 'The page before', sv: 'Föregående sida' },
	'pager.after': { en: 'The next page', sv: 'Nästa sida' },
	'pager.go': { en: 'Go to page', sv: 'Gå till sida' },
	'pager.none': {
		en: 'There is no page {typed}. The pages are 1 to {n}',
		sv: 'Det finns ingen sida {typed}. Sidorna är 1 till {n}',
	},
	'pager.none.some': {
		en: 'There is no page {typed} here. {n} pages are open, from {first} to {last}',
		sv: 'Det finns ingen sida {typed} här. {n} sidor är öppnade, från {first} till {last}',
	},
	'pager.round': {
		en: 'Page {n}, in the order of the gallery',
		sv: 'Sida {n}, i galleriets ordning',
	},
	'pager.place': { en: '({n} of {total})', sv: '({n} av {total})' },
	'strip.label': { en: 'The volume’s pages', sv: 'Volymens sidor' },
	'panes.pages.width': { en: 'Width of the pages', sv: 'Sidornas bredd' },
	'panes.pages.show': { en: 'Show the pages', sv: 'Visa sidorna' },
	'panes.page.width': { en: 'Width of the page', sv: 'Sidans bredd' },
	'panes.page.height': { en: 'Height of the page', sv: 'Sidans höjd' },
	'panes.page.show': { en: 'Show the page', sv: 'Visa sidan' },
	'panes.text.width': { en: 'Width of the text', sv: 'Textens bredd' },
	'panes.text.height': { en: 'Height of the text', sv: 'Textens höjd' },
	'panes.text.show': { en: 'Show the text', sv: 'Visa texten' },
	'panes.pixels': { en: '{n} pixels', sv: '{n} pixlar' },
	'panes.shut': { en: 'hidden', sv: 'dold' },

	// The text beside it
	'text.label': { en: 'What was read', sv: 'Det som lästes' },
	'text.title': { en: 'Text', sv: 'Text' },
	'text.as': { en: 'Show the text as', sv: 'Visa texten som' },
	'text.as.lines': { en: 'Lines', sv: 'Rader' },
	'text.as.text': { en: 'Formatted', sv: 'Formaterad' },
	'text.as.lines.about': {
		en: 'Line by line, with numbers and confidence: to check and correct.',
		sv: 'Rad för rad, med nummer och konfidens: för att granska och rätta.',
	},
	'text.as.text.about': {
		en: 'With headings and tables as on the page: to read and copy.',
		sv: 'Med rubriker och tabeller som på sidan: för att läsa och kopiera.',
	},
	'text.status': { en: 'Status', sv: 'Status' },
	'text.search': { en: 'Search the page', sv: 'Sök på sidan' },

	// What words name
	tags: { en: 'Tags', sv: 'Taggar' },
	'tags.how': {
		en: 'or press on a word',
		sv: 'eller tryck på ett ord',
	},
	'tags.how.several': {
		en: 'Press on a word in the text, or draw over several, and say what it is',
		sv: 'Tryck på ett ord i texten, eller dra över flera, och säg vad det är',
	},
	'keys.tag': {
		en: 'While the tags are open: the chosen words name a person, a place, a date, and so on',
		sv: 'När taggarna är öppna: de valda orden är en person, en plats, ett datum och så vidare',
	},
	'tag.person': { en: 'Person', sv: 'Person' },
	'tag.place': { en: 'Place', sv: 'Plats' },
	'tag.date': { en: 'Date', sv: 'Datum' },
	'tag.occupation': { en: 'Trade or title', sv: 'Yrke eller titel' },
	'tag.organisation': { en: 'Organisation', sv: 'Organisation' },
	'tag.money': { en: 'Money', sv: 'Pengar' },
	'tags.as': { en: 'Tag as', sv: 'Tagga som' },
	'tags.kind.name': { en: 'What your own tag is called', sv: 'Vad din egen tagg heter' },
	'tags.kind.like': { en: 'Such as: ship', sv: 'Till exempel: skepp' },
	'tags.kind.add': { en: 'Add', sv: 'Lägg till' },
	'tags.kind.remove': { en: 'Do not offer {name} any more', sv: 'Erbjud inte {name} längre' },
	'tags.words.leave': { en: 'Choose no words', sv: 'Välj inga ord' },
	'tags.kind.own': { en: 'Your own tag', sv: 'Din egen tagg' },
	'tags.all': { en: 'All, tagged or not', sv: 'Allt, taggat eller inte' },
	'tags.card.suggested': {
		en: '{n} only suggested',
		sv: '{n} bara föreslagna',
	},
	'tags.index.short': { en: 'List of tags', sv: 'Tagglista' },
	'tags.index': { en: 'List of tags in the volume', sv: 'Lista över volymens taggar' },
	'tags.index.only': { en: 'Show only', sv: 'Visa bara' },
	'tags.index.all': { en: 'All', sv: 'Alla' },
	'tags.index.save': { en: 'Save as CSV', sv: 'Spara som CSV' },
	'tags.none': { en: 'Nothing is tagged yet', sv: 'Inget är taggat än' },
	'tags.none.how': {
		en: 'Open a page that is read, press on Tags above its text, choose a word, and say whether it names a person, a place or a date.',
		sv: 'Öppna en läst sida, tryck på Taggar ovanför texten, välj ett ord och säg om det är en person, en plats eller ett datum.',
	},
	'tags.maybe': { en: '{kind}?', sv: '{kind}?' },
	'tags.suggest': { en: 'Suggest tags', sv: 'Föreslå taggar' },
	'tags.suggest.how': {
		en: 'A small model looks for these on the page. It runs on this computer.',
		sv: 'En liten modell letar efter dem på sidan. Den körs på den här datorn.',
	},
	'tags.suggest.for': { en: 'Look for', sv: 'Leta efter' },
	'tags.suggest.own': {
		en: 'It has not learned your own kinds, only their names, and finds them less surely.',
		sv: 'Dina egna slag har den inte lärt sig, den går bara på namnet, och den hittar dem inte lika säkert.',
	},
	'tags.suggest.fetch': {
		en: 'It is downloaded the first time: {size}.',
		sv: 'Den laddas ner första gången: {size}.',
	},
	'tags.suggest.fetching': { en: 'Downloading the model', sv: 'Laddar ner modellen' },
	'tags.suggest.looking': { en: 'Looking for names …', sv: 'Letar efter namn …' },
	'tags.suggest.away': {
		en: 'The model could not be downloaded. Check that the computer is online, and try again: what has come already is kept.',
		sv: 'Modellen gick inte att hämta. Kontrollera att datorn är uppkopplad och försök igen: det som redan har kommit finns kvar.',
	},
	'tags.suggest.broken': {
		en: 'The model is on this computer but could not run. It may be short of memory: close other tabs or programs, and try again.',
		sv: 'Modellen finns på datorn men gick inte att köra. Det kan vara ont om minne: stäng andra flikar eller program och försök igen.',
	},
	'tags.suggest.nothing': {
		en: 'The model found none of these on this page.',
		sv: 'Modellen hittade inget av detta på den här sidan.',
	},
	'tags.suggest.none': {
		en: 'The model has no more suggestions for this page.',
		sv: 'Modellen har inga fler förslag på den här sidan.',
	},
	'tags.suggest.one': { en: '{n} suggestion', sv: '{n} förslag' },
	'tags.suggest.many': { en: '{n} suggestions', sv: '{n} förslag' },
	'tags.suggest.begin': { en: 'Go through them', sv: 'Gå igenom dem' },
	'tags.suggest.all': { en: 'Accept all', sv: 'Godta alla' },
	'gallery.tags.how': {
		en: 'Have people, places and dates found on many pages at once',
		sv: 'Låt modellen hitta personer, platser och datum på många sidor på en gång',
	},
	'tags.suggest.pages.one': {
		en: 'Suggest tags on {n} page',
		sv: 'Föreslå taggar på {n} sida',
	},
	'tags.suggest.pages.many': {
		en: 'Suggest tags on {n} pages',
		sv: 'Föreslå taggar på {n} sidor',
	},
	'tags.suggest.pages.how': {
		en: 'A small model looks for these in the text that has been read. It runs on this computer.',
		sv: 'En liten modell letar efter dem i den lästa texten. Den körs på den här datorn.',
	},
	'tags.suggest.pages.picked': {
		en: 'Only on the pages that you have selected.',
		sv: 'Bara på sidorna som du har valt.',
	},
	'tags.suggest.pages.unread': {
		en: 'Read the pages first: tags are looked for in their text.',
		sv: 'Läs sidorna först: taggarna letas upp i texten.',
	},
	'tags.suggest.pages.done': {
		en: 'Every page is looked through.',
		sv: 'Alla sidor är genomsökta.',
	},
	'tags.suggest.left': { en: '{n} left', sv: '{n} kvar' },
	'tags.suggest.pages.at': {
		en: 'Page {n} of {total}',
		sv: 'Sida {n} av {total}',
	},
	'tags.suggest.pages.left': { en: '{suggestions} on {pages}', sv: '{suggestions} på {pages}' },
	'tags.suggest.pages.all.how': {
		en: 'Tags everything on these pages as it is suggested, mistakes too. Undo takes it back in one step.',
		sv: 'Taggar allt på sidorna som det föreslås, även det som är fel. Ångra tar tillbaka det i ett steg.',
	},
	'tags.suggest.next': { en: 'Go on to page {n}', sv: 'Fortsätt till sida {n}' },
	'tags.suggest.next.left': {
		en: 'Left in the volume: {suggestions} on {pages}',
		sv: 'Kvar i volymen: {suggestions} på {pages}',
	},
	'tags.done.none': { en: 'Nothing was tagged', sv: 'Inget taggades' },
	'tags.done.made': { en: 'Tagged in {places} on {pages}', sv: 'Taggat: {places} på {pages}' },
	'tags.done.redo': {
		en: 'Tagged again in {places} on {pages}',
		sv: 'Taggat igen: {places} på {pages}',
	},
	'tags.left.made.one': {
		en: '{n} suggestion was left: its page is being read.',
		sv: '{n} förslag lämnades: sidan håller på att läsas.',
	},
	'tags.left.made.many': {
		en: '{n} suggestions were left: their pages are being read.',
		sv: '{n} förslag lämnades: deras sidor håller på att läsas.',
	},
	'tags.suggest.yes': { en: 'Yes, {kind}', sv: 'Ja, {kind}' },
	'tags.suggest.no': { en: 'No tag', sv: 'Ingen tagg' },
	'tags.at.page': { en: 'page {n}', sv: 'sida {n}' },
	'tags.at.line': { en: 'page {n}, line {line}', sv: 'sida {n}, rad {line}' },
	'tags.column.kind': { en: 'Kind', sv: 'Typ' },
	'tags.column.name': { en: 'Name', sv: 'Namn' },
	'tags.column.page': { en: 'Page', sv: 'Sida' },
	'tags.column.line': { en: 'Line', sv: 'Rad' },

	'text.copy': { en: 'Copy all the text', sv: 'Kopiera all text' },
	'text.none': { en: 'The page is not read', sv: 'Sidan är inte läst' },
	'text.none.how': {
		en: 'Read the whole page. Or draw a frame round a part of it (R), to have it read or to write it yourself.',
		sv: 'Läs hela sidan. Eller rita en ram runt en del av den (R), för att få den läst eller skriva själv.',
	},
	'text.cover': { en: 'A cover or a card', sv: 'Ett omslag eller ett kort' },
	'text.empty': { en: 'Nothing is written here', sv: 'Här står ingenting' },
	'text.cover.how': {
		en: 'It is left out when the volume is read. You can still read it by itself.',
		sv: 'Den hoppas över när volymen läses. Det går ändå att läsa den för sig.',
	},
	'guesses.one': {
		en: '1 line was left out: the model had only guessed it',
		sv: '1 rad utelämnades: modellen hade bara gissat den',
	},
	'guesses.many': {
		en: '{n} lines were left out: the model had only guessed them',
		sv: '{n} rader utelämnades: modellen hade bara gissat dem',
	},
	'guesses.about': {
		en: 'That is common on an empty page or form. If there is writing there, draw a frame round it (R).',
		sv: 'Det är vanligt på en tom sida eller blankett. Om det finns skrift där, rita en ram runt den (R).',
	},
	'text.nothing': { en: 'No text was found', sv: 'Ingen text hittades' },
	'text.nothing.how': {
		en: 'If there is writing on the page, draw a frame round it (R), or let another model read it.',
		sv: 'Om det finns skrift på sidan, rita en ram runt den (R), eller låt en annan modell läsa den.',
	},
	'text.reading.how': {
		en: 'Its text appears here as it is written.',
		sv: 'Texten visas här medan den skrivs.',
	},
	'text.reading.in': {
		en: 'In about {time} its text begins to appear here.',
		sv: 'Om cirka {time} börjar texten visas här.',
	},
	'text.waiting': { en: 'The page is waiting to be read', sv: 'Sidan väntar på att läsas' },
	'text.notFound': { en: '“{query}” is not on this page', sv: '”{query}” finns inte på sidan' },
	'text.notLike': {
		en: 'Nothing like “{query}” is on this page',
		sv: 'Inget som liknar ”{query}” finns på sidan',
	},
	'text.find.next': { en: 'The next one', sv: 'Nästa' },
	'text.find.before': { en: 'The one before', sv: 'Föregående' },
	'text.certainty.missing': { en: 'Confidence not known', sv: 'Konfidens inte känd' },
	'text.places.missing': { en: 'Place not known', sv: 'Plats inte känd' },
	'text.places.about': {
		en: 'The file does not say where on the page the text stands. Read the page too, and then use this text again: it gets its places from what was read.',
		sv: 'Filen säger inte var på sidan texten står. Läs sidan också och använd sedan den här texten igen: den får sina platser från det som lästes.',
	},

	// The page's texts, one after another, and two of them beside each other
	versions: { en: 'Versions of the text', sv: 'Versioner av texten' },
	'versions.what': {
		en: 'Versions of the text: compare two, or go back to one',
		sv: 'Versioner av texten: jämför två, eller gå tillbaka till en',
	},
	'versions.one': { en: 'Version', sv: 'Version' },
	'versions.how': {
		en: 'When the page is read again, this text is kept here.',
		sv: 'När sidan läses igen sparas den här texten här.',
	},
	'version.kept': { en: 'The former text is kept', sv: 'Den förra texten finns kvar' },
	'version.current': { en: 'On the page', sv: 'På sidan' },
	'version.read': { en: 'As it was read', sv: 'Som den lästes' },
	'version.byHand': { en: 'Written by hand', sv: 'Skriven för hand' },
	'version.pdf': { en: '{name} (the PDF’s own text)', sv: '{name} (PDF-filens egen text)' },
	'version.archive': { en: 'Riksarkivet’s text', sv: 'Riksarkivets text' },
	'version.unknown': { en: 'Model not known', sv: 'Okänd modell' },
	'version.compare': { en: 'Compare', sv: 'Jämför' },
	'version.compare.read': {
		en: 'What you have corrected beside what the model had read',
		sv: 'Det du har rättat bredvid det som modellen läste',
	},
	'version.seen.one': { en: '{n} checked', sv: '{n} granskad' },
	'version.seen.many': { en: '{n} checked', sv: '{n} granskade' },
	'version.use': { en: 'Use', sv: 'Använd' },
	'version.use.what': {
		en: 'Have this text on the page. The one that is there now is kept in this list.',
		sv: 'Sätt den här texten på sidan. Den som står där nu sparas i listan.',
	},
	'version.used': {
		en: 'The text from {name} is on the page',
		sv: 'Texten från {name} står på sidan',
	},
	'version.remove': { en: 'Remove this version', sv: 'Ta bort den här versionen' },
	'version.removed': {
		en: 'The text from {name} is removed',
		sv: 'Texten från {name} är borttagen',
	},
	'version.gone': {
		en: 'The text from {name} could not be opened',
		sv: 'Texten från {name} gick inte att öppna',
	},
	compare: { en: 'Comparison', sv: 'Jämförelse' },
	'compare.about': {
		en: 'This text beside another version of it: from another model, imported, or as it was read before you corrected it.',
		sv: 'Den här texten bredvid en annan version: från en annan modell, importerad, eller som den lästes innan du rättade den.',
	},
	'compare.end': { en: 'Stop comparing', sv: 'Sluta jämföra' },
	'compare.with': { en: 'Compare with', sv: 'Jämför med' },
	'compare.left': { en: 'The text at the left', sv: 'Texten till vänster' },
	'compare.none': {
		en: 'There is no other text of this page to compare with',
		sv: 'Det finns ingen annan text av den här sidan att jämföra med',
	},
	'compare.how': {
		en: 'Let another model read the page as well, or import a transcription. The two texts stand beside each other here then.',
		sv: 'Låt en annan modell läsa sidan också, eller importera en transkription. Sedan står de två texterna bredvid varandra här.',
	},
	'compare.coming': {
		en: 'The two texts stand beside each other here when it is read.',
		sv: 'De två texterna står bredvid varandra här när den är läst.',
	},
	'compare.share': { en: '{share} of the characters', sv: '{share} av tecknen' },
	'compare.share.about': {
		en: '{letters} of the characters and {words} of the words are not the same in the two texts',
		sv: '{letters} av tecknen och {words} av orden är inte desamma i de två texterna',
	},
	'compare.lines.one': {
		en: '{n} of {total} lines differs',
		sv: '{n} av {total} rader olik',
	},
	'compare.lines.many': {
		en: '{n} of {total} lines differ',
		sv: '{n} av {total} rader olika',
	},
	'compare.few.one': { en: '{n} differs', sv: '{n} olik' },
	'compare.few.many': { en: '{n} differ', sv: '{n} olika' },
	'compare.corrected.one': { en: '{n} corrected', sv: '{n} rättad' },
	'compare.corrected.many': { en: '{n} corrected', sv: '{n} rättade' },
	'compare.same': { en: 'The two texts are the same', sv: 'De två texterna är lika' },
	'compare.moved': { en: 'The same lines in another order', sv: 'Samma rader i en annan ordning' },
	'compare.all': { en: 'Show all lines', sv: 'Visa alla rader' },
	'compare.only': { en: 'Only what differs', sv: 'Bara det som skiljer sig' },
	'compare.fold.one': { en: '{n} line the same', sv: '{n} rad lika' },
	'compare.fold.many': { en: '{n} lines the same', sv: '{n} rader lika' },
	'compare.next': { en: 'The next difference', sv: 'Nästa skillnad' },
	'compare.before': { en: 'The difference before', sv: 'Föregående skillnad' },
	'compare.line': { en: 'Line', sv: 'Rad' },
	'compare.take': { en: 'Use this line', sv: 'Använd den här raden' },
	'compare.use': { en: 'Use this text', sv: 'Använd texten' },
	'compare.missing': { en: 'Not in this text', sv: 'Finns inte i den här texten' },
	'compare.full': { en: 'Compare on the full screen', sv: 'Jämför i helskärm' },
	'compare.full.leave': { en: 'Leave full screen', sv: 'Lämna helskärm' },
	'compare.map': { en: 'Where they differ', sv: 'Var de skiljer sig' },
	'compare.map.width': { en: 'Width of the map', sv: 'Kartans bredd' },
	'compare.map.height': { en: 'Height of the map', sv: 'Kartans höjd' },
	'compare.map.show': { en: 'Show the map', sv: 'Visa kartan' },

	// How much of what was read of a volume is wrong
	accuracy: { en: 'Compare readings', sv: 'Jämför läsningar' },
	'accuracy.truth': { en: 'Ground truth', sv: 'Ground truth' },
	'accuracy.what.files': {
		en: 'How much each model got wrong. The transcriptions that you imported are taken as right.',
		sv: 'Hur mycket varje modell läste fel. Transkriptionerna som du har importerat räknas som rätt.',
	},
	'accuracy.what.checked': {
		en: 'How much each model got wrong. The pages that you have checked are taken as right.',
		sv: 'Hur mycket varje modell läste fel. Sidorna som du har granskat räknas som rätt.',
	},
	'accuracy.what.apart': {
		en: 'Without ground truth this shows how far the readings differ, not which of them is wrong.',
		sv: 'Utan ground truth visar det här hur mycket läsningarna skiljer sig åt, inte vilken av dem som är fel.',
	},
	'accuracy.what.how': {
		en: 'To find that out, import transcriptions or check pages yourself.',
		sv: 'För att ta reda på det kan du importera transkriptioner eller granska sidor själv.',
	},
	'accuracy.without': { en: 'None, compare with {name}', sv: 'Ingen, jämför med {name}' },
	'accuracy.files': { en: 'Imported transcriptions', sv: 'Importerade transkriptioner' },
	'accuracy.pdf': { en: 'The PDF’s own text', sv: 'PDF-filens egen text' },
	'accuracy.checked': { en: 'Pages you have checked', sv: 'Sidor som du har granskat' },
	'accuracy.before.one': { en: '{name} (earlier reading)', sv: '{name} (tidigare läsning)' },
	'accuracy.before.many': {
		en: '{name} ({n} readings earlier)',
		sv: '{name} ({n} läsningar tidigare)',
	},
	'accuracy.page': { en: 'Page', sv: 'Sida' },
	'accuracy.letters': { en: 'Wrong characters', sv: 'Fel tecken' },
	'accuracy.letters.apart': { en: 'Characters that differ', sv: 'Tecken som skiljer sig' },
	'accuracy.letters.about': {
		en: 'How many characters are different, missing or extra, for every 100 characters of {text}. Capitals, accents and punctuation count. Also called CER.',
		sv: 'Hur många tecken som är annorlunda, saknas eller är för många, för varje 100 tecken i {text}. Versaler, accenter och skiljetecken räknas. Kallas också CER.',
	},
	'accuracy.words': { en: 'Wrong words', sv: 'Fel ord' },
	'accuracy.words.apart': { en: 'Words that differ', sv: 'Ord som skiljer sig' },
	'accuracy.words.about': {
		en: 'The same for every 100 words. One wrong character makes the whole word wrong. Also called WER.',
		sv: 'Detsamma för varje 100 ord. Ett enda fel tecken gör hela ordet fel. Kallas också WER.',
	},
	'accuracy.of.truth': { en: 'the ground truth', sv: 'ground truth' },
	'accuracy.of.other': { en: 'the other text', sv: 'den andra texten' },
	'accuracy.each': { en: 'All pages that each has read', sv: 'Alla sidor som var och en har läst' },
	'accuracy.pages': { en: 'Wrong characters on each page', sv: 'Fel tecken på varje sida' },
	'accuracy.pages.apart': {
		en: 'Characters that differ on each page',
		sv: 'Tecken som skiljer sig på varje sida',
	},
	'accuracy.left.one': {
		en: '{n} page is left out: only a part of it was read.',
		sv: '{n} sida är inte med: bara en del av den lästes.',
	},
	'accuracy.left.many': {
		en: '{n} pages are left out: only a part of them was read.',
		sv: '{n} sidor är inte med: bara en del av dem lästes.',
	},
	'accuracy.common.one': {
		en: 'The page that {who} have read',
		sv: 'Den sida som {who} har läst',
	},
	'accuracy.common.many': {
		en: 'The {n} pages that {who} have read',
		sv: 'De {n} sidor som {who} har läst',
	},
	'accuracy.common.all': { en: 'all', sv: 'alla' },
	'accuracy.order': {
		en: 'Count lines in another order as wrong',
		sv: 'Räkna rader i annan ordning som fel',
	},
	'accuracy.none': { en: 'Nothing to compare yet', sv: 'Inget att jämföra än' },
	'accuracy.none.how': {
		en: 'To see how much a model got wrong, import transcriptions of these pages, or check some of them yourself. To see how far two models differ, read the volume again with another one.',
		sv: 'För att se hur mycket en modell läste fel, importera transkriptioner av sidorna eller granska några av dem själv. För att se hur mycket två modeller skiljer sig åt, läs volymen igen med en annan.',
	},
	'accuracy.working': { en: 'Comparing the pages', sv: 'Jämför sidorna' },
	'accuracy.beside': {
		en: '{name}: {share}. Show it beside {other}',
		sv: '{name}: {share}. Visa den bredvid {other}',
	},
	'accuracy.save': { en: 'Save as CSV', sv: 'Spara som CSV' },
	filter: { en: 'Filter', sv: 'Filter' },
	'filter.clear': { en: 'Show all', sv: 'Visa allt' },
	'filter.any': { en: 'all', sv: 'alla' },
	'filter.lower': { en: 'lower limit', sv: 'nedre gräns' },
	'filter.upper': { en: 'upper limit', sv: 'övre gräns' },
	'filter.years': { en: 'Years', sv: 'År' },
	'filter.years.about': {
		en: 'The years that the archive or library gives for a volume. A volume without a year is left out once you choose some.',
		sv: 'Åren som arkivet eller biblioteket anger för en volym. En volym utan årtal lämnas utanför så snart du väljer några.',
	},
	'filter.years.from': { en: 'from {from}', sv: 'från {from}' },
	'filter.years.to': { en: 'to {to}', sv: 'till {to}' },
	'filter.line.certainty': { en: 'Confidence per line', sv: 'Konfidens per rad' },
	'filter.line.certainty.about': {
		en: 'How sure the model was of the words in a line, on average. That is its own opinion, not a measured error rate.',
		sv: 'Hur säker modellen var på orden i en rad, i genomsnitt. Det är dess egen uppfattning, inte en uppmätt felfrekvens.',
	},
	'filter.page.certainty': { en: 'Confidence per page', sv: 'Konfidens per sida' },
	'filter.page.certainty.about': {
		en: 'How sure the model was of the words on a page, on average. That is its own opinion, not a measured error rate.',
		sv: 'Hur säker modellen var på orden på en sida, i genomsnitt. Det är dess egen uppfattning, inte en uppmätt felfrekvens.',
	},
	'filter.certainty.from': { en: 'from {from} %', sv: 'från {from} %' },
	'filter.certainty.under': { en: 'under {to} %', sv: 'under {to} %' },
	'filter.certainty.between': { en: '{from}–{to} %', sv: '{from}–{to} %' },
	'filter.certainty.notSent': {
		en: 'It did not come with the text: not every server or file gives it',
		sv: 'Den följde inte med texten: alla servrar och filer anger den inte',
	},
	'filter.certainty.unread': { en: 'Nothing is read yet', sv: 'Inget är läst än' },
	'filter.line.length': { en: 'Length per line', sv: 'Längd per rad' },
	'filter.page.length': { en: 'Length per page', sv: 'Längd per sida' },
	'filter.page.unsure': { en: 'Unsure lines', sv: 'Osäkra rader' },
	'filter.unsure.from': { en: 'from {from} lines', sv: 'från {from} rader' },
	'filter.unsure.under': { en: 'under {to} lines', sv: 'under {to} rader' },
	'filter.unsure.between': { en: '{from}–{to} lines', sv: '{from}–{to} rader' },
	'filter.page.regions': { en: 'Regions per page', sv: 'Regioner per sida' },
	'filter.regions.from': { en: 'from {from} regions', sv: 'från {from} regioner' },
	'filter.regions.under': { en: 'under {to} regions', sv: 'under {to} regioner' },
	'filter.regions.between': { en: '{from}–{to} regions', sv: '{from}–{to} regioner' },
	sort: { en: 'Sort', sv: 'Sortera' },
	'sort.pages': { en: 'The order of the pages', sv: 'Sidornas ordning' },
	'sort.lines': { en: 'Sort the lines', sv: 'Sortera raderna' },
	'sort.way': { en: 'Which come first', sv: 'Vilka som kommer först' },
	'sort.lowest': { en: 'Lowest first', sv: 'Lägst först' },
	'sort.highest': { en: 'Highest first', sv: 'Högst först' },
	'sort.first': { en: 'First page first', sv: 'Första sidan först' },
	'sort.last': { en: 'Last page first', sv: 'Sista sidan först' },
	'sort.page.number': { en: 'Page number', sv: 'Sidnummer' },
	'sort.page.certainty': { en: 'Confidence', sv: 'Konfidens' },
	'sort.page.unsure': { en: 'Unsure lines', sv: 'Osäkra rader' },
	'sort.page.length': { en: 'Text length', sv: 'Textlängd' },
	'sort.page.regions': { en: 'Number of regions', sv: 'Antal regioner' },
	'sort.page.notes': { en: 'Marginal notes', sv: 'Marginalanteckningar' },
	'sort.line': { en: 'Line', sv: 'Rad' },
	'sort.line.about': { en: 'Have the lines in reading order', sv: 'Visa raderna i läsordning' },
	'sort.certainty.up': {
		en: 'Have the least sure lines first in each region',
		sv: 'Visa de osäkraste raderna först i varje region',
	},
	'sort.certainty.down': {
		en: 'Have the surest lines first in each region',
		sv: 'Visa de säkraste raderna först i varje region',
	},
	'filter.length.from': { en: 'from {from} characters', sv: 'från {from} tecken' },
	'filter.length.under': { en: 'under {to} characters', sv: 'under {to} tecken' },
	'filter.length.between': { en: '{from}–{to} characters', sv: '{from}–{to} tecken' },
	kinds: { en: 'Regions', sv: 'Regioner' },
	lines: { en: 'Lines', sv: 'Rader' },
	'many.all': { en: 'all', sv: 'alla' },
	'many.every': { en: 'All', sv: 'Alla' },
	'many.none': { en: 'nothing', sv: 'inget' },
	'many.said': { en: '{label}: {said}', sv: '{label}: {said}' },
	'text.only.kinds': {
		en: 'Show only regions of these kinds',
		sv: 'Visa bara regioner av dessa typer',
	},
	'text.only.states': { en: 'Show only these lines', sv: 'Visa bara dessa rader' },
	'text.only.unsure': { en: 'Unsure', sv: 'Osäkert' },
	'text.only.unsure.what': {
		en: 'Only lines with words that the model was unsure of',
		sv: 'Bara rader med ord som modellen var osäker på',
	},
	'text.only.corrected': { en: 'Corrected', sv: 'Rättat' },
	'text.only.corrected.what': {
		en: 'Only lines that you have corrected',
		sv: 'Bara rader som du har rättat',
	},
	'text.only.checked': { en: 'Checked', sv: 'Granskat' },
	'text.only.unread': { en: 'Not read', sv: 'Inte läst' },
	'text.only.unread.what': {
		en: 'Only lines that were found but not read',
		sv: 'Bara rader som hittades men inte lästes',
	},
	'text.only.none': {
		en: 'Nothing on this page matches the filter',
		sv: 'Inget på sidan stämmer med filtret',
	},
	'regions.one': { en: '{n} region', sv: '{n} region' },
	'regions.many': { en: '{n} regions', sv: '{n} regioner' },
	'lines.one': { en: '{n} line', sv: '{n} rad' },
	'lines.many': { en: '{n} lines', sv: '{n} rader' },
	'lines.unsure.one': { en: '{n} unsure line', sv: '{n} osäker rad' },
	'lines.unsure.many': { en: '{n} unsure lines', sv: '{n} osäkra rader' },
	'characters.one': { en: '{n} character', sv: '{n} tecken' },
	'characters.many': { en: '{n} characters', sv: '{n} tecken' },
	'notes.one': { en: '{n} marginal note', sv: '{n} marginalanteckning' },
	'notes.many': { en: '{n} marginal notes', sv: '{n} marginalanteckningar' },
	'lines.some': { en: '{n} of {total} lines', sv: '{n} av {total} rader' },
	'lines.seen.one': {
		en: '{n} line corrected, checked or tagged',
		sv: '{n} rad rättad, granskad eller taggad',
	},
	'lines.seen.many': {
		en: '{n} lines corrected, checked or tagged',
		sv: '{n} rader rättade, granskade eller taggade',
	},
	'line.is.sure': { en: '{n} % sure', sv: '{n} % säker' },
	'line.is.unsure': { en: 'marked as unsure', sv: 'markerad som osäker' },
	'is.corrected': { en: 'corrected', sv: 'rättad' },
	'is.checked': { en: 'checked', sv: 'granskad' },
	'line.is.number': { en: 'line {n}', sv: 'rad {n}' },
	'line.copy': { en: 'Copy the line', sv: 'Kopiera raden' },
	'line.edit': { en: 'Correct the line', sv: 'Rätta raden' },
	'line.picture': { en: 'The line on the page', sv: 'Raden på sidan' },
	'cell.picture': { en: 'The cell on the page', sv: 'Cellen på sidan' },
	'line.next': { en: 'next line', sv: 'nästa rad' },
	'line.name': { en: 'Line {n}', sv: 'Rad {n}' },
	'line.again': { en: 'Read this line again', sv: 'Läs den här raden igen' },
	'line.new': { en: 'Start a new line here', sv: 'Börja en ny rad här' },
	'line.new.short': { en: 'New line', sv: 'Ny rad' },
	'line.new.about': {
		en: 'What stands after the cursor goes along. At the end of a line you write one that is missing.',
		sv: 'Det som står efter markören följer med. I slutet av en rad skriver du en som saknas.',
	},
	'line.join': { en: 'Join with the line above', sv: 'Slå ihop med raden ovanför' },
	'line.join.short': { en: 'Join with above', sv: 'Slå ihop uppåt' },
	'line.join.about': {
		en: 'For one line on the page that became two in the text.',
		sv: 'För en rad på sidan som blev två i texten.',
	},
	'line.write': { en: 'Write a line', sv: 'Skriv en rad' },
	'line.remove': { en: 'Remove this line', sv: 'Ta bort den här raden' },
	'line.removed': { en: 'Line {n} is removed', sv: 'Rad {n} är borttagen' },
	'line.moved': { en: 'It is line {n} now', sv: 'Den är rad {n} nu' },
	'line.check': { en: 'Right as it is', sv: 'Stämmer som den är' },
	'page.check': { en: 'Mark the page as checked', sv: 'Markera sidan som granskad' },
	'page.check.about': {
		en: 'You have gone through the page, and every line is right as it stands now. It can then be ground truth when you compare readings.',
		sv: 'Du har gått igenom sidan, och varje rad stämmer som den står nu. Den kan då vara ground truth när du jämför läsningar.',
	},
	'page.checked': { en: 'Page {n} is marked as checked', sv: 'Sida {n} är markerad som granskad' },
	'page.isChecked': { en: 'You have checked this page', sv: 'Du har granskat sidan' },
	'unsure.none': {
		en: 'No unsure line is left on this page',
		sv: 'Ingen osäker rad är kvar på sidan',
	},
	'unsure.none.volume': {
		en: 'No unsure line is left in this volume',
		sv: 'Ingen osäker rad är kvar i volymen',
	},
	/** Below one of these: `page` is the number of the next page that has unsure lines. */
	'unsure.next.one': {
		en: 'Press {key} again to go on to page {page}, where {n} line is unsure.',
		sv: 'Tryck på {key} igen för att gå vidare till sida {page}, där {n} rad är osäker.',
	},
	'unsure.next.many': {
		en: 'Press {key} again to go on to page {page}, where {n} lines are unsure.',
		sv: 'Tryck på {key} igen för att gå vidare till sida {page}, där {n} rader är osäkra.',
	},
	'unsure.hidden': {
		en: 'The filter hides unsure lines on other pages.',
		sv: 'Filtret döljer osäkra rader på andra sidor.',
	},
	'unsure.unread.one': {
		en: '{n} page is not read yet, so there can be more.',
		sv: '{n} sida är inte läst än, så det kan finnas fler.',
	},
	'unsure.unread.many': {
		en: '{n} pages are not read yet, so there can be more.',
		sv: '{n} sidor är inte lästa än, så det kan finnas fler.',
	},
	'unsure.none.shown': {
		en: 'None of the lines shown is unsure',
		sv: 'Ingen av raderna som visas är osäker',
	},
	'unsure.unknown': {
		en: 'The model or the file that this text comes from does not say how sure each line is',
		sv: 'Modellen eller filen som texten kommer från säger inte hur säker varje rad är',
	},
	'line.revert': {
		en: 'Back to what was read: {text}',
		sv: 'Tillbaka till det som lästes: {text}',
	},
	'line.corrected': { en: 'You corrected this line', sv: 'Du har rättat raden' },
	'line.taken': {
		en: 'You took this line from another text: {name}',
		sv: 'Du har tagit raden från en annan text: {name}',
	},
	'line.checked': { en: 'You found this line right', sv: 'Du har sett att raden stämmer' },
	'line.partly': {
		en: 'You replaced a word of this line. The others are still in doubt.',
		sv: 'Du har ersatt ett ord på raden. De andra är fortfarande osäkra.',
	},
	'row.partly': {
		en: 'You corrected a part of this row. Other cells of it are still in doubt.',
		sv: 'Du har rättat en del av raden. Andra celler i den är fortfarande osäkra.',
	},
	'line.empty': { en: 'Empty', sv: 'Tom' },
	'line.unread': { en: 'Not read', sv: 'Inte läst' },
	'line.failed': { en: 'This line could not be read', sv: 'Raden kunde inte läsas' },
	'word.sure': { en: 'The model was {n} % sure', sv: 'Modellen var {n} % säker' },
	'word.unsure.one': { en: 'Go to the unsure word', sv: 'Gå till det osäkra ordet' },
	'word.unsure.many': { en: 'Go to the {n} unsure words', sv: 'Gå till de {n} osäkra orden' },
	'word.others': { en: 'Unsure word, choose:', sv: 'Osäkert ord, välj:' },
	'word.others.next': { en: 'next', sv: 'nästa' },
	'word.others.about': {
		en: 'The model hesitated between these words. The first is what it wrote, then the likeliest. Compare with the handwriting.',
		sv: 'Modellen tvekade mellan de här orden. Först det som den skrev, sedan det troligaste. Jämför med handstilen.',
	},
	'word.others.key': {
		en: 'To the unsure word, then the next one to choose from',
		sv: 'Till det osäkra ordet, sedan nästa att välja på',
	},
	'word.maybe': {
		en: 'It may be {words}: double-click to choose.',
		sv: 'Det kan vara {words}: dubbelklicka för att välja.',
	},
	'cell.is': { en: 'Column {n} of {total}', sv: 'Kolumn {n} av {total}' },
	'cell.empty': { en: 'empty', sv: 'tom' },
	'cell.next': { en: 'next cell', sv: 'nästa cell' },
	'cells.pasted.one': { en: '{n} cell pasted', sv: '{n} cell inklistrad' },
	'cells.pasted.many': { en: '{n} cells pasted', sv: '{n} celler inklistrade' },
	'cells.pasted.more': {
		en: 'They did not fit, so the table has grown by {what}.',
		sv: 'De fick inte plats, så tabellen har vuxit med {what}.',
	},
	'cells.emptied.one': { en: '{n} cell emptied', sv: '{n} cell tömd' },
	'cells.emptied.many': { en: '{n} cells emptied', sv: '{n} celler tömda' },
	'cells.chosen': {
		en: '{n} cells chosen: {rows}, {columns}',
		sv: '{n} celler valda: {rows}, {columns}',
	},
	'cells.later': {
		en: 'The page is being read. Several cells can be changed at once when that is done.',
		sv: 'Sidan läses just nu. Flera celler kan ändras på en gång när det är klart.',
	},
	'row.edit': { en: 'Correct the row', sv: 'Rätta raden' },
	// A table with the window to itself
	'table.enlarge': { en: 'Enlarge', sv: 'Förstora' },
	'table.enlarge.this': { en: 'Enlarge the table', sv: 'Förstora tabellen' },
	'table.enlarge.about': {
		en: 'The whole table, with its page beside it. There it is corrected cell by cell.',
		sv: 'Hela tabellen, med sin sida bredvid. Där rättas den cell för cell.',
	},
	'table.check': { en: 'Check the table', sv: 'Kontrollera tabellen' },
	'table.doubt': {
		en: 'The rows have between {least} and {most} cells. The model may have lost its place, so cells can stand in the wrong column.',
		sv: 'Raderna har mellan {least} och {most} celler. Modellen kan ha tappat bort sig, så celler kan stå i fel kolumn.',
	},
	'table.check.about': {
		en: 'Open the table to compare it with the page.',
		sv: 'Öppna tabellen och jämför den med sidan.',
	},
	'table.odd.one': { en: '{n} row differs', sv: '{n} rad avviker' },
	'table.odd.many': { en: '{n} rows differ', sv: '{n} rader avviker' },
	'table.odd.about': {
		en: 'Most rows have {usual} cells, these have more or fewer. The model may have left out a cell there, or lost its place.',
		sv: 'De flesta rader har {usual} celler, de här har fler eller färre. Modellen kan ha hoppat över en cell där, eller tappat bort sig.',
	},
	'table.odd.next': { en: 'The next row that differs', sv: 'Nästa rad som avviker' },
	'table.odd.before': { en: 'The row before that differs', sv: 'Föregående rad som avviker' },
	'table.row.odd': {
		en: '{n} cells, where most rows have {usual}.',
		sv: '{n} celler, där de flesta rader har {usual}.',
	},
	'table.row.odd.among': {
		en: '{n} cells. The rows of this table have between {least} and {most}.',
		sv: '{n} celler. Raderna i den här tabellen har mellan {least} och {most}.',
	},
	'table.leave': { en: 'Back to the page', sv: 'Tillbaka till sidan' },
	'table.tools': { en: 'Table tools', sv: 'Tabellens verktyg' },
	'table.rows.one': { en: '{n} row', sv: '{n} rad' },
	'table.rows.many': { en: '{n} rows', sv: '{n} rader' },
	'table.columns.one': { en: '{n} column', sv: '{n} kolumn' },
	'table.columns.many': { en: '{n} columns', sv: '{n} kolumner' },
	'table.row': { en: 'Row {n}', sv: 'Rad {n}' },
	'table.column': { en: 'Column {n}', sv: 'Kolumn {n}' },
	'table.change': { en: 'Rows and columns', sv: 'Rader och kolumner' },
	'table.change.about': {
		en: 'Move, insert and remove cells, rows and columns. The same menu opens with a right click on a cell.',
		sv: 'Flytta, infoga och ta bort celler, rader och kolumner. Samma meny öppnas med ett högerklick på en cell.',
	},
	'table.move.right': {
		en: 'Move the rest of the row right',
		sv: 'Flytta resten av raden åt höger',
	},
	'table.move.right.about': {
		en: 'From the chosen cell on. For a row in which the model left out a cell.',
		sv: 'Från och med den valda cellen. För en rad där modellen har hoppat över en cell.',
	},
	'table.move.left': {
		en: 'Move the rest of the row left',
		sv: 'Flytta resten av raden åt vänster',
	},
	'table.move.left.about': {
		en: 'From the chosen cell on, over the empty cell before it.',
		sv: 'Från och med den valda cellen, över den tomma cellen före den.',
	},
	'table.cell.remove': { en: 'Remove the cell', sv: 'Ta bort cellen' },
	'table.row.cut': { en: 'Remove the rest of the row', sv: 'Ta bort resten av raden' },
	'table.row.wasCut': { en: 'The rest of row {n} was removed', sv: 'Resten av rad {n} togs bort' },
	'table.row.right': {
		en: 'The row is right, on to the next in doubt',
		sv: 'Raden stämmer, vidare till nästa osäkra',
	},
	'table.row.right.about': {
		en: 'In doubt are rows that the model was unsure of, and rows with more or fewer cells than the others.',
		sv: 'Osäkra är rader som modellen var osäker på, och rader med fler eller färre celler än de andra.',
	},
	'table.row.above': { en: 'Insert a row above', sv: 'Infoga en rad ovanför' },
	'table.row.below': { en: 'Insert a row below', sv: 'Infoga en rad nedanför' },
	'table.row.split': { en: 'Start a new row here', sv: 'Börja en ny rad här' },
	'table.row.join': { en: 'Join with the row above', sv: 'Slå ihop med raden ovanför' },
	'table.row.remove': { en: 'Remove the row', sv: 'Ta bort raden' },
	'table.row.removed': { en: 'Row {n} was removed', sv: 'Rad {n} togs bort' },
	'table.column.before': { en: 'Insert a column before', sv: 'Infoga en kolumn före' },
	'table.column.after': { en: 'Insert a column after', sv: 'Infoga en kolumn efter' },
	'table.column.remove': { en: 'Remove the column', sv: 'Ta bort kolumnen' },
	'table.column.removed': { en: 'Column {n} was removed', sv: 'Kolumn {n} togs bort' },
	'table.columns.empty': { en: 'Remove empty columns', sv: 'Ta bort tomma kolumner' },
	'table.columns.cleared.one': {
		en: '{n} empty column was removed',
		sv: '{n} tom kolumn togs bort',
	},
	'table.columns.cleared.many': {
		en: '{n} empty columns were removed',
		sv: '{n} tomma kolumner togs bort',
	},
	'table.search': { en: 'Search the table', sv: 'Sök i tabellen' },
	'table.before': { en: 'The table before', sv: 'Föregående tabell' },
	'table.next': { en: 'The next table', sv: 'Nästa tabell' },
	'table.export': { en: 'Export the table', sv: 'Exportera tabellen' },
	'table.copy': { en: 'Copy the table', sv: 'Kopiera tabellen' },
	'table.save': { en: 'Save the table as CSV', sv: 'Spara tabellen som CSV' },
	'table.again': { en: 'Read the table again', sv: 'Läs tabellen igen' },
	'table.again.about': {
		en: 'By itself, with the model that is chosen at the top. Undo brings the former text back.',
		sv: 'För sig, med den modell som är vald högst upp. Ångra tar tillbaka den tidigare texten.',
	},
	'table.none': { en: 'No table on this page', sv: 'Ingen tabell på den här sidan' },
	'table.none.yet': {
		en: 'The reading is under way. No table has come yet.',
		sv: 'Läsningen pågår. Ingen tabell har kommit än.',
	},
	'line.sure': {
		en: 'The model was {n} % sure of this line. That is its own opinion, not a measured error rate.',
		sv: 'Modellen var {n} % säker på raden. Det är dess egen uppfattning, inte en uppmätt felfrekvens.',
	},
	'line.sure.check': {
		en: 'The dot marks a line to check.',
		sv: 'Pricken märker en rad att granska.',
	},
	'group.name': { en: 'Region {n}', sv: 'Region {n}' },
	'block.removed': { en: '{name} is removed', sv: '{name} är borttagen' },
	'block.expand': { en: 'Open {name}', sv: 'Fäll ut {name}' },
	'block.collapse': { en: 'Fold {name}', sv: 'Fäll ihop {name}' },
	'block.menu': { en: 'More for {name}', sv: 'Mer för {name}' },
	'block.sure': { en: 'Found with {n} % confidence', sv: 'Hittad med {n} % konfidens' },
	'block.confidence': { en: 'confidence {n} %', sv: 'konfidens {n} %' },
	'block.certainty': {
		en: 'How sure the model was of the words in this region, on average, without the lines that you have corrected or checked. That is the model’s own opinion, not a measured error rate.',
		sv: 'Hur säker modellen var på orden i den här regionen, i genomsnitt, utan de rader som du har rättat eller granskat. Det är modellens egen uppfattning, inte en uppmätt felfrekvens.',
	},
	'block.checked': {
		en: 'You have corrected each line of this region, or found it right',
		sv: 'Du har rättat varje rad i regionen, eller sett att den stämmer',
	},
	'block.show': { en: 'Show on the page', sv: 'Visa på sidan' },
	'block.copy': { en: 'Copy the text', sv: 'Kopiera texten' },
	'block.copyBoth': { en: 'Copy the text and its picture', sv: 'Kopiera texten och dess bild' },
	'block.again': { en: 'Read this region again', sv: 'Läs den här regionen igen' },
	'block.asTable': { en: 'Read it as a table', sv: 'Läs den som en tabell' },
	'block.likeTable': {
		en: 'These lines stand beside each other in columns, as in a table. The model can read them once more and give rows and columns. Undo brings the lines back.',
		sv: 'De här raderna står bredvid varandra i kolumner, som i en tabell. Modellen kan läsa dem en gång till och ge rader och kolumner. Ångra tar tillbaka raderna.',
	},
	'table.lost': {
		en: '{n} of {of} words are missing in the table',
		sv: '{n} av {of} ord saknas i tabellen',
	},
	'table.lost.about': {
		en: 'The lines had them. Undo brings the lines back.',
		sv: 'Raderna hade dem. Ångra tar tillbaka raderna.',
	},
	'block.reshape': { en: 'Move or resize', sv: 'Flytta eller ändra storlek' },
	'block.rename': { en: 'Rename', sv: 'Byt namn' },
	'block.kind': { en: 'Kind of region', sv: 'Typ av region' },
	'order.start': { en: 'Put the regions in order', sv: 'Ordna regionerna' },
	'order.how': {
		en: 'Press them in reading order',
		sv: 'Tryck i den ordning de läses',
	},
	'order.byPlace': { en: 'Sort by place', sv: 'Sortera efter plats' },
	'order.byPlace.how': {
		en: 'Column by column, each from its top',
		sv: 'Kolumn för kolumn, uppifrån och ned',
	},
	'block.earlier': { en: 'Earlier in the text', sv: 'Tidigare i texten' },
	'block.later': { en: 'Later in the text', sv: 'Senare i texten' },
	'block.join': { en: 'Join with the region before', sv: 'Slå ihop med regionen före' },
	'block.moved': {
		en: '{name} is region {n} of {total} now',
		sv: '{name} är region {n} av {total} nu',
	},
	'block.remove': { en: 'Remove this region', sv: 'Ta bort den här regionen' },
	'box.move': { en: 'Move', sv: 'Flytta' },
	'box.move.how': {
		en: 'Drag it to move the box, or use the arrow keys. Drag an edge or a corner to resize it.',
		sv: 'Dra för att flytta rutan, eller använd piltangenterna. Dra i en kant eller ett hörn för att ändra storleken.',
	},
	'copy.done': { en: 'Copied', sv: 'Kopierat' },
	'file.saved': { en: 'Saved', sv: 'Sparat' },
	'file.show': { en: 'Show in folder', sv: 'Visa i mappen' },
	'file.notShown': {
		en: 'The file could not be shown in its folder',
		sv: 'Filen kunde inte visas i sin mapp',
	},
	'file.notSaved': { en: 'The file could not be saved', sv: 'Filen kunde inte sparas' },
	'copy.refused': {
		en: 'It could not be copied.',
		sv: 'Det gick inte att kopiera.',
	},

	// A volume's pages side by side
	'gallery.tools': { en: 'Tools for the pages', sv: 'Verktyg för sidorna' },
	'gallery.shows': { en: 'What is shown', sv: 'Det som visas' },
	'gallery.pages': { en: 'Pages', sv: 'Sidor' },
	'gallery.pictures': { en: 'Pictures', sv: 'Bilder' },
	'pictures.about': {
		en: 'Seals, stamps, photographs, maps and drawings, cut out of the pages.',
		sv: 'Sigill, stämplar, fotografier, kartor och teckningar, urklippta ur sidorna.',
	},
	'pictures.kinds': { en: 'Kinds', sv: 'Typer' },
	'pictures.suggest': { en: 'Suggest kinds', sv: 'Föreslå typer' },
	'pictures.suggest.about': {
		en: 'A small model looks at the pictures, on this computer, and suggests what they show: a seal, a stamp, a photograph, a map or a drawing. It says nothing where it is not sure.',
		sv: 'En liten modell tittar på bilderna, på den här datorn, och föreslår vad de visar: ett sigill, en stämpel, ett fotografi, en karta eller en teckning. Den säger inget när den är osäker.',
	},
	'pictures.suggest.size': {
		en: 'It is downloaded once, {size}.',
		sv: 'Den laddas ner en gång, {size}.',
	},
	'pictures.suggest.failed': {
		en: 'The model could not be fetched. Try again.',
		sv: 'Modellen kunde inte hämtas. Försök igen.',
	},
	'pictures.fetching': { en: 'Fetching the model: {n} %', sv: 'Hämtar modellen: {n} %' },
	'pictures.looking': { en: 'Looked at {n} of {of}', sv: 'Tittat på {n} av {of}' },
	'pictures.suggested': { en: '{kind}?', sv: '{kind}?' },
	'pictures.yes': { en: 'Yes', sv: 'Ja' },
	'pictures.no': { en: 'No', sv: 'Nej' },
	'pictures.accept.one': { en: 'Accept {n} suggestion', sv: 'Godta {n} förslag' },
	'pictures.accept.many': { en: 'Accept {n} suggestions', sv: 'Godta {n} förslag' },
	'pictures.accept.about': {
		en: 'Say yes to all that are suggested here. You can undo it.',
		sv: 'Säg ja till alla som föreslås här. Det går att ångra.',
	},
	'pictures.find': { en: 'Find pictures of', sv: 'Hitta bilder på' },
	'pictures.find.example': { en: 'a ship, a map', sv: 'ett skepp, en karta' },
	'pictures.find.do': { en: 'Find', sv: 'Hitta' },
	'pictures.find.about': {
		en: 'Puts the pictures that fit your words best first. A model looks at all pictures of the volume, once. It understands English better than Swedish.',
		sv: 'Lägger de bilder som passar bäst till dina ord först. En modell tittar på volymens alla bilder, en gång. Den förstår engelska bättre än svenska.',
	},
	'pictures.find.sorted': {
		en: 'Those that fit “{words}” best come first',
		sv: 'De som passar bäst till ”{words}” kommer först',
	},
	'pictures.own': { en: 'Search with a picture', sv: 'Sök med en bild' },
	'pictures.own.about': {
		en: 'Choose a picture on your computer, and those most like it come first. It is not added to your volumes. A model looks at each picture once.',
		sv: 'Välj en bild på din dator, så kommer de som är mest lika den först. Den läggs inte till i dina volymer. En modell tittar på varje bild en gång.',
	},
	'pictures.own.sorted': {
		en: 'Those most like your picture come first',
		sv: 'De som är mest lika din bild kommer först',
	},
	'pictures.own.none': {
		en: 'This file could not be opened as a picture',
		sv: 'Filen gick inte att öppna som en bild',
	},
	'pictures.like': { en: 'Similar', sv: 'Liknande' },
	'pictures.like.about': {
		en: 'Puts the pictures most like this one first. A model looks at all pictures of the volume, once.',
		sv: 'Lägger de bilder som är mest lika den här först. En modell tittar på volymens alla bilder, en gång.',
	},
	'pictures.like.here': {
		en: 'It runs on this computer.',
		sv: 'Den körs på den här datorn.',
	},
	'pictures.like.there': {
		en: 'The pictures are sent to your server.',
		sv: 'Bilderna skickas till din server.',
	},
	'pictures.like.serverFailed': {
		en: 'Your server for similar pictures did not answer as it should. See “On a server” where you choose the model.',
		sv: 'Din server för liknande bilder svarade inte som den skulle. Se ”På en server” där du väljer modell.',
	},
	'pictures.like.sorted': {
		en: 'Those most like the picture on page {n} come first',
		sv: 'De som är mest lika bilden på sida {n} kommer först',
	},
	'pictures.like.clear': { en: 'Show in page order', sv: 'Visa i sidordning' },
	'pictures.like.unseen': {
		en: 'The scan of this picture could not be fetched',
		sv: 'Skanningen med den här bilden kunde inte hämtas',
	},
	'pictures.open': { en: 'Show it on page {n}', sv: 'Visa den på sida {n}' },
	'pictures.none': { en: 'No pictures on these pages', sv: 'Inga bilder på de här sidorna' },
	'pictures.none.why': {
		en: 'The pictures on a page are found when it is read. One that was missed can be drawn on the page.',
		sv: 'Bilderna på en sida hittas när den läses. En som har missats kan ritas in på sidan.',
	},
	'pictures.gone': { en: 'It is no picture any more', sv: 'Den är inte längre en bild' },
	'pictures.missing': { en: 'The scan could not be fetched', sv: 'Skanningen kunde inte hämtas' },
	'gallery.show': { en: 'Show pages', sv: 'Visa sidor' },
	'search.clear': { en: 'Clear the search', sv: 'Rensa sökningen' },
	'search.how': {
		en: 'Old spellings are found too: kvarn finds qwarn. In quotation marks, "kvarn" finds only that. kvarn | bro finds either, and kvarn~ similar words as well.',
		sv: 'Gammal stavning hittas också: kvarn hittar qwarn. Inom citattecken hittar "kvarn" bara det. kvarn | bro hittar båda, och kvarn~ även liknande ord.',
	},
	'search.all': { en: 'Search in all volumes', sv: 'Sök i alla volymer' },
	'tags.only.none': {
		en: 'Tag people, places and dates on a page to filter by them here',
		sv: 'Tagga personer, platser och datum på en sida för att filtrera på dem här',
	},
	'search.all.none.filter': {
		en: 'Nothing in your volumes matches the filter',
		sv: 'Inget i dina volymer matchar filtret',
	},
	'search.all.how': {
		en: 'The pages that fit best come first.',
		sv: 'Sidorna som passar bäst kommer först.',
	},
	'search.all.how.old': {
		en: 'Finds Wexiö as well: old spellings and misread letters are allowed for',
		sv: 'Hittar även Wexiö: gammal stavning och fellästa bokstäver räknas in',
	},
	'search.all.how.exact': {
		en: 'In quotation marks: finds only that word',
		sv: 'Inom citattecken: hittar bara det ordet',
	},
	'search.all.how.none': { en: 'No word', sv: 'Inget ord' },
	'search.all.how.filter': {
		en: 'The filter works by itself: Search in Table shows every table',
		sv: 'Filtret fungerar för sig: Sök i Tabell visar alla tabeller',
	},
	'search.all.page': { en: 'The page that was found', sv: 'Sidan som hittades' },
	'search.all.open': { en: 'Open the page', sv: 'Öppna sidan' },
	'search.all.looking': { en: 'Searching…', sv: 'Söker…' },
	'search.all.within': { en: 'Volumes', sv: 'Volymer' },
	'search.all.only': { en: 'Search in', sv: 'Sök i' },
	'search.all.everywhere': { en: 'All volumes', sv: 'Alla volymer' },
	'search.all.found': { en: '{pages} in {volumes}', sv: '{pages} i {volumes}' },
	'search.all.first': { en: 'the best first', sv: 'de bästa först' },
	'search.all.none': {
		en: 'Nothing in your volumes fits “{query}”',
		sv: 'Inget i dina volymer passar ”{query}”',
	},
	'search.all.none.why': {
		en: 'Only pages that have been read can be searched.',
		sv: 'Bara sidor som har lästs går att söka i.',
	},
	'search.all.none.meaning': {
		en: 'No page has these words. A page can also be about the same thing in other words.',
		sv: 'Ingen sida har de här orden. En sida kan också handla om samma sak med andra ord.',
	},
	'search.all.byMeaning': { en: 'Search by meaning', sv: 'Sök på betydelse' },

	'search.by': { en: 'Search by', sv: 'Sök på' },
	'search.words': { en: 'Words', sv: 'Ord' },
	'search.words.how': {
		en: 'Finds pages that have your words, also in old spellings. The best for names and places.',
		sv: 'Hittar sidor som har dina ord, också med gammal stavning. Bäst för namn och platser.',
	},
	'search.pictures.how': {
		en: 'Shows the pictures of all volumes, those that fit your words best first. English works better than Swedish.',
		sv: 'Visar alla volymers bilder, de som passar dina ord bäst först. Engelska fungerar bättre än svenska.',
	},
	'search.pictures.fetch': {
		en: 'A model on this computer looks at each picture once. It is downloaded when you first write something: {size}.',
		sv: 'En modell på den här datorn tittar på varje bild en gång. Den laddas ner när du först skriver något: {size}.',
	},
	'search.pictures.none': {
		en: 'No pictures in these volumes',
		sv: 'Inga bilder i de här volymerna',
	},
	'search.pictures.count.one': { en: '{n} picture', sv: '{n} bild' },
	'search.pictures.count.many': { en: '{n} pictures', sv: '{n} bilder' },
	'search.meaning': { en: 'Meaning', sv: 'Betydelse' },
	'search.meaning.how': {
		en: 'Finds pages about the same thing, whether they have your words or others.',
		sv: 'Hittar sidor som handlar om samma sak, med dina ord eller andra.',
	},
	'search.meaning.fetch': {
		en: 'A model on this computer goes through your pages once. It is downloaded the first time: {size}.',
		sv: 'En modell på den här datorn går igenom dina sidor en gång. Den laddas ner första gången: {size}.',
	},
	'search.meaning.fetching': {
		en: 'Downloading the model: {n} %',
		sv: 'Laddar ner modellen: {n} %',
	},
	'search.meaning.some': {
		en: '{n} of {total} pages are ready',
		sv: '{n} av {total} sidor är klara',
	},
	'search.meaning.meanwhile': {
		en: 'The rest are searched by their words.',
		sv: 'Resten söks på sina ord.',
	},
	'search.meaning.all.one': { en: '{n} page is ready', sv: '{n} sida är klar' },
	'search.meaning.all.many': { en: '{n} pages are ready', sv: '{n} sidor är klara' },
	'search.colour': { en: '{found}: colour', sv: '{found}: färg' },
	'search.colour.how': {
		en: 'The colour of what is found: on the page, in the text and where a word is replaced',
		sv: 'Färgen på det som hittas: på sidan, i texten och där ett ord ersätts',
	},
	'search.meaning.goOn': { en: 'Go on', sv: 'Fortsätt' },
	'search.meaning.found': { en: 'by meaning', sv: 'på betydelse' },
	'search.meaning.found.what': {
		en: 'The passage is about what you asked for, and may say it in other words',
		sv: 'Stycket handlar om det du frågade efter, men kan säga det med andra ord',
	},
	'search.similar.found': { en: 'similar word', sv: 'liknande ord' },
	'search.similar.found.what': {
		en: 'What you typed does not stand on this page, only a word that looks like it. The model may have misread a letter, or it is another word.',
		sv: 'Det du skrev står inte på sidan, bara ett ord som liknar det. Modellen kan ha läst fel på en bokstav, eller så är det ett annat ord.',
	},
	'search.all.more': { en: 'Show {n} more', sv: 'Visa {n} till' },
	'search.similar': { en: 'Look for similar words too', sv: 'Sök även efter liknande ord' },
	'search.similar.what': {
		en: 'Similar words count too, as the model may have misread a letter. Most of these are other words.',
		sv: 'Liknande ord räknas också, eftersom modellen kan ha läst fel på en bokstav. De flesta av dem är andra ord.',
	},
	'search.similar.without': { en: 'Without similar words', sv: 'Utan liknande ord' },
	'gallery.search': { en: 'Page number or word', sv: 'Sidnummer eller ord' },
	'gallery.toCheck': { en: 'Tables to check', sv: 'Tabeller att kontrollera' },
	'gallery.toCheck.about': {
		en: 'Only pages with a table whose rows do not fit together. The model may have lost its place in it.',
		sv: 'Bara sidor med en tabell vars rader inte går ihop. Modellen kan ha tappat bort sig i den.',
	},
	'gallery.none': { en: 'No page matches', sv: 'Ingen sida stämmer' },
	'gallery.look': { en: 'How the pages are shown', sv: 'Hur sidorna visas' },
	'gallery.columns': { en: 'Columns', sv: 'Kolumner' },
	'gallery.columns.fit': { en: 'Auto', sv: 'Auto' },
	'pictures.look': { en: 'How large the pictures are', sv: 'Hur stora bilderna är' },
	'gallery.sketch': { en: 'Regions on the pictures', sv: 'Regioner på bilderna' },
	'gallery.sure': {
		en: 'The model was {n} % sure of the page’s words',
		sv: 'Modellen var {n} % säker på sidans ord',
	},
	'gallery.pick': { en: 'Select page {n}', sv: 'Välj sida {n}' },
	'gallery.picked.one': { en: '{n} selected', sv: '{n} vald' },
	'gallery.picked.many': { en: '{n} selected', sv: '{n} valda' },
	'gallery.hidden.one': { en: '{n} of them hidden', sv: '{n} av dem är dold' },
	'gallery.hidden.many': { en: '{n} of them hidden', sv: '{n} av dem är dolda' },
	'gallery.hidden.about': {
		en: 'The search or the filter hides them, but they are still selected. Show all pages.',
		sv: 'Sökningen eller filtret döljer dem, men de är fortfarande valda. Visa alla sidor.',
	},
	'gallery.unpick': { en: 'Clear', sv: 'Rensa' },
	'gallery.readPicked': { en: 'Read {n}', sv: 'Läs {n}' },
	'gallery.arrangePicked': { en: 'Cut or crop {n}', sv: 'Dela eller beskär {n}' },
	'gallery.exportPicked': { en: 'Export {n}', sv: 'Exportera {n}' },
	'gallery.readAgain': { en: 'Read {n} again', sv: 'Läs {n} igen' },

	// A word replaced in the whole volume
	replace: { en: 'Replace', sv: 'Ersätt' },
	'replace.open.how': {
		en: 'Put another word in place of what the search has found, in the whole volume. You see each place first.',
		sv: 'Sätt ett annat ord där sökningen har hittat något, i hela volymen. Du ser varje ställe först.',
	},
	'replace.open.none': {
		en: 'Search for a word first: it can then be replaced in the whole volume.',
		sv: 'Sök först efter ett ord: sedan kan det ersättas i hela volymen.',
	},
	'replace.search': {
		en: 'Search for the word to replace',
		sv: 'Sök efter ordet som ska ersättas',
	},
	'replace.in': { en: 'Replace in {volume}', sv: 'Ersätt i {volume}' },
	'replace.show': { en: 'Show on page', sv: 'Visa på sidan' },
	'replace.hide': { en: 'Hide the page', sv: 'Dölj sidan' },
	'replace.pick.forms': { en: 'Select many at once', sv: 'Välj många på en gång' },
	'replace.nocrop': {
		en: 'Where the word stands in the picture is not known',
		sv: 'Var ordet står i bilden är inte känt',
	},
	'replace.by': { en: 'Replace with', sv: 'Ersätt med' },
	'replace.case': { en: 'Match case', sv: 'Skilj på stora och små bokstäver' },
	'replace.case.how': {
		en: 'Search for Berg, and only Berg is listed, not berg or BERG',
		sv: 'Sök efter Berg, så listas bara Berg, inte berg eller BERG',
	},
	'replace.always': {
		en: 'Also in every text read from now on',
		sv: 'Även i varje text som läses från och med nu',
	},
	'replace.always.how': {
		en: 'The word goes into a list that you find in the settings. Only the exact word is replaced, and each page says that it was.',
		sv: 'Ordet läggs i en lista som du hittar i inställningarna. Bara just det ordet ersätts, och varje sida säger att det har skett.',
	},
	'own.open': { en: 'Words replaced in new texts', sv: 'Ord som ersätts i nya texter' },
	'own.about': {
		en: 'What a model always gets wrong is put right as soon as a page has been read. Only whole words that are written as here are replaced. Texts that you have already stay as they are.',
		sv: 'Det som en modell alltid läser fel rättas så snart en sida är läst. Bara hela ord som är skrivna som här ersätts. Texter som du redan har ändras inte.',
	},
	'own.on.switch': { en: 'Replace them in new texts', sv: 'Ersätt dem i nya texter' },
	'own.from': { en: 'The model writes', sv: 'Modellen skriver' },
	'own.to': { en: 'It should be', sv: 'Det ska vara' },
	'own.add': { en: 'Add', sv: 'Lägg till' },
	'own.none': { en: 'No words yet', sv: 'Inga ord än' },
	'own.case': { en: 'match case', sv: 'skilj på stora och små' },
	'own.remove': { en: 'Remove {from}', sv: 'Ta bort {from}' },
	'own.on.one': {
		en: 'Words from your list were replaced in {n} line',
		sv: 'Ord från din lista ersattes på {n} rad',
	},
	'own.on.many': {
		en: 'Words from your list were replaced in {n} lines',
		sv: 'Ord från din lista ersattes på {n} rader',
	},
	'own.back': { en: 'Take back', sv: 'Ta tillbaka' },
	'own.see': { en: 'See the list', sv: 'Visa listan' },
	'line.listed': {
		en: 'A word was replaced here from your list',
		sv: 'Ett ord ersattes här från din lista',
	},
	'line.listed.unsure': {
		en: 'A word was replaced here from your list. The others are still in doubt.',
		sv: 'Ett ord ersattes här från din lista. De andra är fortfarande osäkra.',
	},
	'replace.how': {
		en: 'Only the marked letters are changed. Where a place has a capital letter and you searched without one, the new word gets it too.',
		sv: 'Bara de markerade bokstäverna ändras. Där ett ställe har stor bokstav och du sökte utan, får det nya ordet det också.',
	},
	'replace.pick': { en: 'Select the places', sv: 'Välj ställen' },
	'replace.all': { en: 'All places', sv: 'Alla ställen' },
	'replace.form.word': { en: 'Exact word', sv: 'Precis ordet' },
	'replace.form.spelling': { en: 'Other spellings', sv: 'Andra stavningar' },
	'replace.form.within': { en: 'Inside longer words', sv: 'Inuti längre ord' },
	'replace.form.such': { en: 'Such as {words}', sv: 'Till exempel {words}' },
	'replace.pick.one': {
		en: '{written}, page {page}, line {line}',
		sv: '{written}, sida {page}, rad {line}',
	},
	'replace.checked': { en: 'marked as right', sv: 'markerad som rätt' },
	'replace.cut.one': {
		en: '{n} place goes over the end of a line, and the new word cannot be divided so. It is left as it is.',
		sv: '{n} ställe går över ett radslut, och det nya ordet kan inte delas så. Det lämnas som det är.',
	},
	'replace.cut.many': {
		en: '{n} places go over the end of a line, and the new word cannot be divided so. They are left as they are.',
		sv: '{n} ställen går över ett radslut, och det nya ordet kan inte delas så. De lämnas som de är.',
	},
	'replace.cells.one': {
		en: '{n} place stands in two cells of a table and is left as it is.',
		sv: '{n} ställe står i två celler i en tabell och lämnas som det är.',
	},
	'replace.cells.many': {
		en: '{n} places stand in two cells of a table and are left as they are.',
		sv: '{n} ställen står i två celler i en tabell och lämnas som de är.',
	},
	'replace.reading.one': {
		en: 'Page {pages} is being read and is left out.',
		sv: 'Sida {pages} håller på att läsas och är inte med.',
	},
	'replace.reading.many': {
		en: 'Pages {pages} are being read and are left out.',
		sv: 'Sidorna {pages} håller på att läsas och är inte med.',
	},
	'replace.most': {
		en: 'First {n} of {total} places. Replace these, then search again.',
		sv: 'De första {n} av {total} ställen. Ersätt dem och sök sedan igen.',
	},
	'replace.why.cut': { en: 'goes over two lines', sv: 'går över två rader' },
	'replace.why.cells': { en: 'stands in two cells', sv: 'står i två celler' },
	'replace.why.same': { en: 'says so already', sv: 'står så redan' },
	'replace.none': { en: 'Nothing is found here', sv: 'Inget hittas här' },
	'replace.nothing': {
		en: 'No place is selected. Tick those that are to be changed.',
		sv: 'Inget ställe är valt. Kryssa för dem som ska ändras.',
	},
	'replace.nothing.open': {
		en: 'There is nothing here that can be replaced.',
		sv: 'Här finns inget som kan ersättas.',
	},
	'replace.some': { en: '{n} of {total} places selected', sv: '{n} av {total} ställen valda' },
	'replace.every.one': { en: 'The only place is selected', sv: 'Det enda stället är valt' },
	'replace.every.many': { en: 'All {n} places selected', sv: 'Alla {n} ställen valda' },
	'replace.on.one': { en: 'on {n} page', sv: 'på {n} sida' },
	'replace.on.many': { en: 'on {n} pages', sv: 'på {n} sidor' },
	'replace.missing': {
		en: '· Write above what is to stand there instead.',
		sv: '· Skriv ovan vad som ska stå där i stället.',
	},
	'replace.do.one': { en: 'Replace {n} selected', sv: 'Ersätt {n} valt' },
	'replace.do.many': { en: 'Replace {n} selected', sv: 'Ersätt {n} valda' },
	'replace.places.one': { en: '{n} place', sv: '{n} ställe' },
	'replace.places.many': { en: '{n} places', sv: '{n} ställen' },
	'replace.done.none': { en: 'Nothing was replaced', sv: 'Inget ersattes' },
	'replace.done.made': {
		en: 'Replaced in {places} on {pages}',
		sv: 'Ersatt: {places} på {pages}',
	},
	'replace.done.undo': {
		en: 'Taken back in {places} on {pages}',
		sv: 'Ångrat: {places} på {pages}',
	},
	'replace.done.redo': {
		en: 'Replaced again in {places} on {pages}',
		sv: 'Ersatt igen: {places} på {pages}',
	},
	'kinds.done.none': { en: 'Nothing was changed', sv: 'Inget ändrades' },
	'kinds.done.made': {
		en: 'Kind set: {n} on {pages}',
		sv: 'Typ angiven: {n} på {pages}',
	},
	'kinds.done.undo': { en: 'Taken back: {n} on {pages}', sv: 'Ångrat: {n} på {pages}' },
	'kinds.done.redo': {
		en: 'Kind set again: {n} on {pages}',
		sv: 'Typ angiven igen: {n} på {pages}',
	},
	'kinds.pictures.one': { en: '{n} picture', sv: '{n} bild' },
	'kinds.pictures.many': { en: '{n} pictures', sv: '{n} bilder' },
	'replace.left.made.one': {
		en: '{n} place was left as it is: its line has changed, or its page is being read.',
		sv: '{n} ställe lämnades som det är: raden har ändrats, eller så håller sidan på att läsas.',
	},
	'replace.left.made.many': {
		en: '{n} places were left as they are: their lines have changed, or their pages are being read.',
		sv: '{n} ställen lämnades som de är: raderna har ändrats, eller så håller sidorna på att läsas.',
	},
	'replace.left.undo.one': {
		en: 'On {n} page something else was changed since, so the new word stays there. On that page Undo goes back step by step.',
		sv: 'På {n} sida har något annat ändrats sedan dess, så där står det nya ordet kvar. På den sidan går Ångra tillbaka steg för steg.',
	},
	'replace.left.undo.many': {
		en: 'On {n} pages something else was changed since, so the new word stays there. On those pages Undo goes back step by step.',
		sv: 'På {n} sidor har något annat ändrats sedan dess, så där står det nya ordet kvar. På de sidorna går Ångra tillbaka steg för steg.',
	},
	'replace.left.redo.one': {
		en: 'On {n} page something else was changed since, and it is left as it is.',
		sv: 'På {n} sida har något annat ändrats sedan dess, och den lämnas som den är.',
	},
	'replace.left.redo.many': {
		en: 'On {n} pages something else was changed since, and they are left as they are.',
		sv: 'På {n} sidor har något annat ändrats sedan dess, och de lämnas som de är.',
	},
	'replace.undo.about': {
		en: 'Takes the last replacement in the volume back, on all its pages',
		sv: 'Tar tillbaka den senaste ersättningen i volymen, på alla dess sidor',
	},
	'replace.redo.about': {
		en: 'Makes the replacement in the volume again, on all its pages',
		sv: 'Gör om ersättningen i volymen, på alla dess sidor',
	},
	'replace.reach.one': {
		en: 'The word was replaced on {n} other page too: this goes for that page as well',
		sv: 'Ordet ersattes på {n} sida till: det här gäller även den',
	},
	'replace.reach.many': {
		en: 'The word was replaced on {n} other pages too: this goes for all of them',
		sv: 'Ordet ersattes på {n} sidor till: det här gäller alla',
	},

	// Export
	export: { en: 'Export', sv: 'Exportera' },
	'export.title': { en: 'Export', sv: 'Exportera' },
	'export.about': {
		en: 'Pages that have been read, with your corrections.',
		sv: 'Sidor som är lästa, med dina rättelser.',
	},
	'export.elsewhere': {
		en: 'To go on with them in ra-atr on another computer:',
		sv: 'För att fortsätta med dem i ra-atr på en annan dator:',
	},
	'export.which': { en: 'Which pages', sv: 'Vilka sidor' },
	'export.scope.page': { en: 'This page', sv: 'Den här sidan' },
	'export.scope.chosen': { en: 'The selected pages ({read})', sv: 'De valda sidorna ({read})' },
	'export.scope.all': { en: 'All pages ({n})', sv: 'Alla sidor ({n})' },
	'export.scope.volume': { en: 'Every read page ({n})', sv: 'Alla lästa sidor ({n})' },
	'export.format': { en: 'Format', sv: 'Format' },
	'export.joined': { en: 'All pages in one file', sv: 'Alla sidor i en fil' },
	'export.wholeWords': {
		en: 'Join words cut at the end of a line',
		sv: 'Sätt ihop ord som är delade vid radslut',
	},
	'export.wholeWords.about': {
		en: 'Where one line ends with “un-” and the next begins with “der”, a search in the file finds “under”. In ra-atr the lines stay as they are.',
		sv: 'Där en rad slutar med ”un-” och nästa börjar med ”der” hittar en sökning i filen ”under”. I ra-atr är raderna kvar som de är.',
	},
	'export.pictures': { en: 'With the pictures on the pages', sv: 'Med bilderna på sidorna' },
	'export.pictures.about.inside': {
		en: 'Seals, photographs, maps and drawings that were found on a page are cut out and stand among its text',
		sv: 'Sigill, fotografier, kartor och teckningar som hittats på en sida klipps ut och står i texten',
	},
	'export.pictures.about.beside': {
		en: 'Seals, photographs, maps and drawings that were found on a page are cut out. They lie in a folder beside the text, together in a ZIP file.',
		sv: 'Sigill, fotografier, kartor och teckningar som hittats på en sida klipps ut. De ligger i en mapp bredvid texten, tillsammans i en ZIP-fil.',
	},
	'export.preview': { en: 'The beginning of the file', sv: 'Början av filen' },
	'export.copy': { en: 'Copy this', sv: 'Kopiera detta' },
	'export.nothing': { en: 'Nothing has been read here yet.', sv: 'Inget är läst här ännu.' },
	'export.tables.none': {
		en: 'There is no table in what was read here.',
		sv: 'Det finns ingen tabell i det som är läst här.',
	},
	'export.training.none': {
		en: 'There is no line here that can be used. A line has to be checked or corrected, and its place on the page known. A model that reads whole pages does not say where each line stands.',
		sv: 'Här finns ingen rad som går att använda. En rad ska vara granskad eller rättad, och dess plats på sidan känd. En modell som läser hela sidor säger inte var varje rad står.',
	},
	'export.pdf': {
		en: 'The page’s picture with its text laid over it unseen, so that it can be searched and copied.',
		sv: 'Sidans bild med texten osynligt ovanpå, så att den går att söka i och kopiera.',
	},
	'export.shown.together': {
		en: 'Page {page} is shown. The file has {n} pages.',
		sv: 'Sidan {page} visas. Filen får {n} sidor.',
	},
	'export.shown.apart': {
		en: 'Page {page} is shown. Each of the {n} pages gets a file of its own, together in a ZIP file.',
		sv: 'Sidan {page} visas. Var och en av de {n} sidorna får en egen fil, tillsammans i en ZIP-fil.',
	},
	'export.without.one': {
		en: 'The file is saved, but page {pages} has no picture in it: the picture could not be fetched. Its text is there, and can be searched. Save the file again to try once more.',
		sv: 'Filen är sparad, men sidan {pages} saknar bild: bilden gick inte att hämta. Texten finns med och går att söka i. Spara filen igen för att försöka en gång till.',
	},
	'export.without.many': {
		en: 'The file is saved, but {n} pages have no picture in it: {pages}. The pictures could not be fetched. Their text is there, and can be searched. Save the file again to try once more.',
		sv: 'Filen är sparad, men {n} sidor saknar bild: {pages}. Bilderna gick inte att hämta. Texten finns med och går att söka i. Spara filen igen för att försöka en gång till.',
	},
	'export.without.cutouts.one': {
		en: 'The file is saved, but the pictures on page {pages} are missing: the scan could not be fetched. Save the file again to try once more.',
		sv: 'Filen är sparad, men bilderna på sidan {pages} saknas: skanningen gick inte att hämta. Spara filen igen för att försöka en gång till.',
	},
	'export.without.cutouts.many': {
		en: 'The file is saved, but the pictures on {n} pages are missing: {pages}. Their scans could not be fetched. Save the file again to try once more.',
		sv: 'Filen är sparad, men bilderna på {n} sidor saknas: {pages}. Skanningarna gick inte att hämta. Spara filen igen för att försöka en gång till.',
	},
	'export.without.lines.one': {
		en: 'The file is saved, but the lines of page {pages} are not in it: its picture could not be fetched. Save the file again to try once more.',
		sv: 'Filen är sparad, men raderna på sidan {pages} är inte med: bilden gick inte att hämta. Spara filen igen för att försöka en gång till.',
	},
	'export.without.lines.many': {
		en: 'The file is saved, but the lines of {n} pages are not in it: {pages}. The pictures could not be fetched. Save the file again to try once more.',
		sv: 'Filen är sparad, men raderna på {n} sidor är inte med: {pages}. Bilderna gick inte att hämta. Spara filen igen för att försöka en gång till.',
	},
	'export.partly.one': {
		en: 'Page {pages} was only read in part. The file has as much of it as was read.',
		sv: 'Sidan {pages} är bara delvis läst. Filen får så mycket av den som är läst.',
	},
	'export.partly.many': {
		en: '{n} pages were only read in part: {pages}. The file has as much of them as was read.',
		sv: '{n} sidor är bara delvis lästa: {pages}. Filen får så mycket av dem som är läst.',
	},
	'export.readFirst.one': { en: 'Read the unread page first', sv: 'Läs den olästa sidan först' },
	'export.readFirst.many': {
		en: 'Read the {n} unread pages first',
		sv: 'Läs de {n} olästa sidorna först',
	},
	'export.readFirst.about': {
		en: 'With the model that is selected now. The file is saved by itself when they are read.',
		sv: 'Med den modell som är vald nu. Filen sparas av sig själv när de är lästa.',
	},
	'export.readAndSave': { en: 'Read and save', sv: 'Läs och spara' },
	'export.shown.later': {
		en: 'Nothing is read here yet. The file is made when the pages are read.',
		sv: 'Inget är läst här ännu. Filen skapas när sidorna är lästa.',
	},
	'export.begun': {
		en: 'The file is saved when the reading is done',
		sv: 'Filen sparas när läsningen är klar',
	},
	'export.begun.about.one': { en: '1 page is read first.', sv: '1 sida läses först.' },
	'export.begun.about.many': { en: '{n} pages are read first.', sv: '{n} sidor läses först.' },
	'export.brokenOff': {
		en: 'The reading did not come to its end, so no file was saved.',
		sv: 'Läsningen kom inte till sitt slut, så ingen fil sparades.',
	},
	'export.empty': {
		en: 'The pages have nothing for a file of this format, so none was saved.',
		sv: 'Sidorna har inget för en fil i det här formatet, så ingen sparades.',
	},
	'export.notSaved': { en: 'The file could not be saved', sv: 'Filen kunde inte sparas' },
	'export.save': { en: 'Save the file', sv: 'Spara filen' },
	'export.saving': { en: 'Writing the file', sv: 'Skriver filen' },
	'export.sheets': { en: 'The sheets of the file', sv: 'Filens blad' },
	'format.docx': { en: 'Word', sv: 'Word' },
	'format.docx.about': {
		en: 'The text with its headings, lists and tables, ready to edit',
		sv: 'Texten med rubriker, listor och tabeller, att arbeta vidare med',
	},
	'format.txt': { en: 'Plain text', sv: 'Ren text' },
	'format.txt.about': { en: 'Only the text, line by line', sv: 'Bara texten, rad för rad' },
	'format.md': { en: 'Markdown', sv: 'Markdown' },
	'format.md.about': {
		en: 'Text with its headings, lists and tables',
		sv: 'Text med rubriker, listor och tabeller',
	},
	'format.pdf': { en: 'Searchable PDF', sv: 'Sökbar PDF' },
	'format.pdf.about': { en: 'The pictures, with the text in them', sv: 'Bilderna, med texten i' },
	'format.alto': { en: 'ALTO', sv: 'ALTO' },
	'format.alto.about': {
		en: 'Text and places, for libraries and archives',
		sv: 'Text och platser, för bibliotek och arkiv',
	},
	'format.page': { en: 'PAGE XML', sv: 'PAGE XML' },
	'format.page.about': {
		en: 'Text and places, for Transkribus and eScriptorium',
		sv: 'Text och platser, för Transkribus och eScriptorium',
	},
	'format.hocr': { en: 'hOCR', sv: 'hOCR' },
	'format.hocr.about': {
		en: 'Text and places in a web page',
		sv: 'Text och platser i en webbsida',
	},
	'format.tei': { en: 'TEI', sv: 'TEI' },
	'format.tei.about': { en: 'For scholarly editions', sv: 'För vetenskapliga utgåvor' },
	'format.xlsx': { en: 'Excel', sv: 'Excel' },
	'format.xlsx.about': {
		en: 'The tables, and a sheet with all the lines',
		sv: 'Tabellerna, och ett blad med alla rader',
	},
	'format.tables': { en: 'Tables (CSV)', sv: 'Tabeller (CSV)' },
	'format.tables.about': {
		en: 'Only the tables, as rows and columns',
		sv: 'Bara tabellerna, som rader och kolumner',
	},
	'format.csv': { en: 'Lines (CSV)', sv: 'Rader (CSV)' },
	'format.csv.about': {
		en: 'One row for each line, with its page, region and confidence',
		sv: 'En post för varje rad, med sida, region och konfidens',
	},
	'format.json': { en: 'JSON', sv: 'JSON' },
	'format.json.about': {
		en: 'All that is known, for programs',
		sv: 'Allt som är känt, för program',
	},
	'format.training': { en: 'Training data', sv: 'Träningsdata' },
	'format.training.about': {
		en: 'The lines that you have checked or corrected, each as a picture with its text, to train a model such as TrOCR on',
		sv: 'Raderna som du har granskat eller rättat, var och en som bild med sin text, för att träna en modell som TrOCR',
	},

	// An address that leads nowhere, and what the app could not do
	'lost.title': { en: 'There is nothing here', sv: 'Här finns inget' },
	'lost.about': {
		en: 'The address leads to no page of the app.',
		sv: 'Adressen leder inte till någon sida i appen.',
	},
	'broken.title': { en: 'Something in the app broke', sv: 'Något i appen gick sönder' },
	'broken.about': {
		en: 'What was read is kept on this computer. Open the app again to go on.',
		sv: 'Det som lästes finns kvar på den här datorn. Öppna appen igen för att fortsätta.',
	},
	'lost.home': { en: 'To your volumes', sv: 'Till dina volymer' },

	// What nobody had foreseen, the log, and telling others of a problem
	'fault.title': { en: 'Something went wrong', sv: 'Något gick fel' },
	'fault.about': {
		en: 'The app was not prepared for this. If something stays stuck, load the page again.',
		sv: 'Appen var inte beredd på det här. Om något har fastnat, ladda om sidan.',
	},
	'part.title': {
		en: 'A part of the app could not be fetched',
		sv: 'En del av appen kunde inte hämtas',
	},
	'part.about': {
		en: 'Check the network, and do the same once more.',
		sv: 'Kontrollera nätverket och gör samma sak en gång till.',
	},
	'part.waits': {
		en: 'Check the network. The page opens by itself when the app can be reached again.',
		sv: 'Kontrollera nätverket. Sidan öppnas av sig själv när appen går att nå igen.',
	},
	'part.still': {
		en: 'The app cannot be reached yet',
		sv: 'Appen går inte att nå än',
	},
	'newer.title': {
		en: 'There is a newer version of the app',
		sv: 'Det finns en nyare version av appen',
	},
	'newer.about': {
		en: 'Some parts of the one in this window are gone from the site.',
		sv: 'Några delar av den i det här fönstret finns inte längre på webbplatsen.',
	},
	'newer.load': { en: 'Load the newer version', sv: 'Ladda den nyare versionen' },
	'newer.app': {
		en: 'Version {version}. This one is {here}. Install it over this one: your volumes and models stay.',
		sv: 'Version {version}. Den här är {here}. Installera den ovanpå den här: dina volymer och modeller finns kvar.',
	},
	'newer.show': { en: 'Show it on GitHub', sv: 'Visa den på GitHub' },
	'newer.get': { en: 'Get version {version}', sv: 'Hämta version {version}' },
	'newer.settings': { en: 'Newer versions of the app', sv: 'Nyare versioner av appen' },
	'newer.on': { en: 'Say when there is one', sv: 'Säg till när det finns en' },
	'newer.off': { en: 'Do not look for any', sv: 'Leta inte efter någon' },
	'newer.how': {
		en: 'The app asks GitHub once a day which version is the newest. It says nothing about you or your pages, and installs nothing.',
		sv: 'Appen frågar GitHub en gång om dagen vilken version som är den nyaste. Den säger inget om dig eller dina sidor och installerar inget.',
	},
	'broke.title': { en: 'The app broke off last time', sv: 'Appen avbröts förra gången' },
	'broke.here': { en: 'The app broke off', sv: 'Appen avbröts' },
	'broke.load': {
		en: 'It was starting {engine}. Mostly that means that the computer has too little memory for the model.',
		sv: 'Den höll på att starta {engine}. Oftast betyder det att datorn har för lite minne för modellen.',
	},
	'broke.read': {
		en: 'It was reading with {engine}. Mostly that means that the computer has too little memory for the model.',
		sv: 'Den läste med {engine}. Oftast betyder det att datorn har för lite minne för modellen.',
	},
	help: { en: 'Help', sv: 'Hjälp' },
	'help.guide': { en: 'Guide', sv: 'Guide (på engelska)' },

	// The tour, on the app's own letter. What it says of the word that was misread stands in the examples' own file.
	tour: { en: 'Tour', sv: 'Rundtur' },
	'tour.begin': { en: 'Show me how it works', sv: 'Visa hur det fungerar' },
	'tour.about': {
		en: 'Try the app on an old letter, in ten small steps: find a word on the page, correct it, save the text, search all volumes, replace a word, and choose the model',
		sv: 'Prova appen på ett gammalt brev i tio små steg: hitta ett ord på sidan, rätta det, spara texten, sök i alla volymer, ersätt ett ord och välj modell',
	},
	'tour.point': {
		en: 'Point at a word in the text: it lights up on the page. It works the other way round as well.',
		sv: 'Peka på ett ord i texten, så lyser det upp på sidan. Det fungerar åt andra hållet också.',
	},
	'tour.point.keys': {
		en: 'With the keyboard: ↓ goes to a line, N goes on, and Esc ends the tour.',
		sv: 'Med tangentbordet: ↓ går till en rad, N går vidare och Esc avslutar rundturen.',
	},
	'tour.correct.keys': {
		en: 'With the keyboard: ↓ to line 2, then E.',
		sv: 'Med tangentbordet: ↓ till rad 2 och sedan E.',
	},
	'tour.unsure': {
		en: 'Dots stand under the words that the model was unsure of. Press K to go to the next line with one. If the line is right, press K again.',
		sv: 'Under de ord som modellen var osäker på står det prickar. Tryck på K för att gå till nästa rad med ett sådant. Om raden stämmer, tryck på K igen.',
	},
	'tour.search': {
		en: 'Type “{word}” here, an old word for “you”. All places with it are marked on the page, and Enter goes to the next one.',
		sv: 'Skriv ”{word}” här. Alla ställen med ordet markeras på sidan, och Enter går till nästa.',
	},
	'tour.search.keys': {
		en: 'With the keyboard: Tab leaves the field, and then N goes on.',
		sv: 'Med tangentbordet: Tabb lämnar fältet, och sedan går N vidare.',
	},
	'tour.look': {
		en: 'Press Layers, and switch on the lines or the words. They are drawn on the page, in colours that you choose.',
		sv: 'Tryck på Lager och slå på rader eller ord. De ritas på sidan, i färger som du väljer.',
	},
	'tour.on': {
		en: 'That was the page. Next comes the whole volume: search everywhere, replace a word, and choose the model that reads.',
		sv: 'Det var sidan. Nu kommer hela volymen: sök överallt, ersätt ett ord och välj den modell som läser.',
	},
	'tour.everywhere': {
		en: 'This page searches all your volumes. Type “{word}”: the pages come in a list, and the place is marked on the page.',
		sv: 'Den här sidan söker i alla dina volymer. Skriv ”{word}”: sidorna kommer i en lista, och stället är markerat på sidan.',
	},
	'tour.by': {
		en: 'Words finds what is written. Meaning also finds pages that say it in other words, and Pictures finds pictures. These two download a model first.',
		sv: 'Ord hittar det som står skrivet. Betydelse hittar också sidor som säger det med andra ord, och Bilder hittar bilder. De två hämtar en modell först.',
	},
	'tour.replace': {
		en: 'Press Replace to put another word in its place in a whole volume. You see every place first, and nothing changes until you say so.',
		sv: 'Tryck på Ersätt för att byta ut ordet i en hel volym. Du ser alla ställen först, och inget ändras förrän du säger till.',
	},
	'tour.model': {
		en: 'Press here to choose what reads your pages: a model on this computer, or a server of your own.',
		sv: 'Tryck här för att välja vad som läser dina sidor: en modell på den här datorn eller en egen server.',
	},
	'tour.export': {
		en: 'Press Export to save the text as a file: Word, PDF, plain text and more.',
		sv: 'Tryck på Exportera för att spara texten som en fil: Word, PDF, ren text med mera.',
	},
	'tour.own': {
		en: 'That was the tour. Now a page of your own: open a picture or a PDF on the start page, and let the model read it.',
		sv: 'Det var rundturen. Nu en egen sida: öppna en bild eller en PDF på startsidan och låt modellen läsa den.',
	},
	'tour.skip': { en: 'Skip', sv: 'Hoppa över' },
	'tour.next': { en: 'Next', sv: 'Nästa' },
	'tour.end': { en: 'End', sv: 'Avsluta' },
	'tour.start': { en: 'To the start page', sv: 'Till startsidan' },

	copy: { en: 'Copy', sv: 'Kopiera' },
	'log.title': { en: 'Log', sv: 'Logg' },
	'log.about': {
		en: 'What the app has done, and what went wrong. It stays on this computer.',
		sv: 'Vad appen har gjort, och vad som gick fel. Den stannar på den här datorn, och är på engelska så att den som hjälper till kan läsa den.',
	},
	'log.about.shared': {
		en: 'What the app has done, and what went wrong.',
		sv: 'Vad appen har gjort, och vad som gick fel. Den är på engelska så att den som hjälper till kan läsa den.',
	},
	'log.show': { en: 'Show details', sv: 'Visa detaljer' },
	'log.faults': { en: 'Problems', sv: 'Problem' },
	'log.all': { en: 'Everything', sv: 'Allt' },
	'log.visit': { en: 'Opened {at}', sv: 'Öppnad {at}' },
	'log.none': { en: 'Nothing has gone wrong.', sv: 'Inget har gått fel.' },
	'log.troubles.one': { en: '1 problem', sv: '1 problem' },
	'log.troubles.many': { en: '{n} problems', sv: '{n} problem' },
	'log.error': { en: 'Problem', sv: 'Problem' },
	'log.warning': { en: 'Warning', sv: 'Varning' },
	'log.clear': { en: 'Empty the log', sv: 'Töm loggen' },
	sharing: {
		en: 'Share usage data and errors with {to}',
		sv: 'Dela användningsdata och fel med {to}',
	},
	'sharing.about': {
		en: 'What the app does, how long it takes and what goes wrong. Never your pages, their text, the name of a file or an address.',
		sv: 'Vad appen gör, hur lång tid det tar och vad som går fel. Aldrig dina sidor, deras text, ett filnamn eller en adress.',
	},
	'sharing.told': {
		en: 'The app shares usage data and errors with {to}',
		sv: 'Appen delar användningsdata och fel med {to}',
	},
	'sharing.asked': {
		en: 'Share usage data and errors with {to}?',
		sv: 'Dela användningsdata och fel med {to}?',
	},
	'sharing.stop': { en: 'Do not share', sv: 'Dela inte' },
	'sharing.begin': { en: 'Share', sv: 'Dela' },
	'sharing.title': { en: 'Usage data and errors', sv: 'Användningsdata och fel' },
	'sharing.on': { en: 'Shared with {to}', sv: 'Delas med {to}' },
	'sharing.off': { en: 'Not shared', sv: 'Delas inte' },
	'report.title': { en: 'Report a problem', sv: 'Rapportera ett problem' },
	'report.said': { en: 'What happened?', sv: 'Vad hände?' },
	'report.said.hint': {
		en: 'What did you do, and what did you expect?',
		sv: 'Vad gjorde du, och vad väntade du dig?',
	},
	'report.along': { en: 'This goes along', sv: 'Det här följer med' },
	'report.about': {
		en: 'About the app, the computer and what reads. Never a picture, a text, the name of a file or an address.',
		sv: 'Om appen, datorn och det som läser. Aldrig en bild, en text, ett filnamn eller en adress.',
	},
	'report.public': {
		en: 'Nothing is sent yet. On GitHub you can change it before you send it, and everyone can read it then. You need an account there.',
		sv: 'Inget är skickat än. På GitHub kan du ändra det innan du skickar, och sedan kan alla läsa det. Du behöver ett konto där.',
	},
	'report.cut': {
		en: 'Only the end of the log fits into the address. Copy it here to add the rest there.',
		sv: 'Bara slutet av loggen får plats i adressen. Kopiera den här för att lägga till resten där.',
	},
	'report.open': { en: 'Go on to GitHub', sv: 'Vidare till GitHub' },
} satisfies Record<string, Record<Locale, string>>;

export type TranslationKey = keyof typeof translations;

const STORAGE_KEY = 'ra-atr-locale';

function firstLocale(): Locale {
	const stored = recall(STORAGE_KEY);
	if (stored === 'sv' || stored === 'en') return stored;
	const [language = 'en'] = globalThis.navigator?.languages ?? [];
	return language.toLowerCase().startsWith('sv') ? 'sv' : 'en';
}

let current = $state<Locale>(firstLocale());

export const getLocale = (): Locale => current;

export function setLocale(locale: Locale): void {
	current = locale;
	keep(STORAGE_KEY, locale);
}

/** The text in the person's language, with each `{name}` in it replaced by its value. */
export function t(key: TranslationKey, values?: Readonly<Record<string, string | number>>): string {
	const text = translations[key][current];
	return values
		? text.replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all))
		: text;
}
