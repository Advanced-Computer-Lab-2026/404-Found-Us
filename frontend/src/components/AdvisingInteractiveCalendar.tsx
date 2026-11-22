import { useEffect, useMemo, useRef, useState } from "react";
import {
    ActionIcon,
    Alert,
    Box,
    Group,
    Loader,
    Popover,
    Stack,
    Text,
    Tooltip,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconCheck, IconX } from "@tabler/icons-react";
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
    validationMessages = [],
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
    validationMessages?: string[];
    successMessage?: string | null;
}) {
    const desktopTimetable = useMediaQuery("(min-width: 80em)");
    const [openOptionsKey, setOpenOptionsKey] = useState<string | null>(null);
    const optionTargetRefs = useRef(new Map<string, HTMLButtonElement>());
    const optionDropdownRefs = useRef(new Map<string, HTMLDivElement>());
    const courseColorOrder = courses.map((course) => course.courseCode || id(course.course));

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
    function courseCard(cell: CourseCell, choice: GroupChoice) {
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
                }}
            >
                <Group justify="space-between" gap={3} wrap="nowrap">
                    <Group gap={3} wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
                        <Text size="xs" fw={750} truncate style={{ color: color.text }}>
                            {cell.course.courseCode}
                        </Text>
                        {selected && (
                            <IconCheck size={13} stroke={3} color={color.text} aria-hidden />
                        )}
                    </Group>
                </Group>
                <Box mt={3}>{groupCard(cell, choice)}</Box>
            </Box>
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
    return (
        <Box>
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
                                        const visibleCards = cells.filter(
                                            (cell) => cell.day === day && cell.time === time,
                                        );
                                        const localCandidates = [
                                            ...visibleCards.flatMap((cell) =>
                                                cell.groups.map((choice) => ({ cell, choice })),
                                            ),
                                            ...conflictCards.flatMap((cell) =>
                                                cell.groups.map((choice) => ({ cell, choice })),
                                            ),
                                        ]
                                            .filter(
                                                ({ cell, choice }) =>
                                                    id(cell.course.course) ===
                                                        id(activeCourse?.course) || choice.selected,
                                            )
                                            .sort(
                                                (first, second) =>
                                                    Number(second.choice.selected) -
                                                    Number(first.choice.selected),
                                            );
                                        const popupCandidates = localCandidates
                                            .filter(
                                                (candidate, index, entries) =>
                                                    entries.findIndex(
                                                        ({ choice }) =>
                                                            id(choice.slot.id) ===
                                                            id(candidate.choice.slot.id),
                                                    ) === index,
                                            )
                                            .sort(
                                                (first, second) =>
                                                    Number(second.choice.selected) -
                                                    Number(first.choice.selected),
                                            );
                                        const hasMultipleOptions = popupCandidates.length > 1;
                                        const selectedCandidate = popupCandidates.find(
                                            ({ choice }) =>
                                                choice.selected ||
                                                id(choice.slot.id) === id(changingSlotId),
                                        );
                                        const triggerCourse =
                                            selectedCandidate?.cell.course ?? activeCourse;
                                        const triggerColor = triggerCourse
                                            ? advisingScheduleColor(
                                                  triggerCourse.courseCode ||
                                                      id(triggerCourse.course),
                                                  courseColorOrder,
                                              )
                                            : null;
                                        return (
                                            <>
                                                {hasMultipleOptions ? (
                                                    <Popover
                                                        opened={openOptionsKey === key}
                                                        position="bottom"
                                                        width={280}
                                                        shadow="md"
                                                        withArrow
                                                        closeOnClickOutside={false}
                                                        closeOnEscape={false}
                                                    >
                                                        <Popover.Target>
                                                            <button
                                                                ref={(node) => {
                                                                    if (node) {
                                                                        optionTargetRefs.current.set(
                                                                            key,
                                                                            node,
                                                                        );
                                                                    } else {
                                                                        optionTargetRefs.current.delete(
                                                                            key,
                                                                        );
                                                                    }
                                                                }}
                                                                type="button"
                                                                onClick={() =>
                                                                    setOpenOptionsKey(key)
                                                                }
                                                                aria-label={`${popupCandidates.length} options for ${activeCourse?.courseCode ?? `${day}, ${slot.label}`}. Press to view them.`}
                                                                aria-expanded={
                                                                    openOptionsKey === key
                                                                }
                                                                style={{
                                                                    width: "100%",
                                                                    minHeight: 76,
                                                                    padding: "8px",
                                                                    borderRadius: 8,
                                                                    border: `1px solid ${triggerColor?.border ?? "var(--mantine-color-gray-4)"}`,
                                                                    borderLeft: `5px solid ${triggerColor?.border ?? "var(--mantine-color-gray-4)"}`,
                                                                    background:
                                                                        triggerColor?.bg ??
                                                                        "var(--mantine-color-white)",
                                                                    color:
                                                                        triggerColor?.text ??
                                                                        "inherit",
                                                                    cursor: "pointer",
                                                                    display: "flex",
                                                                    flexDirection: "column",
                                                                    alignItems: "center",
                                                                    justifyContent: "center",
                                                                    textAlign: "center",
                                                                    overflow: "hidden",
                                                                }}
                                                            >
                                                                <Stack gap={1} align="center">
                                                                    <Text
                                                                        component="span"
                                                                        size="xs"
                                                                        fw={750}
                                                                        style={{
                                                                            color:
                                                                                triggerColor?.text ??
                                                                                "inherit",
                                                                            whiteSpace: "nowrap",
                                                                            lineHeight: 1.15,
                                                                        }}
                                                                    >
                                                                        {selectedCandidate
                                                                            ? selectedCandidate.cell
                                                                                  .course.courseCode
                                                                            : "Nothing selected"}
                                                                    </Text>
                                                                    <Text
                                                                        component="span"
                                                                        size="xs"
                                                                        fw={700}
                                                                        style={{
                                                                            color:
                                                                                triggerColor?.text ??
                                                                                "inherit",
                                                                            whiteSpace: "nowrap",
                                                                            lineHeight: 1.15,
                                                                        }}
                                                                    >
                                                                        {popupCandidates.length}{" "}
                                                                        options
                                                                    </Text>
                                                                    <Text
                                                                        component="span"
                                                                        size="xs"
                                                                        style={{
                                                                            color:
                                                                                triggerColor?.text ??
                                                                                "inherit",
                                                                            whiteSpace: "nowrap",
                                                                            lineHeight: 1.15,
                                                                        }}
                                                                    >
                                                                        Press to view them
                                                                    </Text>
                                                                </Stack>
                                                            </button>
                                                        </Popover.Target>
                                                        <Popover.Dropdown
                                                            ref={(node) => {
                                                                if (node) {
                                                                    optionDropdownRefs.current.set(
                                                                        key,
                                                                        node,
                                                                    );
                                                                } else {
                                                                    optionDropdownRefs.current.delete(
                                                                        key,
                                                                    );
                                                                }
                                                            }}
                                                            p="xs"
                                                        >
                                                            <Group
                                                                justify="space-between"
                                                                gap="xs"
                                                                wrap="nowrap"
                                                            >
                                                                <Text size="xs" fw={700}>
                                                                    {day} · {slot.label}
                                                                </Text>
                                                                <ActionIcon
                                                                    size="sm"
                                                                    variant="subtle"
                                                                    color="gray"
                                                                    aria-label="Close slot options"
                                                                    onClick={() =>
                                                                        setOpenOptionsKey(null)
                                                                    }
                                                                >
                                                                    <IconX size={14} />
                                                                </ActionIcon>
                                                            </Group>
                                                            <Text size="xs" c="dimmed" mb={4}>
                                                                {selectedCandidate
                                                                    ? "Select another option or press the selected one to remove it."
                                                                    : "Nothing selected. Choose an option."}
                                                            </Text>
                                                            <Stack
                                                                gap={0}
                                                                style={{
                                                                    maxHeight: 240,
                                                                    overflowY: "auto",
                                                                }}
                                                            >
                                                                {popupCandidates.map(
                                                                    ({ cell, choice }) =>
                                                                        optionListItem(
                                                                            cell,
                                                                            choice,
                                                                        ),
                                                                )}
                                                            </Stack>
                                                        </Popover.Dropdown>
                                                    </Popover>
                                                ) : (
                                                    visibleCards.flatMap((cell) =>
                                                        cell.groups.map((choice) =>
                                                            courseCard(cell, choice),
                                                        ),
                                                    )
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
