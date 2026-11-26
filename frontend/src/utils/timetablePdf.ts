import type { ScheduleMeeting, SessionType, WeeklySchedule } from "../api/schedules.ts";
import {
    ADVISING_SCHEDULE_SLOTS,
    findAdvisingScheduleSlot,
} from "../components/advisingScheduleSlots.ts";
import { formatGroup, slotIndexOf } from "../components/schedule/scheduleWeek.ts";
import { SCHEDULE_SESSION_STYLES } from "../components/scheduleSessionStyles.ts";
import { pdfString, pdfTextWidth, wrapPdfText } from "./pdfText.ts";

export interface PdfPage {
    width: number;
    height: number;
    operations: string[];
}

// Landscape A4 in points; y runs up from the bottom of the sheet.
const WIDTH = 842;
const HEIGHT = 595;
const MARGIN = 26;
const HEADING = 44;
const PROJECT_LINE = 14;
const SLOT_NAMES = 32;
const GUTTER = 68;
const LINE_HEIGHT = 1.2;
const CARD_PADDING = 5;
const CARD_BAR = 3;
const CARD_GAP = 3;
const LARGEST_TEXT = 10;
const SMALLEST_TEXT = 4;

type Rgb = [number, number, number];
const BLACK: Rgb = [0.08, 0.08, 0.1];
const GRAY: Rgb = [0.37, 0.39, 0.43];
const LINE: Rgb = [0.88, 0.89, 0.92];
const OFF: Rgb = [0.96, 0.965, 0.973];
const FALLBACK_COLORS: Record<SessionType, { bg: Rgb; border: Rgb }> = {
    lecture: { bg: [0.93, 0.96, 1], border: [0.31, 0.56, 0.94] },
    tutorial: { bg: [1, 0.96, 0.91], border: [0.96, 0.65, 0.14] },
    lab: { bg: [0.92, 0.98, 0.95], border: [0.18, 0.7, 0.42] },
};

/** What a CSS color is on screen now, so the document follows the chosen palette. */
function screenColor(value: string, fallback: Rgb): Rgb {
    const probe = document.createElement("span");
    probe.style.color = value;
    document.body.append(probe);
    const computed = getComputedStyle(probe).color;
    probe.remove();

    const rgb = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)/.exec(computed);
    if (rgb) return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
    const srgb = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(computed);
    return srgb ? [Number(srgb[1]), Number(srgb[2]), Number(srgb[3])] : fallback;
}

const num = (value: number) => value.toFixed(2);
const color = (rgb: Rgb) => rgb.map((part) => part.toFixed(3)).join(" ");

function text(value: string, x: number, y: number, size: number, bold = false, rgb = BLACK) {
    return `q ${color(rgb)} rg BT ${bold ? "/F2" : "/F1"} ${num(size)} Tf ${num(x)} ${num(y)} Td (${pdfString(value)}) Tj ET Q`;
}

function box(x: number, y: number, width: number, height: number, rgb: Rgb) {
    return `q ${color(rgb)} rg ${num(x)} ${num(y)} ${num(width)} ${num(height)} re f Q`;
}

function line(x1: number, y1: number, x2: number, y2: number) {
    return `q ${color(LINE)} RG 0.7 w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S Q`;
}

function roundedPath(x: number, y: number, width: number, height: number, radius: number) {
    const r = Math.min(radius, width / 2, height / 2);
    const k = r * 0.448;
    const right = x + width;
    const top = y + height;
    const at = (...points: number[]) => points.map(num).join(" ");
    return [
        `${at(x + r, y)} m ${at(right - r, y)} l`,
        `${at(right - k, y, right, y + k, right, y + r)} c ${at(right, top - r)} l`,
        `${at(right, top - k, right - k, top, right - r, top)} c ${at(x + r, top)} l`,
        `${at(x + k, top, x, top - k, x, top - r)} c ${at(x, y + r)} l`,
        `${at(x, y + k, x + k, y, x + r, y)} c h`,
    ].join(" ");
}

interface Piece {
    text: string;
    bold?: boolean;
    gray?: boolean;
}
interface CardLine {
    size: number;
    pieces: Piece[];
}
interface Card {
    meeting: ScheduleMeeting;
    lines: CardLine[];
    height: number;
}

/** The same lines as a class on screen, with its whole name. */
function buildCard(meeting: ScheduleMeeting, width: number, size: number): Card {
    const inner = width - CARD_BAR - CARD_PADDING * 2;
    const wrapped = (value: string, piece: Omit<Piece, "text">, lineSize = size): CardLine[] =>
        wrapPdfText(value, inner, lineSize, piece.bold).map((part) => ({
            size: lineSize,
            pieces: [{ ...piece, text: part }],
        }));

    const session = `${SCHEDULE_SESSION_STYLES[meeting.sessionType].label} - ${formatGroup(meeting.groupNumber)}`;
    const together =
        pdfTextWidth(session, size) + size * 0.6 + pdfTextWidth(meeting.location, size, true);
    const lines: CardLine[] = [
        ...wrapped(meeting.courseCode, { bold: true }, size + 1),
        ...wrapped(meeting.courseName, { bold: true }),
        ...(together <= inner
            ? [
                  {
                      size,
                      pieces: [
                          { text: session, gray: true },
                          { text: meeting.location, bold: true },
                      ],
                  },
              ]
            : [...wrapped(session, { gray: true }), ...wrapped(meeting.location, { bold: true })]),
        // The column already says when, unless this class keeps other hours.
        ...(findAdvisingScheduleSlot(meeting.startTime, meeting.endTime)
            ? []
            : wrapped(`${meeting.startTime}-${meeting.endTime}`, {})),
    ];
    const height = lines.reduce((sum, item) => sum + item.size * LINE_HEIGHT, 0) + CARD_PADDING * 2;
    return { meeting, lines, height };
}

function cellHeight(cards: Card[]): number {
    return cards.reduce((sum, card) => sum + card.height + CARD_GAP, CARD_GAP);
}

/** Equal rows filling the page, except that a row needing more takes it from the others. */
function shareHeight(needed: number[], available: number): number[] {
    const tall = new Set<number>();
    for (;;) {
        const used = [...tall].reduce((sum, index) => sum + needed[index], 0);
        const share = (available - used) / Math.max(1, needed.length - tall.size);
        const next = needed.findIndex((height, index) => !tall.has(index) && height > share);
        if (next === -1) return needed.map((height, index) => (tall.has(index) ? height : share));
        tall.add(next);
    }
}

/** The week as a full landscape page. A bachelor project has no class in it, so it is named above. */
export function buildTimetablePage(schedule: WeeklySchedule): PdfPage {
    const { week, meetings } = schedule;
    const projects = schedule.bachelorProjects ?? [];
    const operations: string[] = [];
    const colors = Object.fromEntries(
        (Object.keys(FALLBACK_COLORS) as SessionType[]).map((type) => [
            type,
            {
                bg: screenColor(SCHEDULE_SESSION_STYLES[type].bg, FALLBACK_COLORS[type].bg),
                border: screenColor(
                    SCHEDULE_SESSION_STYLES[type].border,
                    FALLBACK_COLORS[type].border,
                ),
            },
        ]),
    ) as Record<SessionType, { bg: Rgb; border: Rgb }>;

    // Heading, with the legend on the right when there is a week to explain.
    const headingY = HEIGHT - MARGIN - 14;
    operations.push(text("Weekly timetable", MARGIN, headingY, 16, true));
    operations.push(
        text(
            [
                schedule.student.fullName,
                schedule.student.studentId,
                schedule.student.major,
                schedule.term.name,
                schedule.statusLabel,
            ]
                .filter(Boolean)
                .join(" · "),
            MARGIN,
            headingY - 15,
            9.5,
            false,
            GRAY,
        ),
    );
    projects.forEach((project, index) => {
        operations.push(
            text(
                `Bachelor project: ${project.courseCode} ${project.courseName}`,
                MARGIN,
                headingY - 15 - (index + 1) * PROJECT_LINE,
                9.5,
                true,
            ),
        );
    });
    const heading = HEADING + projects.length * PROJECT_LINE;

    if (schedule.projectOnly || week.length === 0) {
        operations.push(
            text(
                "There are no taught classes in this schedule. Project meetings are arranged with the instructor.",
                MARGIN,
                HEIGHT - MARGIN - heading - 16,
                11,
                false,
                GRAY,
            ),
        );
        return { width: WIDTH, height: HEIGHT, operations };
    }

    let legendX = WIDTH - MARGIN;
    for (const type of (Object.keys(SCHEDULE_SESSION_STYLES) as SessionType[]).reverse()) {
        const { label } = SCHEDULE_SESSION_STYLES[type];
        legendX -= pdfTextWidth(label, 9);
        operations.push(text(label, legendX, headingY, 9, false, GRAY));
        legendX -= 12;
        operations.push(box(legendX, headingY - 0.5, 8, 8, colors[type].border));
        legendX -= 14;
    }

    const left = MARGIN + GUTTER;
    const slotWidth = (WIDTH - MARGIN - left) / ADVISING_SCHEDULE_SLOTS.length;
    const gridTop = HEIGHT - MARGIN - heading - SLOT_NAMES;
    const gridHeight = gridTop - MARGIN;

    // The largest text with which the whole week fits on the page.
    const cardWidth = slotWidth - CARD_GAP * 2;
    const layOut = (size: number) =>
        week.map(({ day }) =>
            ADVISING_SCHEDULE_SLOTS.map((_, slotIndex) =>
                meetings
                    .filter(
                        (meeting) =>
                            meeting.day === day && slotIndexOf(meeting.startTime) === slotIndex,
                    )
                    .map((meeting) => buildCard(meeting, cardWidth, size)),
            ),
        );
    const heightsOf = (cells: Card[][][]) =>
        cells.map((row) => Math.max(0, ...row.map((cards) => cellHeight(cards))));

    let size = LARGEST_TEXT;
    let cells = layOut(size);
    while (
        size > SMALLEST_TEXT &&
        heightsOf(cells).reduce((sum, height) => sum + height, 0) > gridHeight
    ) {
        size -= 0.5;
        cells = layOut(size);
    }
    const rowHeights = shareHeight(heightsOf(cells), gridHeight);

    ADVISING_SCHEDULE_SLOTS.forEach((slot, slotIndex) => {
        const center = left + (slotIndex + 0.5) * slotWidth;
        const time = `${slot.startTime}-${slot.endTime}`;
        operations.push(
            text(
                slot.label,
                center - pdfTextWidth(slot.label, 10.5, true) / 2,
                gridTop + 18,
                10.5,
                true,
            ),
            text(time, center - pdfTextWidth(time, 9) / 2, gridTop + 6, 9, false, GRAY),
        );
    });
    operations.push(line(left, gridTop, WIDTH - MARGIN, gridTop));

    let rowTop = gridTop;
    cells.forEach((row, dayIndex) => {
        const rowHeight = rowHeights[dayIndex];
        const { day, isDayOff } = week[dayIndex];
        const middle = rowTop - rowHeight / 2;
        operations.push(text(day, MARGIN, middle - 3.5, 10.5, true));
        if (isDayOff) {
            const label = "Day off";
            operations.push(
                box(left, rowTop - rowHeight, WIDTH - MARGIN - left, rowHeight, OFF),
                text(
                    label,
                    (left + WIDTH - MARGIN - pdfTextWidth(label, 10)) / 2,
                    middle - 3.5,
                    10,
                    false,
                    GRAY,
                ),
            );
        } else {
            for (let slot = 1; slot < row.length; slot += 1) {
                const x = left + slot * slotWidth;
                operations.push(line(x, rowTop - rowHeight, x, rowTop));
            }
        }
        operations.push(line(MARGIN, rowTop - rowHeight, WIDTH - MARGIN, rowTop - rowHeight));

        row.forEach((cards, slotIndex) => {
            const x = left + slotIndex * slotWidth + CARD_GAP;
            // The cards share what their row has beyond what they need.
            const spare = (rowHeight - cellHeight(cards)) / Math.max(1, cards.length);
            let cardTop = rowTop - CARD_GAP;
            for (const card of cards) {
                const height = card.height + spare;
                const { bg, border } = colors[card.meeting.sessionType];
                operations.push(
                    `q ${roundedPath(x, cardTop - height, cardWidth, height, 5)} W n`,
                    box(x, cardTop - height, cardWidth, height, bg),
                    box(x, cardTop - height, CARD_BAR, height, border),
                    "Q",
                );
                let y = cardTop - CARD_PADDING;
                for (const item of card.lines) {
                    y -= item.size * LINE_HEIGHT;
                    let textX = x + CARD_BAR + CARD_PADDING;
                    for (const piece of item.pieces) {
                        operations.push(
                            text(
                                piece.text,
                                textX,
                                y + item.size * 0.28,
                                item.size,
                                piece.bold,
                                piece.gray ? GRAY : BLACK,
                            ),
                        );
                        textX += pdfTextWidth(piece.text, item.size, piece.bold) + item.size * 0.6;
                    }
                }
                cardTop -= height + CARD_GAP;
            }
        });
        rowTop -= rowHeight;
    });
    operations.push(line(left, MARGIN, left, gridTop));
    operations.push(line(WIDTH - MARGIN, MARGIN, WIDTH - MARGIN, gridTop));

    return { width: WIDTH, height: HEIGHT, operations };
}
