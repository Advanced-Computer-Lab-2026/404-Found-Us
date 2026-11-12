import { useMemo, useState } from "react";
import { Alert, Box, Button, Group, Text, Tooltip } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconAlertTriangle, IconCheck } from "@tabler/icons-react";
import type {
    AdvisingCourseSlots,
    AdvisingOfferingSlot,
    AdvisingSchedule,
} from "../api/advisingSchedules.ts";
import { advisingScheduleColor } from "./advisingScheduleColors.ts";
import { ADVISING_SCHEDULE_SLOTS, findAdvisingScheduleSlot } from "./advisingScheduleSlots.ts";

type Course = { course: string; courseCode: string; courseName: string; creditHours: number };
type GroupChoice = { slot: AdvisingOfferingSlot; selected: boolean };
type CourseCell = { key: string; course: Course; day: string; time: string; groups: GroupChoice[] };
type BadSession = { course: Course; slot: AdvisingOfferingSlot };
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const id = (value: unknown) => String(value ?? "");
const sessionLabel = (type: AdvisingOfferingSlot["type"]) =>
    type === "Lecture" ? "Lecture" : type === "Tutorial" ? "Tutorial" : "Lab";
const overlaps = (first: AdvisingOfferingSlot, second: AdvisingOfferingSlot) =>
    first.day === second.day &&
    first.startTime < second.endTime &&
    second.startTime < first.endTime;
const gridKey = (day: string, time: string) => `${day}|${time}`;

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
}) {
    const desktopTimetable = useMediaQuery("(min-width: 80em)");
    const [expandedConflicts, setExpandedConflicts] = useState<Record<string, boolean>>({});
    const { cells, conflicts, unmatched } = useMemo(() => {
        const selectedIds = new Set(schedule.selectedSlots.map((entry) => id(entry.slotId)));
        const selectedSlots = schedule.selectedSlots.flatMap((entry) => {
            const slot = catalogue[id(entry.course)]?.offering.slots.find(
                (candidate) => id(candidate.id) === id(entry.slotId),
            );
            return slot ? [{ courseId: id(entry.course), slot }] : [];
        });
        const cellsByKey = new Map<string, CourseCell>();
        const conflictsByGridKey = new Map<string, CourseCell[]>();
        const bad: BadSession[] = [];
        courses.forEach((course) =>
            catalogue[id(course.course)]?.offering.slots.forEach((slot) => {
                const selected = selectedIds.has(id(slot.id));
                const matchingSlot = findAdvisingScheduleSlot(slot.startTime, slot.endTime);
                if (!matchingSlot) {
                    bad.push({ course, slot });
                    return;
                }
                const active = id(activeCourse?.course) === id(course.course);
                if (!selected && !active) return;
                const hasConflict =
                    !selected &&
                    selectedSlots.some(
                        (assigned) =>
                            assigned.courseId !== id(course.course) &&
                            overlaps(assigned.slot, slot),
                    );
                const key = `${id(course.course)}|${slot.day}|${matchingSlot.label}`;
                const newCell = (): CourseCell => ({
                    key,
                    course,
                    day: slot.day,
                    time: `${matchingSlot.startTime} to ${matchingSlot.endTime}`,
                    groups: [],
                });
                if (hasConflict) {
                    const cellKey = gridKey(slot.day, newCell().time);
                    const conflictsForCell = conflictsByGridKey.get(cellKey) ?? [];
                    const cell =
                        conflictsForCell.find((candidate) => candidate.key === key) ?? newCell();
                    cell.groups.push({ slot, selected });
                    if (!conflictsForCell.includes(cell)) conflictsForCell.push(cell);
                    conflictsByGridKey.set(cellKey, conflictsForCell);
                    return;
                }
                const cell = cellsByKey.get(key) ?? newCell();
                cell.groups.push({ slot, selected });
                cellsByKey.set(key, cell);
            }),
        );
        return {
            cells: Array.from(cellsByKey.values()).sort(
                (first, second) =>
                    Number(second.groups.some((group) => group.selected)) -
                    Number(first.groups.some((group) => group.selected)),
            ),
            conflicts: conflictsByGridKey,
            unmatched: bad,
        };
    }, [activeCourse, catalogue, courses, schedule.selectedSlots]);
    function groupCard(cell: CourseCell, choice: GroupChoice) {
        const color = advisingScheduleColor(cell.course.courseCode || id(cell.course.course));
        const selected = choice.selected || id(choice.slot.id) === id(changingSlotId);
        const seats = Math.max(0, choice.slot.remainingCapacity);
        const full = seats === 0;
        const low = !full && seats <= 5;
        const state = selected
            ? "Selected"
            : full
              ? "Full"
              : low
                ? "Low availability"
                : "Available";
        const status = full ? "Full" : `${seats} ${seats === 1 ? "seat" : "seats"} left`;
        const label = `${cell.course.courseCode}, ${choice.slot.type}, group ${choice.slot.groupNumber}, room ${choice.slot.room}, ${state}, ${status}`;
        return (
            <Tooltip key={id(choice.slot.id)} label={label} withArrow>
                <button
                    type="button"
                    aria-label={label}
                    disabled={busy || (!selected && full)}
                    onClick={() =>
                        selected ? onAssignedClick(id(choice.slot.id)) : onSlotClick(choice.slot)
                    }
                    style={{
                        minWidth: 0,
                        padding: "3px 4px",
                        borderRadius: 5,
                        border: `${selected ? 2 : 1}px solid ${selected ? color.border : "var(--mantine-color-gray-3)"}`,
                        background: selected
                            ? "var(--mantine-color-brand-1)"
                            : full
                              ? "var(--mantine-color-gray-1)"
                              : low
                                ? "var(--mantine-color-orange-0)"
                                : "rgba(255,255,255,.72)",
                        color: full ? "var(--mantine-color-gray-6)" : "inherit",
                        cursor: busy || (!selected && full) ? "not-allowed" : "pointer",
                        opacity: full ? 0.7 : 1,
                        outlineOffset: 2,
                        textAlign: "left",
                        boxShadow: selected ? "0 0 0 1px var(--mantine-color-brand-4)" : undefined,
                    }}
                >
                    <Text
                        component="span"
                        size="xs"
                        fw={700}
                        style={{ display: "block", lineHeight: 1.15 }}
                    >
                        {selected && "✓ "}
                        {sessionLabel(choice.slot.type)} · G{choice.slot.groupNumber}
                    </Text>
                    <Text
                        component="span"
                        size="xs"
                        c={full ? "dimmed" : low ? "orange.8" : "dimmed"}
                        style={{ display: "block", lineHeight: 1.15 }}
                    >
                        {status}
                    </Text>
                </button>
            </Tooltip>
        );
    }
    function courseCard(
        cell: CourseCell,
        conflictCount = 0,
        onToggleConflicts?: () => void,
        conflictsExpanded = false,
    ) {
        const color = advisingScheduleColor(cell.course.courseCode || id(cell.course.course));
        return (
            <Box
                key={cell.key}
                style={{
                    padding: 4,
                    border: `1px solid ${color.border}`,
                    borderRadius: 7,
                    background: color.bg,
                    minWidth: 0,
                }}
            >
                <Group justify="space-between" gap={3} wrap="nowrap">
                    <Text size="xs" fw={750} truncate style={{ color: color.text }}>
                        {cell.course.courseCode}
                    </Text>
                    {conflictCount > 0 && (
                        <Button
                            size="compact-xs"
                            variant="light"
                            color="orange"
                            onClick={onToggleConflicts}
                            aria-label={`${conflictsExpanded ? "Hide" : "Show"} ${conflictCount} conflicting slot${conflictCount === 1 ? "" : "s"}`}
                        >
                            <IconAlertTriangle size={14} />
                        </Button>
                    )}
                </Group>
                <Box
                    mt={3}
                    style={{
                        display: "grid",
                        gridTemplateColumns: `repeat(${Math.min(cell.groups.length, 2)}, minmax(0, 1fr))`,
                        gap: 3,
                    }}
                >
                    {cell.groups.map((choice) => groupCard(cell, choice))}
                </Box>
            </Box>
        );
    }
    return (
        <Box>
            <Text size="sm" fw={700} mb={6}>
                Weekly timetable
            </Text>
            {unmatched.length > 0 && (
                <Alert
                    color="yellow"
                    p="xs"
                    mb={6}
                    title="Sessions that do not match a timetable slot"
                >
                    {unmatched.map(({ course, slot }) => (
                        <Text key={`${id(course.course)}-${id(slot.id)}`} size="xs">
                            {course.courseCode} · {slot.type} G{slot.groupNumber} · {slot.day} ·{" "}
                            {slot.startTime}–{slot.endTime}
                        </Text>
                    ))}
                </Alert>
            )}
            {message && (
                <Alert color="red" p="xs" mb={6}>
                    {message}
                </Alert>
            )}
            {successMessage && (
                <Alert color="teal" p="xs" mb={6} icon={<IconCheck size={14} />}>
                    {successMessage}
                </Alert>
            )}
            <Box
                style={{
                    overflowX: "auto",
                    border: "1px solid var(--mantine-color-gray-3)",
                    borderRadius: 10,
                }}
            >
                <Box
                    style={{
                        width: "100%",
                        minWidth: desktopTimetable ? 0 : 980,
                        display: "grid",
                        gridTemplateColumns: "68px repeat(6, minmax(0, 1fr))",
                    }}
                >
                    <Box
                        style={{
                            padding: 6,
                            background: "var(--mantine-color-gray-0)",
                            borderBottom: "1px solid var(--mantine-color-gray-3)",
                        }}
                    />
                    {DAYS.map((day) => (
                        <Box
                            key={day}
                            style={{
                                padding: "6px 2px",
                                textAlign: "center",
                                background: "var(--mantine-color-gray-0)",
                                borderBottom: "1px solid var(--mantine-color-gray-3)",
                                borderLeft: "1px solid var(--mantine-color-gray-3)",
                            }}
                        >
                            <Text size="sm" fw={700}>
                                {day}
                            </Text>
                        </Box>
                    ))}
                    {ADVISING_SCHEDULE_SLOTS.flatMap((slot) => [
                        <Box
                            key={slot.label}
                            style={{
                                padding: "6px 4px",
                                background: "var(--mantine-color-gray-0)",
                                borderBottom: "1px solid var(--mantine-color-gray-3)",
                            }}
                        >
                            <Text size="xs" fw={700}>
                                {slot.label}
                            </Text>
                            <Text size="10px" c="dimmed">
                                {slot.startTime}
                            </Text>
                            <Text size="10px" c="dimmed">
                                {slot.endTime}
                            </Text>
                        </Box>,
                        ...DAYS.map((day) => (
                            <Box
                                key={`${slot.label}-${day}`}
                                style={{
                                    minHeight: 70,
                                    padding: 3,
                                    borderBottom: "1px solid var(--mantine-color-gray-3)",
                                    borderLeft: "1px solid var(--mantine-color-gray-3)",
                                }}
                            >
                                <Box style={{ display: "grid", gap: 3 }}>
                                    {(() => {
                                        const time = `${slot.startTime} to ${slot.endTime}`;
                                        const key = gridKey(day, time);
                                        const conflictCards = conflicts.get(key) ?? [];
                                        const visibleCards = cells.filter(
                                            (cell) => cell.day === day && cell.time === time,
                                        );
                                        const toggle = () =>
                                            setExpandedConflicts((current) => ({
                                                ...current,
                                                [key]: !current[key],
                                            }));
                                        return (
                                            <>
                                                {visibleCards.map((cell) =>
                                                    courseCard(
                                                        cell,
                                                        cell.groups.some((group) => group.selected)
                                                            ? conflictCards.length
                                                            : 0,
                                                        toggle,
                                                        expandedConflicts[key] ?? false,
                                                    ),
                                                )}
                                                {expandedConflicts[key] &&
                                                    conflictCards.map((cell) => (
                                                        <Box
                                                            key={`conflict-${cell.key}`}
                                                            style={{ opacity: 0.72 }}
                                                        >
                                                            {courseCard(cell)}
                                                        </Box>
                                                    ))}
                                            </>
                                        );
                                    })()}
                                </Box>
                            </Box>
                        )),
                    ])}
                </Box>
            </Box>
        </Box>
    );
}
