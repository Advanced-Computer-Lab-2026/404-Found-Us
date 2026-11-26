import type { ReactNode } from "react";
import { Divider, Group, Stack, Text } from "@mantine/core";
import type { ApprovedPaymentRequest } from "../api/payments.ts";

const money = (amount: number) =>
    `EGP ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** A number in a course's grey detail line, darker so it stands out from its label. */
function Value({ children }: { children: ReactNode }) {
    return (
        <Text span inherit fw={600} c="var(--mantine-color-text)">
            {children}
        </Text>
    );
}

/**
 * Req 88: what an approved extra-hours request costs, course by course: each
 * course's credit hours, the extra hours charged, the price per hour and the
 * subtotal, then the total. Only the extra hours are charged, which can be
 * fewer than the course's credit hours.
 *
 * One compact row per course (name and subtotal, then its labelled values), so
 * a request with up to four courses fits in a popup without scrolling.
 */
export function ExtraHoursCostBreakdown({ request }: { request: ApprovedPaymentRequest }) {
    return (
        <Stack gap={12} aria-label="Courses and cost">
            {request.courses.map((line, index) => {
                // Not filled in when the course has left the catalogue.
                const course = line.course && typeof line.course === "object" ? line.course : null;
                return (
                    <Stack key={course?._id ?? index} gap={2}>
                        <Group justify="space-between" align="flex-start" gap={12} wrap="nowrap">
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
                            <Text fz="sm" fw={600} style={{ whiteSpace: "nowrap" }}>
                                {money(line.subtotal)}
                            </Text>
                        </Group>
                        <Text fz="xs" c="dimmed">
                            {course && (
                                <>
                                    Credit hours <Value>{course.creditHours}</Value> ·{" "}
                                </>
                            )}
                            Extra hours <Value>{line.hours}</Value> ·{" "}
                            <Value>{money(line.pricePerHour)}</Value> / hour
                        </Text>
                    </Stack>
                );
            })}

            <Divider />

            <Group justify="space-between" gap={12} wrap="nowrap">
                <Text fz="sm" fw={700}>
                    Total · {plural(request.totalHours, "extra hour")}
                </Text>
                <Text fz="sm" fw={700} style={{ whiteSpace: "nowrap" }}>
                    {money(request.totalCost)}
                </Text>
            </Group>
        </Stack>
    );
}
