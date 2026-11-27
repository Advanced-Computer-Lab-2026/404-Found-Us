import { AcademicTerm } from "../../modules/terms/AcademicTerm.js";
import { TermSchema } from "../../../../shared/src/schemas/term.js";

/**
 * Term years and names for the evaluation database.
 *
 * shiftTermsOneYear - right after the base data: every term moves one academic year later,
 *   so the active term becomes Winter 2026/2027 and all history keeps its order. Everything
 *   points at terms by id, so nothing else has to move.
 * renameTermsSeasonYear - last step: every term is named "Season Year". Winter takes the
 *   year it starts in, the other seasons the year they happen in: 2026/2027 -> Winter 2026,
 *   Spring 2027, Summer 2027, First Makeup 2027.
 */

const DAY = 24 * 60 * 60 * 1000;
const YEAR = 365 * DAY;
// [month (0-based), day] of start and end, in the year of the term's name.
// An end month before the start month falls in the next calendar year (Winter).
const CALENDAR: Record<string, [[number, number], [number, number]]> = {
    Winter: [[8, 20], [0, 31]], // 20 Sep - 31 Jan
    Fall: [[8, 20], [0, 31]],
    Spring: [[1, 10], [5, 10]], // 10 Feb - 10 Jun
    "First Makeup": [[5, 14], [5, 30]], // 14 Jun - 30 Jun
    Summer: [[6, 5], [7, 31]], // 5 Jul - 31 Aug
    "Second Makeup": [[8, 1], [8, 15]], // 1 Sep - 15 Sep
};
const DATE_FIELDS = [
    "termStart",
    "termEnd",
    "teachingStart",
    "teachingEnd",
    "advisingDeadline",
    "swapDeadline",
] as const;

export function termName(season: string, academicYear: string): string {
    const [start, end] = academicYear.split("/");
    return `${season} ${season === "Winter" ? start : end}`;
}

export async function shiftTermsOneYear(): Promise<void> {
    // Latest year first, so a moved term never collides with the (academicYear, season) index.
    const terms = (await AcademicTerm.find({ academicYear: { $exists: true } })).sort((a, b) =>
        String(b.academicYear).localeCompare(String(a.academicYear)),
    );
    for (const term of terms) {
        const [start = 0, end = 0] = String(term.academicYear).split("/").map(Number);
        term.academicYear = `${start + 1}/${end + 1}`;
        for (const field of DATE_FIELDS) {
            const value = term.get(field) as Date | undefined;
            if (value) term.set(field, new Date(value.getTime() + YEAR));
        }
        await term.save();
    }
    const active = await AcademicTerm.findOne({ isActive: true });
    console.log(`Terms moved one year later; active term is ${active?.season} ${active?.academicYear}`);
}

export async function renameTermsSeasonYear(): Promise<void> {
    const terms = await AcademicTerm.find({ academicYear: { $exists: true } });
    for (const term of terms) {
        if (!term.season || !term.academicYear) continue;
        term.name = termName(term.season, term.academicYear);
        // Terms without dates cannot be saved in Term Management. Give each a calendar that
        // meets every TermSchema rule; terms that already have dates keep them.
        if (!term.termStart) {
            const year = Number(term.name.slice(-4));
            const [from, to] = CALENDAR[term.season] ?? CALENDAR.Winter!;
            const termStart = new Date(Date.UTC(year, from[0], from[1]));
            const termEnd = new Date(Date.UTC(to[0] < from[0] ? year + 1 : year, to[0], to[1]));
            const length = termEnd.getTime() - termStart.getTime();
            const deadline = new Date(Math.min(termStart.getTime() + 14 * DAY, termEnd.getTime()));
            term.set({
                termStart,
                termEnd,
                teachingStart: new Date(termStart.getTime() + length * 0.05),
                teachingEnd: new Date(termEnd.getTime() - length * 0.1),
                advisingDeadline: deadline,
                swapDeadline: deadline,
            });
        }
        await term.save();
    }
    // The same check the Term Management edit route runs before saving.
    const refused = terms.flatMap((t) => {
        const result = TermSchema.safeParse(t.toObject());
        return result.success
            ? []
            : [`${t.name}: ${result.error.issues.map((i) => i.message).join("; ")}`];
    });
    if (refused.length) console.log(`Terms Term Management would refuse:\n  ${refused.join("\n  ")}`);
    console.log(
        `Terms: ${terms.map((t) => `${t.name}${t.isActive ? " (active)" : ""}`).sort().join(", ")}`,
    );
}
