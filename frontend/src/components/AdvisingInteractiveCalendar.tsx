import { useMemo, useState } from "react";
import { Alert, Box, Button, Group, Loader, Text, Tooltip } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconArrowsShuffle, IconCheck } from "@tabler/icons-react";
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
    loading = false,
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
    loading?: boolean;
    message?: string | null;
    successMessage?: string | null;
}) {
    const desktopTimetable = useMediaQuery("(min-width: 80em)");
    const [shuffleState, setShuffleState] = useState<{
        context: string;
        indexes: Record<string, number>;
    }>({ context: "", indexes: {} });
    const [shuffling, setShuffling] = useState<{ context: string; key: string } | null>(null);
    const courseColorOrder = courses.map((course) => course.courseCode || id(course.course));
    const selectedSlotKey = schedule.selectedSlots
        .map((slot) => `${id(slot.course)}:${id(slot.slotId)}`)
        .sort()
        .join("|");

    const shuffleContext = `${id(activeCourse?.course)}|${selectedSlotKey}`;
    const { cells, conflicts, selectedConflictCounts, unmatched } = useMemo(() => {
        const selectedIds = new Set(schedule.selectedSlots.map((entry) => id(entry.slotId)));
        const selectedSlots = schedule.selectedSlots.flatMap((entry) => {
            const slot = catalogue[id(entry.course)]?.offering.slots.find(
                (candidate) => id(candidate.id) === id(entry.slotId),
            );
            return slot ? [{ courseId: id(entry.course), slot }] : [];
        });
        const cellsByKey = new Map<string, CourseCell>();
        const conflictsByGridKey = new Map<string, CourseCell[]>();
        const selectedConflictCountsByGridKey = new Map<string, number>();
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
                const matchingSelectedSlots = selectedSlots.filter(
                    (assigned) =>
                        id(assigned.slot.id) !== id(slot.id) && overlaps(assigned.slot, slot),
                );
                const hasConflict = !selected && matchingSelectedSlots.length > 0;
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
                if (selected && matchingSelectedSlots.length > 0) {
                    const cellKey = gridKey(slot.day, newCell().time);
                    selectedConflictCountsByGridKey.set(
                        cellKey,
                        Math.max(
                            selectedConflictCountsByGridKey.get(cellKey) ?? 0,
                            matchingSelectedSlots.length,
                        ),
                    );
                }
            }),
        );
        return {
            cells: Array.from(cellsByKey.values()).sort(
                (first, second) =>
                    Number(second.groups.some((group) => group.selected)) -
                    Number(first.groups.some((group) => group.selected)),
            ),
            conflicts: conflictsByGridKey,
            selectedConflictCounts: selectedConflictCountsByGridKey,
            unmatched: bad,
        };
    }, [activeCourse, catalogue, courses, schedule.selectedSlots]);
    function groupCard(cell: CourseCell, choice: GroupChoice) {
        const color = advisingScheduleColor(
            cell.course.courseCode || id(cell.course.course),
            courseColorOrder,
        );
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
            <Tooltip key={id(choice.slot.id)} label={`Room: ${choice.slot.room}`} withArrow>
                <button
                    type="button"
                    aria-label={label}
                    disabled={busy || (!selected && full)}
                    onClick={() =>
                        selected ? onAssignedClick(id(choice.slot.id)) : onSlotClick(choice.slot)
                    }
                    style={{
                        minWidth: 0,
                        width: "100%",
                        height: 50,
                        padding: "2px 4px",
                        borderRadius: 5,
                        border: `${selected ? 2 : 1}px solid ${selected ? color.border : "var(--mantine-color-gray-3)"}`,
                        background: selected
                            ? color.selectedBg
                            : full
                              ? "var(--mantine-color-gray-1)"
                              : "rgba(255,255,255,.72)",
                        color: full
                            ? "var(--mantine-color-gray-6)"
                            : selected
                              ? color.text
                              : "inherit",
                        cursor: busy || (!selected && full) ? "not-allowed" : "pointer",
                        opacity: full ? 0.7 : 1,
                        outlineOffset: 2,
                        textAlign: "center",
                        boxShadow: selected
                            ? `0 0 0 2px ${color.border}, var(--mantine-shadow-xs)`
                            : undefined,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                    }}
                >
                    <Text
                        component="span"
                        size="xs"
                        fw={700}
                        style={{ display: "block", lineHeight: 1.15 }}
                    >
                        {sessionLabel(choice.slot.type)} · G{choice.slot.groupNumber}
                    </Text>
                    <Text
                        component="span"
                        size="xs"
                        c="dimmed"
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
        choice: GroupChoice,
        conflictCount = 0,
        onShuffle?: () => void,
        animate = false,
    ) {
        const color = advisingScheduleColor(
            cell.course.courseCode || id(cell.course.course),
            courseColorOrder,
        );
        const selected = choice.selected || id(choice.slot.id) === id(changingSlotId);
        return (
            <Box
                key={`${cell.key}|${id(choice.slot.id)}`}
                style={{
                    padding: 4,
                    boxSizing: "border-box",
                    border: "1px solid var(--mantine-color-gray-3)",
                    borderLeft: `5px solid ${color.border}`,
                    borderRadius: 10,
                    background: color.bg,
                    minWidth: 0,
                    boxShadow:
                        conflictCount > 0
                            ? `3px 3px 0 color-mix(in srgb, ${color.border} 68%, transparent)`
                            : undefined,
                    animation: animate ? "advising-conflict-shuffle 280ms ease" : undefined,
                }}
            >
                <Group justify="space-between" gap={3} wrap="nowrap">
                    <Group gap={3} wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
                        <Text size="xs" fw={750} truncate style={{ color: color.text }}>
                            {cell.course.courseCode}
                        </Text>
                        {selected && <IconCheck size={13} stroke={3} color={color.text} aria-hidden />}
                    </Group>
                    {conflictCount > 0 && (
                        <Tooltip label="Show next option" withArrow>
                            <Button
                                size="compact-xs"
                                variant="light"
                                color="brand"
                                onClick={onShuffle}
                                aria-label={`Show next option (${conflictCount} more available)`}
                            >
                                <IconArrowsShuffle size={14} />
                            </Button>
                        </Tooltip>
                    )}
                </Group>
                <Box mt={3}>{groupCard(cell, choice)}</Box>
            </Box>
        );
    }
    return (
        <Box>
            <style>{`@keyframes advising-conflict-shuffle { from { opacity: .25; transform: translateX(18px) rotate(1deg); } to { opacity: 1; transform: translateX(0); } }`}</style>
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
            {loading && (
                <Alert color="brand" p="xs" mb={6} icon={<Loader size={14} />}>
                    Updating schedule…
                </Alert>
            )}
            {!loading && message && (
                <Alert color="red" p="xs" mb={6}>
                    {message}
                </Alert>
            )}
            {!loading && successMessage && (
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
                        gridTemplateColumns: "92px repeat(6, minmax(0, 1fr))",
                    }}
                >
                    <Box
                        style={{
                            padding: 6,
                            textAlign: "center",
                            background: "var(--mantine-color-gray-0)",
                            borderBottom: "1px solid var(--mantine-color-gray-3)",
                        }}
                    >
                        <Text size="sm" fw={700}>
                            Slot
                        </Text>
                    </Box>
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
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "center",
                                justifyContent: "center",
                                textAlign: "center",
                                position: "relative",
                            }}
                        >
                            <Text size="xl" fw={800} style={{ lineHeight: 1.1 }}>
                                {slot.label.replace("Slot ", "")}
                            </Text>
                            <Text
                                size="xs"
                                fw={600}
                                c="gray.7"
                                style={{
                                    position: "absolute",
                                    bottom: 3,
                                    whiteSpace: "nowrap",
                                    lineHeight: 1.2,
                                }}
                            >
                                {slot.startTime} – {slot.endTime}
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
                                        const savedConflictCount =
                                            selectedConflictCounts.get(key) ?? 0;
                                        const totalConflictCount =
                                            conflictCards.length + savedConflictCount;
                                        const visibleCards = cells.filter(
                                            (cell) => cell.day === day && cell.time === time,
                                        );
                                        const candidates = [
                                            ...visibleCards.flatMap((cell) =>
                                                cell.groups.map((choice) => ({ cell, choice })),
                                            ),
                                            ...conflictCards.flatMap((cell) =>
                                                cell.groups.map((choice) => ({ cell, choice })),
                                            ),
                                        ].sort(
                                            (first, second) =>
                                                Number(second.choice.selected) -
                                                Number(first.choice.selected),
                                        );
                                        const index =
                                            shuffleState.context === shuffleContext
                                                ? (shuffleState.indexes[key] ?? 0)
                                                : 0;
                                        const shuffle = () => {
                                            setShuffleState((current) => ({
                                                context: shuffleContext,
                                                indexes: {
                                                    ...(current.context === shuffleContext
                                                        ? current.indexes
                                                        : {}),
                                                    [key]: (index + 1) % candidates.length,
                                                },
                                            }));
                                            setShuffling({ context: shuffleContext, key });
                                            window.setTimeout(() => {
                                                setShuffling(null);
                                            }, 280);
                                        };
                                        const shouldShuffle = candidates.length > 1;
                                        const shuffleCount = Math.max(
                                            totalConflictCount,
                                            candidates.length - 1,
                                        );
                                        return (
                                            <>
                                                {shouldShuffle && candidates.length > 0
                                                    ? courseCard(
                                                          candidates[index % candidates.length]
                                                              .cell,
                                                          candidates[index % candidates.length]
                                                              .choice,
                                                          shuffleCount,
                                                          shuffle,
                                                          shuffling?.context === shuffleContext &&
                                                              shuffling.key === key,
                                                      )
                                                    : visibleCards.flatMap((cell) =>
                                                          cell.groups.map((choice) =>
                                                              courseCard(cell, choice, 0),
                                                          ),
                                                      )}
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
