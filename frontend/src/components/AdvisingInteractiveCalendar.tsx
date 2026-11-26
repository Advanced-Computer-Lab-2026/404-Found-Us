import { useEffect, useMemo, useRef, useState } from "react";
import { ActionIcon, Alert, Box, Group, Loader, Popover, Stack, Text } from "@mantine/core";
import { IconCheck, IconX } from "@tabler/icons-react";
import type {
    AdvisingCourseSlots,
    AdvisingOfferingSlot,
    AdvisingSchedule,
} from "../api/advisingSchedules.ts";
import { ADVISING_SCHEDULE_SLOTS, findAdvisingScheduleSlot } from "./advisingScheduleSlots.ts";
import { ScheduleCard, type ScheduleCardMeeting } from "./schedule/ScheduleCard.tsx";
import { ScheduleGrid } from "./schedule/ScheduleGrid.tsx";
import { TEACHING_DAYS } from "./schedule/scheduleWeek.ts";

type Course = { course: string; courseCode: string; courseName: string; creditHours: number };
type GroupChoice = { slot: AdvisingOfferingSlot; selected: boolean };
type CourseCell = { key: string; course: Course; day: string; time: string; groups: GroupChoice[] };
type BadSession = { course: Course; slot: AdvisingOfferingSlot };
// While a schedule is being built a day is not "off" yet, only empty.
const BUILDER_WEEK = TEACHING_DAYS.map((day) => ({ day, isDayOff: false }));
const SESSION_TYPE = { Lecture: "lecture", Tutorial: "tutorial", Lab: "lab" } as const;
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
    validationMessages = [],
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
    validationMessages?: string[];
}) {
    const [openOptionsKey, setOpenOptionsKey] = useState<string | null>(null);
    const optionTargetRefs = useRef(new Map<string, HTMLDivElement>());
    const optionDropdownRefs = useRef(new Map<string, HTMLDivElement>());

    useEffect(() => {
        if (!openOptionsKey) return;

        function closeOnOutsideMouseDown(event: MouseEvent) {
            const eventTarget = event.target;
            if (!(eventTarget instanceof Node) || !openOptionsKey) return;
            const target = optionTargetRefs.current.get(openOptionsKey);
            const dropdown = optionDropdownRefs.current.get(openOptionsKey);
            if (target?.contains(eventTarget) || dropdown?.contains(eventTarget)) return;
            setOpenOptionsKey(null);
        }

        document.addEventListener("mousedown", closeOnOutsideMouseDown);
        return () => document.removeEventListener("mousedown", closeOnOutsideMouseDown);
    }, [openOptionsKey]);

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
    function isSelected(choice: GroupChoice) {
        return choice.selected || id(choice.slot.id) === id(changingSlotId);
    }
    function cardMeeting(cell: CourseCell, slot: AdvisingOfferingSlot): ScheduleCardMeeting {
        return {
            courseCode: cell.course.courseCode,
            courseName: cell.course.courseName,
            sessionType: SESSION_TYPE[slot.type],
            groupNumber: slot.groupNumber,
            startTime: slot.startTime,
            endTime: slot.endTime,
            location: slot.room,
            instructor: catalogue[id(cell.course.course)]?.offering.instructor,
        };
    }
    function seatsNote(slot: AdvisingOfferingSlot) {
        const seats = Math.max(0, slot.remainingCapacity);
        if (seats === 0) return { text: "Full", color: "red.8" };
        return {
            text: `${seats} ${seats === 1 ? "seat" : "seats"} left`,
            color: seats <= 5 ? "orange.8" : "gray.7",
        };
    }
    function courseCard(cell: CourseCell, choice: GroupChoice) {
        const selected = isSelected(choice);
        const full = choice.slot.remainingCapacity <= 0;
        const note = seatsNote(choice.slot);
        return (
            <ScheduleCard
                key={`${cell.key}|${id(choice.slot.id)}`}
                meeting={cardMeeting(cell, choice.slot)}
                selected={selected}
                option={!selected}
                dimmed={full && !selected}
                disabled={busy || (!selected && full)}
                note={note}
                onClick={() =>
                    selected ? onAssignedClick(id(choice.slot.id)) : onSlotClick(choice.slot)
                }
                ariaPressed={selected}
                ariaLabel={`${cell.course.courseCode}, ${choice.slot.type}, group ${choice.slot.groupNumber}, room ${choice.slot.room}, ${selected ? "selected" : note.text}`}
            />
        );
    }
    function optionListItem(cell: CourseCell, choice: GroupChoice) {
        const selected = choice.selected || id(choice.slot.id) === id(changingSlotId);
        const seats = Math.max(0, choice.slot.remainingCapacity);
        const full = seats === 0;
        const status = full ? "Full" : `${seats} ${seats === 1 ? "seat" : "seats"} left`;

        return (
            <button
                key={`${cell.key}|${id(choice.slot.id)}`}
                type="button"
                disabled={busy || (!selected && full)}
                aria-label={`${cell.course.courseCode}, ${choice.slot.type}, group ${choice.slot.groupNumber}, room ${choice.slot.room}, ${selected ? "selected" : status}`}
                onClick={() => {
                    if (selected) {
                        onAssignedClick(id(choice.slot.id));
                    } else {
                        onSlotClick(choice.slot);
                    }
                }}
                style={{
                    width: "100%",
                    padding: "8px 4px",
                    border: 0,
                    borderBottom: "1px solid var(--mantine-color-gray-2)",
                    background: "transparent",
                    color: full && !selected ? "var(--mantine-color-gray-6)" : "inherit",
                    cursor: busy || (!selected && full) ? "not-allowed" : "pointer",
                    opacity: full && !selected ? 0.65 : 1,
                    textAlign: "left",
                }}
            >
                <Group justify="space-between" gap="xs" wrap="nowrap">
                    <Group gap={7} wrap="nowrap" style={{ minWidth: 0 }}>
                        <Box
                            w={16}
                            h={16}
                            style={{
                                flexShrink: 0,
                                borderRadius: "50%",
                                border: `1.5px solid ${selected ? "var(--mantine-color-brand-6)" : "var(--mantine-color-gray-4)"}`,
                                background: selected
                                    ? "var(--mantine-color-brand-6)"
                                    : "transparent",
                                display: "grid",
                                placeItems: "center",
                            }}
                        >
                            {selected && <IconCheck size={11} color="white" stroke={3} />}
                        </Box>
                        <Box style={{ minWidth: 0 }}>
                            <Text size="xs" fw={700} truncate>
                                {cell.course.courseCode} · {sessionLabel(choice.slot.type)} · G
                                {choice.slot.groupNumber}
                            </Text>
                            <Text size="xs" c="dimmed" truncate>
                                Room {choice.slot.room}
                            </Text>
                        </Box>
                    </Group>
                    <Text
                        size="xs"
                        fw={selected ? 700 : 500}
                        c={selected ? "brand.7" : full ? "red.7" : "dimmed"}
                        style={{ flexShrink: 0 }}
                    >
                        {selected ? "Selected" : status}
                    </Text>
                </Group>
            </button>
        );
    }
    // One group in a cell is shown as a card; several are listed in a pop-up.
    function renderCell(day: string, slotIndex: number) {
        const slot = ADVISING_SCHEDULE_SLOTS[slotIndex];
        const time = `${slot.startTime} to ${slot.endTime}`;
        const key = gridKey(day, time);
        const visibleCards = cells.filter((cell) => cell.day === day && cell.time === time);
        const candidates = [...visibleCards, ...(conflicts.get(key) ?? [])]
            .flatMap((cell) => cell.groups.map((choice) => ({ cell, choice })))
            .filter(
                ({ cell, choice }) =>
                    id(cell.course.course) === id(activeCourse?.course) || choice.selected,
            )
            .filter(
                (candidate, index, entries) =>
                    entries.findIndex(
                        ({ choice }) => id(choice.slot.id) === id(candidate.choice.slot.id),
                    ) === index,
            )
            .sort(
                (first, second) => Number(second.choice.selected) - Number(first.choice.selected),
            );

        if (candidates.length <= 1) {
            return visibleCards.flatMap((cell) =>
                cell.groups.map((choice) => courseCard(cell, choice)),
            );
        }

        const chosen = candidates.find(({ choice }) => isSelected(choice));
        const shown = chosen ?? candidates[0];
        const opened = openOptionsKey === key;

        return (
            <Popover
                opened={opened}
                position="bottom"
                width={280}
                shadow="md"
                withArrow
                withRoles={false}
                closeOnClickOutside={false}
                closeOnEscape={false}
            >
                <Popover.Target>
                    <div
                        className="schedule-card-target"
                        ref={(node) => {
                            if (node) optionTargetRefs.current.set(key, node);
                            else optionTargetRefs.current.delete(key);
                        }}
                    >
                        <ScheduleCard
                            meeting={
                                chosen
                                    ? cardMeeting(chosen.cell, chosen.choice.slot)
                                    : {
                                          ...cardMeeting(shown.cell, shown.choice.slot),
                                          groupNumber: "",
                                          location: "Press to choose",
                                      }
                            }
                            selected={Boolean(chosen)}
                            option={!chosen}
                            note={{ text: `${candidates.length} options`, color: "brand.8" }}
                            onClick={() => setOpenOptionsKey(opened ? null : key)}
                            ariaExpanded={opened}
                            ariaLabel={`${candidates.length} options for ${activeCourse?.courseCode ?? `${day}, ${slot.label}`}. Press to view them.`}
                        />
                    </div>
                </Popover.Target>
                <Popover.Dropdown
                    ref={(node) => {
                        if (node) optionDropdownRefs.current.set(key, node);
                        else optionDropdownRefs.current.delete(key);
                    }}
                    p="xs"
                >
                    <Group justify="space-between" gap="xs" wrap="nowrap">
                        <Text size="xs" fw={700}>
                            {day} · {slot.label}
                        </Text>
                        <ActionIcon
                            size="sm"
                            variant="subtle"
                            color="gray"
                            aria-label="Close slot options"
                            onClick={() => setOpenOptionsKey(null)}
                        >
                            <IconX size={14} />
                        </ActionIcon>
                    </Group>
                    <Text size="xs" c="dimmed" mb={4}>
                        {chosen
                            ? "Select another option or press the selected one to remove it."
                            : "Nothing selected. Choose an option."}
                    </Text>
                    <Stack gap={0} style={{ maxHeight: 240, overflowY: "auto" }}>
                        {candidates.map(({ cell, choice }) => optionListItem(cell, choice))}
                    </Stack>
                </Popover.Dropdown>
            </Popover>
        );
    }
    return (
        <Box>
            {unmatched.length > 0 && (
                <Alert
                    color="orange"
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
            {!loading && (message || validationMessages.length > 0) && (
                <Alert color="red" p="xs" mb={6}>
                    <Stack gap={2}>
                        {message && <Text size="sm">{message}</Text>}
                        {validationMessages.map((validationMessage, index) => (
                            <Text key={`${validationMessage}-${index}`} size="sm">
                                {validationMessage}
                            </Text>
                        ))}
                    </Stack>
                </Alert>
            )}
            <ScheduleGrid week={BUILDER_WEEK} renderCell={renderCell} />
        </Box>
    );
}
