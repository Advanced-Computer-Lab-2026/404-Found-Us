type Cell = string | number | undefined;

/**
 * A spreadsheet runs a cell that starts like a formula, and answers are typed by
 * respondents, so such text is prefixed with a quote. Real numbers are left alone.
 */
function cell(value: Cell): string {
    if (typeof value === "number") return String(value);
    const text = value ?? "";
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
}

export function toCsv(rows: Cell[][]): string {
    // The byte-order mark makes Excel read the file as UTF-8 (Arabic names, for one).
    return `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}
