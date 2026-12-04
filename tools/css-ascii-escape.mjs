/**
 * Vite plugin: rewrites every non-ASCII character in emitted CSS as a CSS escape.
 * The minifier turns "\203A" back into a raw UTF-8 byte sequence, and a server that sends
 * `content-type: text/css` without a charset makes browsers read it as Windows-1252
 * ("â€º" instead of "›"). ASCII-only CSS decodes the same under every charset.
 *
 * @returns {import('vite').Plugin}
 */
export function cssAsciiEscape() {
    /**
     * A whitespace right after an escape is part of the escape, so one more is added when the
     * character was followed by whitespace.
     *
     * @param {string} css
     * @returns {string}
     */
    const escapeCss = (css) =>
        css.replace(
            /[^\x00-\x7f](?=([ \t\n\f\r]?))/gu,
            (char, next) => `\\${char.codePointAt(0).toString(16).padStart(6, '0')}${next ? ' ' : ''}`,
        );

    return {
        name: 'nft-css-ascii-escape',
        enforce: 'post',
        generateBundle(_options, bundle) {
            for (const file of Object.values(bundle)) {
                if (file.type === 'asset' && file.fileName.endsWith('.css') && typeof file.source === 'string') {
                    file.source = escapeCss(file.source);
                }
            }
        },
    };
}
