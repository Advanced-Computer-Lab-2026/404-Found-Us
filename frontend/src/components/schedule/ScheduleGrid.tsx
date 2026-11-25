import { Fragment, type CSSProperties, type ReactNode } from "react";
import { Box, Flex, Group, Stack, Text } from "@mantine/core";
import type { ScheduleWeekDay, SessionType } from "../../api/schedules.ts";
import { ADVISING_SCHEDULE_SLOTS } from "../advisingScheduleSlots.ts";
import { SCHEDULE_SESSION_STYLES } from "../scheduleSessionStyles.ts";
import "./schedule.css";
import { SLOT_ORDINALS } from "./scheduleWeek.ts";
import { useFitToScreen } from "./useFitToScreen.ts";

/** The key under the timetable, and the gap above it. */
const LEGEND_HEIGHT = 18;
const LEGEND_GAP = 10;
const LINE = "1px solid var(--mantine-color-gray-2)";
const SLOT_LINE = "1px solid var(--mantine-color-gray-1)";

function ScheduleLegend() {
    return (
        <Group gap={16} h={LEGEND_HEIGHT}>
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
 * The week layout behind every timetable in the app: the five teaching slots
 * across, days down. What goes in a cell is up to the caller. A row grows
 * with its content, and the slots share the available width.
 */
export function ScheduleGrid({
    week,
    renderCell,
}: {
    week: ScheduleWeekDay[];
    renderCell: (day: string, slotIndex: number) => ReactNode;
}) {
    const slots = ADVISING_SCHEDULE_SLOTS.length;
    const { ref, rowHeight } = useFitToScreen(week.length, LEGEND_HEIGHT + LEGEND_GAP);

    return (
        <Stack gap={LEGEND_GAP}>
            <Box className="schedule-grid-frame">
                <Box
                    ref={ref}
                    className="schedule-grid"
                    style={
                        {
                            "--schedule-rows": week.length,
                            gridTemplateColumns: `max-content repeat(${slots}, minmax(0, 1fr))`,
                            gridTemplateRows: `auto repeat(${week.length}, minmax(${rowHeight}px, auto))`,
                        } as CSSProperties
                    }
                >
                    {ADVISING_SCHEDULE_SLOTS.map((slot, slotIndex) => (
                        <Stack
                            key={slot.label}
                            gap={0}
                            pb={6}
                            align="center"
                            style={{ gridColumn: slotIndex + 2, gridRow: 1 }}
                        >
                            <Text fz="sm" fw={600} lh={1.3}>
                                {SLOT_ORDINALS[slotIndex]}
                            </Text>
                            <Text fz="var(--schedule-text)" c="dimmed" lh={1.25} ta="center">
                                {slot.startTime}–{slot.endTime}
                            </Text>
                        </Stack>
                    ))}

                    {week.map((day, dayIndex) => (
                        <Fragment key={day.day}>
                            <Flex
                                align="center"
                                justify="flex-end"
                                pr={8}
                                style={{ gridColumn: 1, gridRow: dayIndex + 2 }}
                            >
                                <Text fz="sm" fw={600} lh={1.3}>
                                    <span className="schedule-day-wide">{day.day}</span>
                                    <span className="schedule-day-narrow">
                                        {day.day.slice(0, 3)}
                                    </span>
                                </Text>
                            </Flex>
                            <Flex
                                align="center"
                                justify="center"
                                style={{
                                    gridColumn: `2 / span ${slots}`,
                                    gridRow: dayIndex + 2,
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
                            {ADVISING_SCHEDULE_SLOTS.map((slot, slotIndex) => (
                                <Box
                                    key={slot.label}
                                    className="schedule-grid-cell"
                                    style={{
                                        gridColumn: slotIndex + 2,
                                        gridRow: dayIndex + 2,
                                        borderRight:
                                            slotIndex < slots - 1 && !day.isDayOff
                                                ? SLOT_LINE
                                                : undefined,
                                    }}
                                >
                                    {renderCell(day.day, slotIndex)}
                                </Box>
                            ))}
                        </Fragment>
                    ))}
                </Box>
            </Box>
            <ScheduleLegend />
        </Stack>
    );
}
