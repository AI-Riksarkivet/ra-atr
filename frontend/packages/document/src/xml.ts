/** Text in an XML document: escaped, without the control characters that XML 1.0 cannot hold. */
export function escapeXml(text: string): string {
	return (
		text
			// oxlint-disable-next-line no-control-regex -- these are the characters to take out
			.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
	);
}

/** ` name="value"` for each attribute that has a value. A tab in it would be read as a blank if it stood there as it is. */
export function attributes(values: Record<string, string | number | null | undefined>): string {
	return Object.entries(values)
		.filter(([, value]) => value !== null && value !== undefined)
		.map(([name, value]) => ` ${name}="${escapeXml(String(value)).replaceAll('\t', '&#9;')}"`)
		.join('');
}
