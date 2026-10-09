import type { RegisteredCourse } from "../api/scheduleCourses.ts";
import type { ScheduleMeeting, SessionType, WeeklySchedule } from "../api/schedules.ts";

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 48;
const RIGHT_EDGE = PAGE_WIDTH - MARGIN;

const SESSION_ORDER: SessionType[] = ["lecture", "tutorial", "lab"];
const SESSION_LABELS: Record<SessionType, string> = {
    lecture: "Lecture",
    tutorial: "Tutorial",
    lab: "Lab",
};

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
function pdfString(value: string): string {
    let result = "";
    for (const char of value) {
        const code = char.charCodeAt(0);
        if (code >= 32 && code <= 126) {
            result += char;
        } else if (ASCII_REPLACEMENTS[char]) {
            result += ASCII_REPLACEMENTS[char];
        }
    }
    return result.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function truncate(value: string, maxChars: number): string {
    return value.length <= maxChars ? value : `${value.slice(0, maxChars - 1)}…`;
}

interface TextOptions {
    size?: number;
    bold?: boolean;
    x?: number;
    gray?: boolean;
}

interface Cell extends TextOptions {
    text: string;
    maxChars?: number;
}

class PdfBuilder {
    private readonly pages: string[][] = [];
    private current: string[] = [];
    private y = PAGE_HEIGHT - MARGIN;

    constructor() {
        this.pages.push(this.current);
    }

    private addPage() {
        this.current = [];
        this.pages.push(this.current);
        this.y = PAGE_HEIGHT - MARGIN;
    }

    private reserve(height: number) {
        if (this.y - height < MARGIN) this.addPage();
    }

    private draw(text: string, options: TextOptions) {
        const { size = 10, bold = false, x = MARGIN, gray = false } = options;
        const font = bold ? "/F2" : "/F1";
        const color = gray ? "0.42 0.45 0.5" : "0 0 0";
        this.current.push(
            `q ${color} rg BT ${font} ${size} Tf ${x} ${this.y.toFixed(2)} Td (${pdfString(text)}) Tj ET Q`,
        );
    }

    line(text: string, options: TextOptions = {}) {
        const size = options.size ?? 10;
        this.reserve(size * 1.6);
        this.draw(text, options);
        this.y -= size * 1.6;
    }

    row(cells: Cell[], shared: TextOptions = {}) {
        const size = shared.size ?? 10;
        this.reserve(size * 1.6);
        for (const cell of cells) {
            this.draw(cell.maxChars ? truncate(cell.text, cell.maxChars) : cell.text, {
                ...shared,
                ...cell,
            });
        }
        this.y -= size * 1.6;
    }

    gap(height: number) {
        this.y -= height;
    }

    rule() {
        this.reserve(10);
        this.y -= 4;
        this.current.push(
            `q 0.85 0.87 0.9 RG 0.8 w ${MARGIN} ${this.y.toFixed(2)} m ${RIGHT_EDGE} ${this.y.toFixed(2)} l S Q`,
        );
        this.y -= 10;
    }

    toBlob(): Blob {
        const objects: string[] = [];
        const pageCount = this.pages.length;
        const firstPageObject = 5;
        const kids = Array.from(
            { length: pageCount },
            (_, index) => `${firstPageObject + index * 2} 0 R`,
        ).join(" ");

        objects.push("<< /Type /Catalog /Pages 2 0 R >>");
        objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>`);
        objects.push(
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        );
        objects.push(
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
        );

        this.pages.forEach((operations, index) => {
            const contentObject = firstPageObject + index * 2 + 1;
            objects.push(
                `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
                    `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObject} 0 R >>`,
            );
            const stream = operations.join("\n");
            objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
        });

        let pdf = "%PDF-1.4\n";
        const offsets: number[] = [];
        objects.forEach((body, index) => {
            offsets.push(pdf.length);
            pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
        });

        const xrefStart = pdf.length;
        pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
        for (const offset of offsets) {
            pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
        }
        pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

        return new Blob([pdf], { type: "application/pdf" });
    }
}

function sessionsFor(
    meetings: ScheduleMeeting[],
    courseCode: string,
    sessionType: SessionType,
): ScheduleMeeting[] {
    return meetings
        .filter(
            (meeting) => meeting.courseCode === courseCode && meeting.sessionType === sessionType,
        )
        .sort((a, b) => a.day.localeCompare(b.day) || a.startTime.localeCompare(b.startTime));
}

export function scheduleFileName(schedule: WeeklySchedule): string {
    const parts = [schedule.student.studentId ?? schedule.student.fullName, schedule.term.name];
    const slug = parts
        .join("-")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");
    return `schedule-${slug || "export"}.pdf`;
}

/** A printable course schedule: registered courses, credit totals, and every assigned session. */
export function buildSchedulePdf(input: {
    schedule: WeeklySchedule;
    courses: RegisteredCourse[];
    totalCreditHours: number;
}): Blob {
    const { schedule, courses, totalCreditHours } = input;
    const pdf = new PdfBuilder();

    pdf.line("Course schedule", { size: 18, bold: true });
    pdf.line(
        [schedule.student.fullName, schedule.student.studentId, schedule.student.major]
            .filter(Boolean)
            .join(" · "),
        { size: 10, gray: true },
    );
    pdf.line(`${schedule.term.name} · ${schedule.statusLabel}`, { size: 10, gray: true });
    if (schedule.daysOff.length > 0) {
        pdf.line(`Days off: ${schedule.daysOff.join(", ")}`, { size: 10, gray: true });
    }
    pdf.rule();

    pdf.line("Registered courses", { size: 13, bold: true });
    pdf.row(
        [
            { text: "Course", x: MARGIN },
            { text: "Title", x: 130 },
            { text: "Credit hours", x: 460 },
        ],
        { size: 9, bold: true, gray: true },
    );
    for (const course of courses) {
        pdf.row([
            { text: course.courseCode, x: MARGIN, bold: true },
            { text: course.courseName, x: 130, maxChars: 62 },
            { text: course.creditHours === null ? "—" : String(course.creditHours), x: 460 },
        ]);
    }
    pdf.gap(4);
    pdf.line(`Total registered credit hours: ${totalCreditHours}`, { size: 12, bold: true });
    pdf.rule();

    pdf.line("Assigned sessions", { size: 13, bold: true });
    for (const course of courses) {
        pdf.gap(4);
        pdf.line(`${course.courseCode} · ${course.courseName}`, { size: 11, bold: true });
        for (const sessionType of SESSION_ORDER) {
            const sessions = sessionsFor(schedule.meetings, course.courseCode, sessionType);
            if (sessions.length === 0) {
                pdf.row(
                    [
                        { text: SESSION_LABELS[sessionType], x: 56, bold: true },
                        { text: "Not assigned", x: 130, gray: true },
                    ],
                    { size: 10 },
                );
                continue;
            }
            for (const session of sessions) {
                pdf.row(
                    [
                        { text: SESSION_LABELS[sessionType], x: 56, bold: true },
                        { text: `${session.day} ${session.startTime}-${session.endTime}`, x: 130 },
                        { text: session.location, x: 280, maxChars: 14 },
                        { text: `Group ${session.groupNumber}`, x: 350 },
                        { text: session.instructor ?? "TBA", x: 420, maxChars: 24 },
                    ],
                    { size: 10 },
                );
            }
        }
    }

    return pdf.toBlob();
}
