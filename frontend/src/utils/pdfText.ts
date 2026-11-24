const ASCII_REPLACEMENTS: Record<string, string> = {
    "·": "-",
    "–": "-",
    "—": "-",
    "’": "'",
    "‘": "'",
    "“": '"',
    "”": '"',
    "…": "...",
};

/**
 * PDF strings are written as Latin-1 literals, so anything outside printable
 * ASCII is folded down to a close equivalent. Keeping the output single-byte
 * also means string length equals byte length, which the xref offsets rely on.
 */
function toAscii(value: string): string {
    let result = "";
    for (const char of value) {
        const code = char.charCodeAt(0);
        if (code >= 32 && code <= 126) {
            result += char;
        } else if (ASCII_REPLACEMENTS[char]) {
            result += ASCII_REPLACEMENTS[char];
        }
    }
    return result;
}

/** A value ready to go between the brackets of a PDF string. */
export function pdfString(value: string): string {
    return toAscii(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

// Character widths of the two fonts every PDF reader has, from space to "~",
// in thousandths of the font size (Adobe's Helvetica metrics).
const HELVETICA = [
    278, 278, 355, 556, 556, 889, 667, 222, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
    556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
    611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
    667, 611, 278, 278, 278, 469, 556, 222, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
    222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const HELVETICA_BOLD = [
    278, 333, 474, 556, 556, 889, 722, 278, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
    556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667,
    611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
    667, 611, 333, 278, 333, 584, 556, 278, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
    278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

export function pdfTextWidth(value: string, size: number, bold = false): number {
    const widths = bold ? HELVETICA_BOLD : HELVETICA;
    let total = 0;
    for (const char of toAscii(value)) total += widths[char.charCodeAt(0) - 32];
    return (total * size) / 1000;
}

/** Breaks text into lines no wider than `width`, inside a word only when it must. */
export function wrapPdfText(value: string, width: number, size: number, bold = false): string[] {
    const fits = (text: string) => pdfTextWidth(text, size, bold) <= width;
    const lines: string[] = [];
    let line = "";

    for (const word of toAscii(value).split(/\s+/).filter(Boolean)) {
        const joined = line ? `${line} ${word}` : word;
        if (fits(joined)) {
            line = joined;
            continue;
        }
        if (line) lines.push(line);
        line = "";
        for (const char of word) {
            if (line && !fits(line + char)) {
                lines.push(line);
                line = "";
            }
            line += char;
        }
    }
    if (line) lines.push(line);
    return lines;
}
