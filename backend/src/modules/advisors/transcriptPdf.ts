import PDFDocument from "pdfkit";
import type { TermSeason } from "../terms/AcademicTerm.js";

export interface TranscriptData {
    studentId: string;
    fullName: string;
    major: string;
    currentSemester: number;
    gpa: number | null;
    completedHours: number | null;
    assignedAdvisor: { fullName: string; email: string } | null;
    academicYears: string[];
    selectedAcademicYear: string | null;
    terms: {
        season: TermSeason;
        termName: string;
        courses: {
            courseCode: string;
            courseName: string;
            creditHours: number;
            grade: string | null;
            status: string;
        }[];
    }[];
}

const MARGIN = 50;
const ROW_HEIGHT = 20;

// Course table columns; widths add up to the A4 content width (495pt)
const COLUMNS = [
    { label: "Course", width: 80 },
    { label: "Course name", width: 210 },
    { label: "Credit hrs", width: 60 },
    { label: "Grade", width: 50 },
    { label: "Status", width: 95 },
] as const;

function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

// Req 56: render one academic year of a transcript as a PDF
export function renderTranscriptPdf(transcript: TranscriptData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: "A4", margin: MARGIN });
        const chunks: Buffer[] = [];

        doc.on("data", (chunk: Buffer) => chunks.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);

        const contentWidth = doc.page.width - MARGIN * 2;
        const pageBottom = doc.page.height - MARGIN;

        function ensureSpace(height: number) {
            if (doc.y + height > pageBottom) {
                doc.addPage();
            }
        }

        // Header
        doc.font("Helvetica-Bold").fontSize(20).text("Academic Transcript");
        doc.font("Helvetica")
            .fontSize(11)
            .fillColor("#555555")
            .text(`Academic year ${transcript.selectedAcademicYear ?? "—"}`);
        doc.fillColor("#000000").moveDown(1);

        // Student details
        const details: [string, string][] = [
            ["Name", transcript.fullName],
            ["Student ID", transcript.studentId],
            ["Major", transcript.major],
            ["Advisor", transcript.assignedAdvisor?.fullName ?? "Unassigned"],
            ["GPA", transcript.gpa == null ? "—" : transcript.gpa.toFixed(2)],
            [
                "Completed hours",
                transcript.completedHours == null
                    ? "—"
                    : String(transcript.completedHours),
            ],
            ["Current semester", String(transcript.currentSemester)],
        ];

        for (const [label, value] of details) {
            const y = doc.y;
            doc.font("Helvetica-Bold").fontSize(10).text(label, MARGIN, y);
            doc.font("Helvetica").text(value, MARGIN + 120, y);
        }

        doc.moveDown(1);

        if (transcript.terms.length === 0) {
            doc.font("Helvetica")
                .fontSize(11)
                .text("No transcript records found for this academic year.");
        }

        // One table per term: Winter, Spring, Summer, then makeups
        for (const term of transcript.terms) {
            ensureSpace(ROW_HEIGHT * 3 + 20);

            doc.font("Helvetica-Bold")
                .fontSize(13)
                .text(term.termName, MARGIN, doc.y);
            doc.moveDown(0.4);

            drawRow(
                COLUMNS.map((column) => column.label),
                true,
            );

            for (const course of term.courses) {
                ensureSpace(ROW_HEIGHT);
                drawRow(
                    [
                        course.courseCode,
                        course.courseName,
                        String(course.creditHours),
                        course.grade ?? "—",
                        capitalize(course.status),
                    ],
                    false,
                );
            }

            doc.moveDown(1);
        }

        function drawRow(cells: string[], header: boolean) {
            const y = doc.y;

            if (header) {
                doc.rect(MARGIN, y, contentWidth, ROW_HEIGHT).fill("#EEF0F4");
                doc.fillColor("#000000");
            }

            doc.font(header ? "Helvetica-Bold" : "Helvetica").fontSize(9);

            let x = MARGIN;
            COLUMNS.forEach((column, index) => {
                doc.text(cells[index] ?? "", x + 4, y + 6, {
                    width: column.width - 8,
                    height: ROW_HEIGHT - 6,
                    ellipsis: true,
                    lineBreak: false,
                });
                x += column.width;
            });

            doc.moveTo(MARGIN, y + ROW_HEIGHT)
                .lineTo(MARGIN + contentWidth, y + ROW_HEIGHT)
                .strokeColor("#DDDDDD")
                .lineWidth(0.5)
                .stroke();

            doc.x = MARGIN;
            doc.y = y + ROW_HEIGHT;
        }

        doc.end();
    });
}
