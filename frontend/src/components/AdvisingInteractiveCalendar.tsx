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
    const phone = useMediaQuery("(max-width: 48em)");
    const [shuffleState, setShuffleState] = useState<{
        context: string;
        indexes: Record<string, number>;
    }>({ context: "", indexes: {} });
    const [showUnmatched, setShowUnmatched] = useState(false);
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
                        minHeight: 38,
                        padding: "3px 4px",
                        borderRadius: 6,
                        border: `${selected ? 2 : 1}px solid ${selected ? color.border : "var(--ui-line-strong)"}`,
                        background: selected
                            ? color.selectedBg
                            : full
                              ? "var(--ui-subtle)"
                              : "var(--app-surface)",
                        color: full
                            ? "var(--app-text-muted)"
                            : selected
                              ? color.text
                              : "var(--app-text)",
                        cursor: busy || (!selected && full) ? "not-allowed" : "pointer",
                        opacity: full ? 0.7 : 1,
                        outlineOffset: 2,
                        textAlign: "center",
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
                className={animate ? "advising-course-card is-shuffling" : "advising-course-card"}
                style={{
                    padding: 4,
                    boxSizing: "border-box",
                    border: `1px solid ${color.border}`,
                    borderRadius: 10,
                    background: color.bg,
                    minWidth: 0,
                }}
            >
                <Group justify="space-between" gap={3} wrap="nowrap" align="flex-start">
                    <Group gap={3} wrap="nowrap" align="flex-start" style={{ minWidth: 0, flex: 1 }}>
                        <Text size="xs" fw={750} style={{ color: color.text, overflowWrap: "anywhere", lineHeight: 1.2 }}>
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
                                <Text component="span" fz={11} fw={650} ml={3}>
                                    {conflictCount}
                                </Text>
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
            <style>{`
                @keyframes advising-conflict-shuffle { from { opacity: .25; transform: translateX(18px); } to { opacity: 1; transform: translateX(0); } }
                .advising-course-card.is-shuffling { animation: advising-conflict-shuffle 280ms cubic-bezier(0.22, 1, 0.36, 1); }
                @media (prefers-reduced-motion: reduce) { .advising-course-card.is-shuffling { animation: none; } }
            `}</style>
            {unmatched.length > 0 && (
                <Alert color="orange" variant="light" p="xs" mb={8}>
                    <Group justify="space-between" gap="xs" wrap="nowrap">
                        <Text size="sm" fw={600}>
                            {unmatched.length} {unmatched.length === 1 ? "session does" : "sessions do"} not
                            match a timetable slot
                        </Text>
                        <Button
                            size="compact-xs"
                            variant="subtle"
                            color="orange"
                            onClick={() => setShowUnmatched((open) => !open)}
                            aria-expanded={showUnmatched}
                        >
                            {showUnmatched ? "Hide" : "Show"}
                        </Button>
                    </Group>
                    {showUnmatched &&
                        unmatched.map(({ course, slot }) => (
                            <Text key={`${id(course.course)}-${id(slot.id)}`} size="xs" mt={4}>
                                {course.courseCode} · {slot.type} G{slot.groupNumber} · {slot.day} ·{" "}
                                {slot.startTime}–{slot.endTime}
                            </Text>
                        ))}
                </Alert>
            )}
            {loading && (
                <Alert color="brand" variant="light" p="xs" mb={8} icon={<Loader size={14} color="brand" />}>
                    Updating schedule…
                </Alert>
            )}
            {!loading && message && (
                <Alert color="red" variant="light" p="xs" mb={8}>
                    {message}
                </Alert>
            )}
            {!loading && successMessage && (
                <Alert color="green" variant="light" p="xs" mb={8} icon={<IconCheck size={14} />}>
                    {successMessage}
                </Alert>
            )}
            <Box className="slot-grid-frame" style={phone ? { overflowX: "auto" } : undefined}>
                <Box
                    className="slot-grid"
                    style={{
                        gridTemplateColumns: "84px repeat(6, minmax(0, 1fr))",
                        minWidth: phone ? 640 : undefined,
                    }}
                >
                    <Box className="slot-head">
                        <Text className="slot-head-text">Slot</Text>
                    </Box>
                    {DAYS.map((day) => (
                        <Box key={day} className="slot-head">
                            <Text className="slot-head-text">{day}</Text>
                        </Box>
                    ))}
                    {ADVISING_SCHEDULE_SLOTS.flatMap((slot) => [
                        <Box key={slot.label} className="slot-rowhead">
                            <Text className="slot-number">{slot.label.replace("Slot ", "")}</Text>
                            <Text className="slot-time">
                                {slot.startTime} – {slot.endTime}
                            </Text>
                        </Box>,
                        ...DAYS.map((day) => (
                            <Box key={`${slot.label}-${day}`} className="slot-cell">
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
