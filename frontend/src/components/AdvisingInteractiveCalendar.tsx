import { Fragment, useMemo, useState } from "react";
import { Alert, Badge, Box, Button, Group, Paper, Stack, Text, Tooltip } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import type {
    AdvisingCourseSlots,
    AdvisingOfferingSlot,
    AdvisingSchedule,
} from "../api/advisingSchedules.ts";

type Course = { course: string; courseCode: string; courseName: string; creditHours: number };
type State = "assigned" | "changing" | "available" | "full" | "conflict";
type SlotEvent = {
    slot: AdvisingOfferingSlot;
    course: Course;
    state: State;
    saved: boolean;
    conflictWith?: string;
};
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const colors = ["#eaf2fb", "#e8f5f0", "#fbecf0", "#f1ebf8", "#fbf1df"];
const borders = ["#3f6f9f", "#4d8979", "#ae5269", "#82619e", "#9a7239"];
const minutes = (time: string) => {
    const [hours, mins] = time.split(":").map(Number);
    return hours * 60 + mins;
};
const clashes = (a: AdvisingOfferingSlot, b: AdvisingOfferingSlot) =>
    a.day === b.day &&
    minutes(a.startTime) < minutes(b.endTime) &&
    minutes(b.startTime) < minutes(a.endTime);
const capacity = (slot: AdvisingOfferingSlot) =>
    typeof slot.remainingCapacity === "number" && Number.isFinite(slot.remainingCapacity)
        ? slot.remainingCapacity
        : Number.isFinite(slot.maxCapacity) && Number.isFinite(slot.assignedCount)
          ? slot.maxCapacity - slot.assignedCount
          : null;
const required = (source: AdvisingCourseSlots, type: AdvisingOfferingSlot["type"]) =>
    source.course.requiredSessionCounts?.[type] ??
    (source.course.requiredSessionTypes.includes(type) ? 1 : 0);
const palette = (courseId: string) => {
    let number = 0;
    for (const char of courseId) number = (number * 31 + char.charCodeAt(0)) >>> 0;
    return { background: colors[number % colors.length], border: borders[number % borders.length] };
};

export function AdvisingInteractiveCalendar({
    schedule,
    catalogue,
    courses,
    activeCourse,
    onSlotClick,
    onAssignedClick,
    changingSlotId,
    busy = false,
    message,
    successMessage,
    prioritySessionType,
}: {
    schedule: AdvisingSchedule;
    catalogue: Record<string, AdvisingCourseSlots>;
    courses: Course[];
    activeCourse: Course | null;
    onSlotClick(slot: AdvisingOfferingSlot): void;
    onAssignedClick(slotId: string): void;
    changingSlotId?: string | null;
    busy?: boolean;
    message?: string | null;
    successMessage?: string | null;
    prioritySessionType?: AdvisingOfferingSlot["type"];
}) {
    const compact = useMediaQuery("(max-width: 48em)");
    const [mobileDay, setMobileDay] = useState("Saturday");
    const saved = useMemo(
        () =>
            schedule.selectedSlots.flatMap((entry) => {
                const slot = catalogue[entry.course]?.offering.slots.find(
                    (item) => String(item.id) === String(entry.slotId),
                );
                const course = courses.find((item) => item.course === entry.course);
                return slot && course ? [{ entry, slot, course }] : [];
            }),
        [schedule.selectedSlots, catalogue, courses],
    );
    const events = useMemo<SlotEvent[]>(() => {
        const current: SlotEvent[] = saved.map(({ entry, slot, course }) => ({
            slot,
            course,
            saved: true,
            state: String(entry.slotId) === String(changingSlotId) ? "changing" : "assigned",
        }));
        const source = activeCourse ? catalogue[activeCourse.course] : undefined;
        if (!activeCourse || !source) return current;
        for (const slot of source.offering.slots) {
            if (saved.some(({ entry }) => String(entry.slotId) === String(slot.id))) continue;
            const assignedOfType = saved.filter(
                ({ entry, slot: selected }) =>
                    entry.course === activeCourse.course &&
                    selected.type === slot.type &&
                    String(entry.slotId) !== String(changingSlotId),
            ).length;
            if (!required(source, slot.type) || assignedOfType >= required(source, slot.type))
                continue;
            const conflict = saved.find(
                ({ entry, slot: selected }) =>
                    String(entry.slotId) !== String(changingSlotId) && clashes(selected, slot),
            );
            const seats = capacity(slot);
            current.push({
                slot,
                course: activeCourse,
                saved: false,
                state: seats !== null && seats <= 0 ? "full" : conflict ? "conflict" : "available",
                conflictWith: conflict
                    ? `${conflict.course.courseCode} · ${conflict.slot.startTime}–${conflict.slot.endTime}`
                    : undefined,
            });
        }
        return current;
    }, [activeCourse, catalogue, changingSlotId, saved]);
    const rows = useMemo(
        () =>
            [
                ...new Map(
                    events.map((event) => [
                        `${event.slot.startTime}|${event.slot.endTime}`,
                        { start: event.slot.startTime, end: event.slot.endTime },
                    ]),
                ).values(),
            ].sort((a, b) => minutes(a.start) - minutes(b.start)),
        [events],
    );
    const visibleDays = compact ? [mobileDay] : DAYS;
    const eventGroups = (day: string, start: string, end: string) => {
        const grouped = new Map<string, SlotEvent[]>();
        events
            .filter(
                (event) =>
                    event.slot.day === day &&
                    event.slot.startTime === start &&
                    event.slot.endTime === end,
            )
            .forEach((event) => {
                const key = `${event.course.course}|${event.slot.type}`;
                grouped.set(key, [...(grouped.get(key) ?? []), event]);
            });
        return [...grouped.values()];
    };
    return (
        <Stack gap="sm">
            <Group gap="xs" justify="space-between" wrap="wrap">
                <Group gap={6}>
                    <Badge color="brand" variant="light">
                        Assigned
                    </Badge>
                    <Badge color="violet" variant="light">
                        Available
                    </Badge>
                    <Badge color="orange" variant="light">
                        Conflict
                    </Badge>
                    <Badge color="gray" variant="light">
                        Full
                    </Badge>
                </Group>
                <Text size="xs" c="dimmed">
                    Select a course, then choose an available group.
                </Text>
            </Group>
            {message && (
                <Alert color="red" title="Changes not saved">
                    {message} Existing assignments remain unchanged.
                </Alert>
            )}
            {successMessage && (
                <Alert color="green" variant="light">
                    {successMessage}
                </Alert>
            )}
            {busy && (
                <Alert color="blue" variant="light">
                    Saving slot selection…
                </Alert>
            )}
            {!activeCourse && (
                <Alert color="blue" variant="light">
                    Choose a course from the list to display all of its available sessions.
                </Alert>
            )}
            {compact && (
                <Group gap={4} wrap="wrap">
                    {DAYS.map((day) => (
                        <Button
                            key={day}
                            size="compact-xs"
                            variant={mobileDay === day ? "filled" : "light"}
                            onClick={() => setMobileDay(day)}
                        >
                            {day.slice(0, 3)}
                        </Button>
                    ))}
                </Group>
            )}
            <Box
                style={{
                    border: "1px solid var(--mantine-color-gray-3)",
                    borderRadius: 10,
                    overflowX: "auto",
                }}
            >
                <Box
                    style={{
                        display: "grid",
                        gridTemplateColumns: `74px repeat(${visibleDays.length}, minmax(${compact ? 250 : 145}px, 1fr))`,
                        minWidth: compact ? 324 : 960,
                    }}
                >
                    <Box p="sm" bg="gray.0">
                        <Text size="xs" fw={700}>
                            Time
                        </Text>
                    </Box>
                    {visibleDays.map((day) => (
                        <Box
                            key={day}
                            p="sm"
                            ta="center"
                            bg="gray.0"
                            style={{ borderLeft: "1px solid var(--mantine-color-gray-3)" }}
                        >
                            <Text size="sm" fw={700}>
                                {day}
                            </Text>
                        </Box>
                    ))}
                    {rows.map((row, index) => (
                        <Fragment key={`${row.start}-${row.end}`}>
                            <Box
                                p={8}
                                style={{
                                    minHeight: 124,
                                    borderTop: "1px solid var(--mantine-color-gray-3)",
                                }}
                            >
                                <Text size="xs" fw={700}>
                                    Slot {index + 1}
                                </Text>
                                <Text size="xs" c="dimmed">
                                    {row.start}
                                </Text>
                                <Text size="xs" c="dimmed">
                                    {row.end}
                                </Text>
                            </Box>
                            {visibleDays.map((day) => (
                                <Box
                                    key={`${day}-${row.start}`}
                                    p={5}
                                    style={{
                                        minHeight: 124,
                                        borderTop: "1px solid var(--mantine-color-gray-3)",
                                        borderLeft: "1px solid var(--mantine-color-gray-3)",
                                    }}
                                >
                                    <Stack gap={5}>
                                        {eventGroups(day, row.start, row.end).map((group) => {
                                            const sample = group[0];
                                            const scheme = palette(sample.course.course);
                                            return (
                                                <Paper
                                                    key={`${sample.course.course}-${sample.slot.type}`}
                                                    p={6}
                                                    radius="sm"
                                                    style={{
                                                        background: scheme.background,
                                                        borderLeft: `3px solid ${scheme.border}`,
                                                    }}
                                                >
                                                    <Text size="xs" fw={700} ta="center" truncate>
                                                        {sample.course.courseCode} ·{" "}
                                                        {sample.slot.type}
                                                    </Text>
                                                    <Text size="xs" ta="center" c="dimmed" truncate>
                                                        {sample.slot.startTime}–
                                                        {sample.slot.endTime}
                                                    </Text>
                                                    <Group grow gap={4} mt={5}>
                                                        {group.map((event) => {
                                                            const seats = capacity(event.slot);
                                                            const disabled =
                                                                busy ||
                                                                event.state === "full" ||
                                                                event.state === "conflict";
                                                            const label = event.saved
                                                                ? "Selected"
                                                                : event.state === "full"
                                                                  ? "Full"
                                                                  : event.state === "conflict"
                                                                    ? "Conflict"
                                                                    : seats === null
                                                                      ? "Available"
                                                                      : `${seats} seats`;
                                                            const details = event.conflictWith
                                                                ? `Conflicts with ${event.conflictWith}`
                                                                : event.slot.room;
                                                            return (
                                                                <Tooltip
                                                                    key={event.slot.id}
                                                                    label={details}
                                                                    withArrow
                                                                >
                                                                    <Button
                                                                        size="compact-xs"
                                                                        variant={
                                                                            event.saved
                                                                                ? "filled"
                                                                                : "outline"
                                                                        }
                                                                        color={
                                                                            event.state ===
                                                                            "conflict"
                                                                                ? "orange"
                                                                                : event.state ===
                                                                                    "full"
                                                                                  ? "gray"
                                                                                  : undefined
                                                                        }
                                                                        disabled={disabled}
                                                                        onClick={() =>
                                                                            event.saved
                                                                                ? onAssignedClick(
                                                                                      String(
                                                                                          event.slot
                                                                                              .id,
                                                                                      ),
                                                                                  )
                                                                                : onSlotClick(
                                                                                      event.slot,
                                                                                  )
                                                                        }
                                                                        style={{
                                                                            borderColor:
                                                                                event.slot.type ===
                                                                                    prioritySessionType &&
                                                                                event.state ===
                                                                                    "available"
                                                                                    ? "var(--mantine-color-violet-6)"
                                                                                    : undefined,
                                                                        }}
                                                                    >
                                                                        <Text size="xs" fw={700}>
                                                                            ✓{" "}
                                                                            {event.slot.groupNumber}
                                                                        </Text>
                                                                        <Text size="10px">
                                                                            {label}
                                                                        </Text>
                                                                    </Button>
                                                                </Tooltip>
                                                            );
                                                        })}
                                                    </Group>
                                                </Paper>
                                            );
                                        })}
                                    </Stack>
                                </Box>
                            ))}
                        </Fragment>
                    ))}
                </Box>
            </Box>
        </Stack>
    );
}
