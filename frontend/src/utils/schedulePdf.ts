import type { WeeklySchedule } from "../api/schedules.ts";
import { buildTimetablePage, type PdfPage } from "./timetablePdf.ts";

/** A one-page PDF file. The page is plain ASCII, so string length is byte length. */
function toPdf({ width, height, operations }: PdfPage): Blob {
    const stream = operations.join("\n");
    const font = (name: string) =>
        `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
    const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [5 0 R] /Count 1 >>",
        font("Helvetica"),
        font("Helvetica-Bold"),
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] ` +
            "/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents 6 0 R >>",
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    ];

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

export function scheduleFileName(schedule: WeeklySchedule): string {
    const parts = [schedule.student.studentId ?? schedule.student.fullName, schedule.term.name];
    const slug = parts
        .join("-")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");
    return `schedule-${slug || "export"}.pdf`;
}

/** Req 49: the student's schedule as a document, the week on one landscape page. */
export function buildSchedulePdf(schedule: WeeklySchedule): Blob {
    return toPdf(buildTimetablePage(schedule));
}
