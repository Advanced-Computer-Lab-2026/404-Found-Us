// Limits from the backend's zod schema.
export const MAX_CODES = 1000;
const MAX_CODE_CHARS = 200;

// No 0/O or 1/I, which are easy to mix up at a counter. 32 characters, so a
// random byte maps onto them evenly.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A code nobody can guess, such as GUC-7K2Q-M9PX. */
function newCode(): string {
    const letters = Array.from(
        crypto.getRandomValues(new Uint8Array(8)),
        (byte) => ALPHABET[byte % ALPHABET.length],
    ).join("");
    return `GUC-${letters.slice(0, 4)}-${letters.slice(4)}`;
}

/** Makes the list `count` long: keeps the codes it has, then adds or drops at the end. */
export function resizeCodes(codes: string[], count: number): string[] {
    const next = new Set(codes.slice(0, count));
    while (next.size < count) next.add(newCode());
    return [...next];
}

/** One code per line; blank lines ignored. */
export function parseCodes(text: string): string[] {
    return text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
}

/** The first thing wrong with a list of codes, matching the server's rules. */
export function codesProblem(codes: string[]): string | null {
    if (codes.length === 0) return "Add at least one code";
    if (codes.length > MAX_CODES) return `At most ${MAX_CODES} codes at a time`;
    const long = codes.find((code) => code.length > MAX_CODE_CHARS);
    if (long) return `"${long.slice(0, 20)}…" is longer than ${MAX_CODE_CHARS} characters`;
    const seen = new Set<string>();
    for (const code of codes) {
        if (seen.has(code)) return `"${code}" is listed twice`;
        seen.add(code);
    }
    return null;
}
