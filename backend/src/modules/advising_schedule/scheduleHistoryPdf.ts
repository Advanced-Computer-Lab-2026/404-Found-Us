import PDFDocument from "pdfkit";

export interface ScheduleHistoryPdfRow {
    dateTime: Date;
    studentId: string;
    studentName: string | null;
    action: string;
    scheduleVersion: number;
    staffFullName: string;
    staffEmail: string;
    staffRole: string;
    reason: string | null;
}

export interface ScheduleHistoryPdfInput {
    rows: ScheduleHistoryPdfRow[];
    /** Matching entries before the export limit was applied. */
    total: number;
    /** The search and filters in words, e.g. "Action: Reopened". */
    filters: string[];
    /** IANA zone of the person exporting, so times match what they see on screen. */
    timeZone?: string;
}

/** Any exported table (Req 126, Req 127): title lines, columns and the rows' cell text. */
export interface TablePdfInput {
    title: string;
    subtitle: string;
    /** Widths must add up to the landscape A4 content width (770pt). */
    columns: readonly { label: string; width: number }[];
    /** One array of cell text per row, in column order. */
    rows: string[][];
    /** Matching rows before the export limit was applied. */
    total: number;
    /** Singular and plural word for a row, e.g. ["entry", "entries"]. */
    unit: readonly [string, string];
    /** The search and filters in words. */
    filters: string[];
    /** Shown when there are no rows. */
    emptyText: string;
    /** IANA zone of the person exporting, for the "Generated" time. */
    timeZone?: string;
}

const MARGIN = 36;
const CELL_PADDING = 4;
const FONT_SIZE = 8.5;
const MIN_ROW_HEIGHT = 20;
const MAX_ROW_HEIGHT = 260;

// Widths add up to the landscape A4 content width (770pt).
const COLUMNS = [
    { label: "Date & time", width: 96 },
    { label: "Student ID", width: 62 },
    { label: "Student", width: 112 },
    { label: "Action", width: 58 },
    { label: "Version", width: 44 },
    { label: "Staff member", width: 110 },
    { label: "GUC email", width: 128 },
    { label: "Role", width: 60 },
    { label: "Reopening reason", width: 100 },
] as const;

/** The date-and-time format used in exports, in the exporter's time zone. */
export function exportDateFormat(timeZone?: string, withTime = true): Intl.DateTimeFormat {
    return new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        ...(withTime ? { timeStyle: "short" as const } : {}),
        ...(timeZone ? { timeZone } : {}),
    });
}

// Req 126 and Req 127: a table as a landscape PDF, with the header row repeated on
// every page and page numbers at the bottom.
export function renderTablePdf(input: TablePdfInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({
            size: "A4",
            layout: "landscape",
            margin: MARGIN,
            bufferPages: true,
        });
        const chunks: Buffer[] = [];

        doc.on("data", (chunk: Buffer) => chunks.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);

        const contentWidth = doc.page.width - MARGIN * 2;
        const pageBottom = doc.page.height - MARGIN - 14;
        const formatDate = exportDateFormat(input.timeZone);
        const [singular, plural] = input.unit;

        doc.font("Helvetica-Bold").fontSize(18).text(input.title);
        doc.font("Helvetica")
            .fontSize(10)
            .fillColor("#555555")
            .text(input.subtitle)
            .text(`Filters: ${input.filters.length ? input.filters.join("  |  ") : "none"}`)
            .text(
                `${input.total} ${input.total === 1 ? singular : plural}` +
                    `  |  Generated ${formatDate.format(new Date())}` +
                    (input.timeZone ? ` (${input.timeZone})` : ""),
            );
        if (input.rows.length < input.total) {
            doc.text(`Showing the ${input.rows.length} most recent ${plural}.`);
        }
        doc.fillColor("#000000").moveDown(0.8);

        function drawRow(cells: string[], header: boolean) {
            doc.font(header ? "Helvetica-Bold" : "Helvetica").fontSize(FONT_SIZE);

            const textHeight = Math.max(
                ...input.columns.map((column, index) =>
                    doc.heightOfString(cells[index] ?? "", {
                        width: column.width - CELL_PADDING * 2,
                    }),
                ),
            );
            const height = Math.min(
                Math.max(textHeight + CELL_PADDING * 2 + 2, MIN_ROW_HEIGHT),
                MAX_ROW_HEIGHT,
            );

            // A row never splits across pages; the header repeats on each page.
            if (!header && doc.y + height > pageBottom) {
                doc.addPage();
                drawRow(
                    input.columns.map((column) => column.label),
                    true,
                );
                doc.font("Helvetica").fontSize(FONT_SIZE);
            }

            const y = doc.y;
            if (header) {
                doc.rect(MARGIN, y, contentWidth, height).fill("#EEF0F4");
                doc.fillColor("#000000");
            }

            let x = MARGIN;
            input.columns.forEach((column, index) => {
                doc.text(cells[index] ?? "", x + CELL_PADDING, y + CELL_PADDING + 1, {
                    width: column.width - CELL_PADDING * 2,
                    height: height - CELL_PADDING * 2,
                    ellipsis: true,
                });
                x += column.width;
            });

            doc.moveTo(MARGIN, y + height)
                .lineTo(MARGIN + contentWidth, y + height)
                .strokeColor("#DDDDDD")
                .lineWidth(0.5)
                .stroke();

            doc.x = MARGIN;
            doc.y = y + height;
        }

        drawRow(
            input.columns.map((column) => column.label),
            true,
        );

        if (input.rows.length === 0) {
            doc.moveDown(0.8).font("Helvetica").fontSize(10).text(input.emptyText, MARGIN);
        }

        for (const row of input.rows) {
            drawRow(row, false);
        }

        // Page numbers. The bottom margin is lifted while writing them, because
        // text placed inside a margin would otherwise start a new page.
        const pages = doc.bufferedPageRange();
        for (let index = 0; index < pages.count; index += 1) {
            doc.switchToPage(pages.start + index);
            doc.page.margins.bottom = 0;
            doc.font("Helvetica")
                .fontSize(8)
                .fillColor("#777777")
                .text(`Page ${index + 1} of ${pages.count}`, MARGIN, doc.page.height - 26, {
                    width: contentWidth,
                    align: "right",
                    lineBreak: false,
                });
        }

        doc.end();
    });
}

// Req 126: the schedule activity history as a PDF, one line per action.
export function renderScheduleHistoryPdf(input: ScheduleHistoryPdfInput): Promise<Buffer> {
    const formatDate = exportDateFormat(input.timeZone);
    return renderTablePdf({
        title: "Schedule history",
        subtitle: "Processing and reopening actions on advising schedules",
        columns: COLUMNS,
        rows: input.rows.map((row) => [
            formatDate.format(row.dateTime),
            row.studentId,
            row.studentName ?? "-",
            row.action,
            `v${row.scheduleVersion}`,
            row.staffFullName,
            row.staffEmail,
            row.staffRole,
            row.reason ?? "-",
        ]),
        total: input.total,
        unit: ["entry", "entries"],
        filters: input.filters,
        emptyText: "No history entries match.",
        timeZone: input.timeZone,
    });
}
