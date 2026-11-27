import type { ReactNode } from "react";
import { Divider, Group, Stack, Text } from "@mantine/core";
import type { ApprovedPaymentRequest } from "../api/payments.ts";

const money = (amount: number) =>
    `EGP ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Just the digits, for the "3,200.00 + 1,600.00 =" line, where EGP is said once. */
const digits = (value: number) =>
    value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Amounts line up on their right edge, digit under digit. */
const NUMBERS = { fontVariantNumeric: "tabular-nums" } as const;

/**
 * A figure in the sum: dark and heavy, so it carries over its label. It never
 * breaks across lines, so a narrow card wraps between the terms of the sum
 * rather than inside an amount.
 */
function Value({ children }: { children: ReactNode }) {
    return (
        <Text
            span
            inherit
            fw={700}
            c="var(--mantine-color-text)"
            style={{ whiteSpace: "nowrap" }}
        >
            {children}
        </Text>
    );
}

/** The × and = of the sum: quiet, with room either side so the terms read apart. */
function Operator({ children }: { children: ReactNode }) {
    return (
        <Text span inherit fw={400} c="dimmed" mx={10}>
            {children}
        </Text>
    );
}

/**
 * One term of the sum: its figure and the unit that belongs to it, held together
 * so a narrow card breaks between the terms and never inside one.
 */
function Term({ figure, unit }: { figure: ReactNode; unit: string }) {
    return (
        <Text span inherit style={{ whiteSpace: "nowrap" }}>
            <Value>{figure}</Value>
            <Text span inherit c="dimmed">
                {" "}
                {unit}
            </Text>
        </Text>
    );
}

/**
 * Req 88: what an approved extra-hours request costs, course by course, with the
 * sum written out: each course's extra hours × the price per hour = its subtotal,
 * and the subtotals added into the total. Only the extra hours are charged, which
 * can be fewer than the course's credit hours.
 */
export function ExtraHoursCostBreakdown({
    request,
    showCourseDetails = true,
}: {
    request: ApprovedPaymentRequest;
    /**
     * The course's name and its credit hours above each sum. Off where the
     * courses are already named above the breakdown, as in the card the student
     * opens from the table: each sum then stands on its own.
     */
    showCourseDetails?: boolean;
}) {
    return (
        <Stack gap={18} aria-label="Courses and cost">
            {request.courses.map((line, index) => {
                // Not filled in when the course has left the catalogue.
                const course = line.course && typeof line.course === "object" ? line.course : null;
                return (
                    <Stack key={course?._id ?? index} gap={8}>
                        {showCourseDetails && (
                            <Text fz="sm" style={{ minWidth: 0 }}>
                                <Text span inherit fw={700}>
                                    {course?.courseCode ?? "Unavailable course"}
                                </Text>
                                {course?.courseName ? ` ${course.courseName}` : ""}
                                <Text span inherit c="dimmed">
                                    {" "}
                                    · {line.isRepeated ? "Repeated" : "New"}
                                </Text>
                            </Text>
                        )}
                        {showCourseDetails && course && (
                            <Text fz="xs" c="dimmed" style={NUMBERS}>
                                Credit hours{" "}
                                <Text span inherit fw={600} c="var(--mantine-color-text)">
                                    {course.creditHours}
                                </Text>
                            </Text>
                        )}
                        {/* The sum itself: hours × price on the left, = subtotal on the
                            right, which drops to its own line where the card is too
                            narrow to hold the whole sum. */}
                        <Group justify="space-between" align="baseline" gap={16} wrap="wrap">
                            <Text fz="md" style={NUMBERS}>
                                <Term
                                    figure={line.hours}
                                    unit={line.hours === 1 ? "extra hour" : "extra hours"}
                                />
                                <Operator>×</Operator>
                                <Term figure={money(line.pricePerHour)} unit="/ hour" />
                            </Text>
                            <Text fz="md" ml="auto" style={{ whiteSpace: "nowrap", ...NUMBERS }}>
                                <Operator>=</Operator>
                                <Value>{money(line.subtotal)}</Value>
                            </Text>
                        </Group>
                    </Stack>
                );
            })}

            <Divider />

            {/* The subtotals added up; with one course there is nothing to add. */}
            <Group justify="space-between" align="flex-end" gap={16} wrap="nowrap">
                <Text fz="md" fw={700}>
                    Total
                </Text>
                <Stack gap={0} align="flex-end">
                    {request.courses.length > 1 && (
                        <Text fz="xs" c="dimmed" ta="right" style={NUMBERS}>
                            {request.courses.map((line) => digits(line.subtotal)).join(" + ")} =
                        </Text>
                    )}
                    <Text fz="lg" fw={700} style={{ whiteSpace: "nowrap", ...NUMBERS }}>
                        {money(request.totalCost)}
                    </Text>
                </Stack>
            </Group>
        </Stack>
    );
}
