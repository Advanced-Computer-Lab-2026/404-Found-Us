import { Fragment, type ReactNode } from "react";
import { Box, Flex, Group, Stack, Text } from "@mantine/core";
import type { ScheduleWeekDay, SessionType } from "../../api/schedules.ts";
import { ADVISING_SCHEDULE_SLOTS } from "../advisingScheduleSlots.ts";
import { SCHEDULE_SESSION_STYLES } from "../scheduleSessionStyles.ts";
import "./schedule.css";
import { useFitToScreen } from "./useFitToScreen.ts";

const ORDINALS = ["1st", "2nd", "3rd", "4th", "5th"];
const LINE = "1px solid var(--mantine-color-gray-2)";
const ROW_LINE = "1px solid var(--mantine-color-gray-1)";

export function ScheduleLegend() {
    return (
        <Group gap={16}>
            {(Object.keys(SCHEDULE_SESSION_STYLES) as SessionType[]).map((type) => (
                <Group key={type} gap={6}>
                    <Box
                        w={10}
                        h={10}
                        style={{
                            borderRadius: 3,
                            background: SCHEDULE_SESSION_STYLES[type].border,
                        }}
                    />
                    <Text fz="xs" c="dimmed">
                        {SCHEDULE_SESSION_STYLES[type].label}
                    </Text>
                </Group>
            ))}
        </Group>
    );
}

/**
 * The week layout behind every timetable in the app: days across, the five
 * teaching slots down. What goes in a cell is up to the caller. A row grows
 * with its content, and the days share the available width.
 */
export function ScheduleGrid({
    week,
    renderCell,
    legend = true,
}: {
    week: ScheduleWeekDay[];
    /** False when the screen shows the legend somewhere else. */
    legend?: boolean;
    renderCell: (day: string, slotIndex: number) => ReactNode;
}) {
    const rows = ADVISING_SCHEDULE_SLOTS.length;
    const { ref, rowHeight } = useFitToScreen(rows);

    return (
        <Stack gap={10}>
            {legend && <ScheduleLegend />}
            <Box className="schedule-grid-frame">
                <Box
                    ref={ref}
                    className="schedule-grid"
                    style={{
                        gridTemplateColumns: `max-content repeat(${week.length}, minmax(0, 1fr))`,
                        gridTemplateRows: `auto repeat(${rows}, minmax(${rowHeight}px, auto))`,
                    }}
                >
                    {week.map((day, dayIndex) => (
                        <Fragment key={day.day}>
                            <Text
                                fz="sm"
                                fw={600}
                                lh={1.3}
                                ta="center"
                                pb={6}
                                style={{ gridColumn: dayIndex + 2, gridRow: 1 }}
                            >
                                {day.day}
                            </Text>
                            <Flex
                                align="center"
                                justify="center"
                                style={{
                                    gridColumn: dayIndex + 2,
                                    gridRow: `2 / span ${rows}`,
                                    background: day.isDayOff
                                        ? "var(--mantine-color-gray-0)"
                                        : "var(--mantine-color-white)",
                                    borderLeft: LINE,
                                    borderTop: LINE,
                                    borderRadius: 12,
                                }}
                            >
                                {day.isDayOff && (
                                    <Text fz="xs" c="dimmed" fw={500}>
                                        Day off
                                    </Text>
                                )}
                            </Flex>
                        </Fragment>
                    ))}

                    {ADVISING_SCHEDULE_SLOTS.map((slot, slotIndex) => (
                        <Fragment key={slot.label}>
                            <Stack
                                gap={2}
                                align="flex-end"
                                pt={6}
                                pr={6}
                                style={{ gridColumn: 1, gridRow: slotIndex + 2 }}
                            >
                                <Text fz="var(--schedule-text)" fw={700}>
                                    {ORDINALS[slotIndex]}
                                </Text>
                                <Text
                                    fz="var(--schedule-text)"
                                    c="dimmed"
                                    lh={1.25}
                                    style={{ whiteSpace: "nowrap" }}
                                >
                                    {slot.startTime}–{slot.endTime}
                                </Text>
                            </Stack>
                            {week.map((day, dayIndex) => (
                                <Box
                                    key={`${slot.label}-${day.day}`}
                                    className="schedule-grid-cell"
                                    style={{
                                        gridColumn: dayIndex + 2,
                                        gridRow: slotIndex + 2,
                                        borderBottom: slotIndex < rows - 1 ? ROW_LINE : undefined,
                                    }}
                                >
                                    {renderCell(day.day, slotIndex)}
                                </Box>
                            ))}
                        </Fragment>
                    ))}
                </Box>
            </Box>
        </Stack>
    );
}
