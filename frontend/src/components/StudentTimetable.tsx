import {
    ActionIcon,
    Badge,
    Box,
    Flex,
    Paper,
    ScrollArea,
    Stack,
    Text,
    Tooltip,
    UnstyledButton,
} from "@mantine/core";
import { IconArrowsLeftRight } from "@tabler/icons-react";
import type { ScheduleMeeting, WeeklySchedule } from "../api/schedules.ts";
import { ADVISING_SCHEDULE_SLOTS } from "./advisingScheduleSlots.ts";
import { meetingKey } from "./meetingKey.ts";

// GUC teaching week: Saturday to Thursday.
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"] as const;

// One colour per course, in the order courses first appear on the schedule.
const COURSE_COLORS = [
    { line: "#4f8ef0", bg: "#eef5ff", text: "#2c5fb0" },
    { line: "#3cc479", bg: "#ebfaf1", text: "#1b774a" },
    { line: "#f5a524", bg: "#fff6e8", text: "#9c640d" },
    { line: "#22b8cf", bg: "#e3fafc", text: "#0c6b7a" },
    { line: "#9775fa", bg: "#f3f0ff", text: "#5f3dc4" },
    { line: "#f06595", bg: "#fff0f6", text: "#a61e4d" },
];

const SESSION_LABEL: Record<ScheduleMeeting["sessionType"], string> = {
    lecture: "Lecture",
    tutorial: "Tutorial",
    lab: "Lab",
};

function MeetingCard({
    meeting,
    color,
    pending,
    onRequestChange,
    picking,
    selected,
    onSelect,
}: {
    meeting: ScheduleMeeting;
    color: (typeof COURSE_COLORS)[number];
    pending: boolean;
    onRequestChange?: (meeting: ScheduleMeeting) => void;
    picking: boolean;
    selected: boolean;
    onSelect?: (meeting: ScheduleMeeting) => void;
}) {
    const label = `${SESSION_LABEL[meeting.sessionType]} · Group ${meeting.groupNumber}`;
    const pickable = picking && !pending && Boolean(onSelect);

    const card = (
        <Box
            h="100%"
            p={6}
            style={{
                border: selected
                    ? "3px solid var(--mantine-color-brand-6)"
                    : `1px solid ${color.line}`,
                boxShadow: selected ? "0 0 0 4px var(--mantine-color-brand-1)" : undefined,
                background: color.bg,
                borderRadius: 12,
                display: "flex",
                flexDirection: "column",
                gap: 5,
                opacity: picking && pending ? 0.45 : 1,
                cursor: pickable ? "pointer" : picking ? "not-allowed" : undefined,
                transition: "box-shadow 120ms ease",
            }}
        >
            <Flex justify="space-between" align="center" gap={4}>
                <Text fz={12} fw={700} c={color.text} truncate>
                    {meeting.courseCode}
                </Text>
                {onRequestChange && !pending && !picking && (
                    <Tooltip label="Ask for a different slot" withArrow>
                        <ActionIcon
                            size={22}
                            radius={6}
                            variant="white"
                            className="print-hidden"
                            style={{ color: color.text }}
                            aria-label={`Request a different slot for ${meeting.courseCode} ${SESSION_LABEL[meeting.sessionType]}`}
                            onClick={() => onRequestChange(meeting)}
                        >
                            <IconArrowsLeftRight size={13} />
                        </ActionIcon>
                    </Tooltip>
                )}
            </Flex>
            <Box
                style={{
                    flex: 1,
                    background: "white",
                    borderRadius: 9,
                    padding: "6px 8px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    textAlign: "center",
                    gap: 1,
                    border: pending
                        ? "1.5px dashed var(--mantine-color-orange-5)"
                        : `1px solid ${color.bg}`,
                }}
            >
                <Text fz={11} c="dimmed" lh={1.3} lineClamp={1} title={meeting.courseName}>
                    {meeting.courseName}
                </Text>
                <Text fz={12} fw={700} lh={1.3}>
                    {label}
                </Text>
                <Text fz={11} c="dimmed" lh={1.3}>
                    {meeting.location}
                </Text>
                {pending ? (
                    <Text fz={10} fw={700} c="orange.8">
                        Change pending
                    </Text>
                ) : (
                    meeting.instructor && (
                        <Text fz={10} c="dimmed" lh={1.3} lineClamp={1}>
                            {meeting.instructor}
                        </Text>
                    )
                )}
            </Box>
        </Box>
    );

    if (!pickable) return card;

    return (
        <UnstyledButton
            h="100%"
            w="100%"
            onClick={() => onSelect?.(meeting)}
            aria-pressed={selected}
            aria-label={`Change ${meeting.courseCode} ${label}, ${meeting.day} ${meeting.startTime}`}
        >
            {card}
        </UnstyledButton>
    );
}

/**
 * The advising student's week as a slot grid: Saturday to Thursday across,
 * the five GUC slots down, each class coloured by course.
 */
export function StudentTimetable({
    schedule,
    pendingKeys,
    onRequestChange,
    picking = false,
    selectedKey = null,
    onSelect,
}: {
    schedule: WeeklySchedule;
    pendingKeys: ReadonlySet<string>;
    onRequestChange?: (meeting: ScheduleMeeting) => void;
    // Slot-change pick mode: classes become clickable and the chosen one is outlined.
    picking?: boolean;
    selectedKey?: string | null;
    onSelect?: (meeting: ScheduleMeeting) => void;
}) {
    const codes = [...new Set(schedule.meetings.map((meeting) => meeting.courseCode))];
    const colorOf = (code: string) =>
        COURSE_COLORS[Math.max(codes.indexOf(code), 0) % COURSE_COLORS.length]!;

    const slotIndex = (meeting: ScheduleMeeting) =>
        ADVISING_SCHEDULE_SLOTS.findIndex((slot) => slot.startTime === meeting.startTime);

    // Classes that do not start at one of the five standard slots are listed under the grid.
    const offGrid = schedule.meetings.filter((meeting) => slotIndex(meeting) === -1);
    const busyDays = new Set(schedule.meetings.map((meeting) => meeting.day));

    return (
        <Paper
            radius="xl"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-2)", overflow: "hidden" }}
        >
            <Box p={18}>
                <ScrollArea type="auto" offsetScrollbars>
                    <Box
                        miw={720}
                        style={{
                            display: "grid",
                            gridTemplateColumns: "96px repeat(6, minmax(0, 1fr))",
                            gridTemplateRows: "40px repeat(5, minmax(104px, auto))",
                            border: "1px solid var(--mantine-color-gray-2)",
                            borderRadius: 12,
                            overflow: "hidden",
                        }}
                    >
                        <Box
                            bg="gray.0"
                            style={{
                                borderBottom: "1px solid var(--mantine-color-gray-2)",
                                borderRight: "1px solid var(--mantine-color-gray-2)",
                            }}
                        />
                        {DAYS.map((day, index) => (
                            <Flex
                                key={day}
                                align="center"
                                justify="center"
                                gap={6}
                                bg="gray.0"
                                style={{
                                    borderBottom: "1px solid var(--mantine-color-gray-2)",
                                    borderRight:
                                        index < DAYS.length - 1
                                            ? "1px solid var(--mantine-color-gray-1)"
                                            : undefined,
                                }}
                            >
                                <Text fz={14} fw={600}>
                                    {day}
                                </Text>
                                {!busyDays.has(day) && (
                                    <Badge size="xs" variant="light" color="gray">
                                        Day off
                                    </Badge>
                                )}
                            </Flex>
                        ))}

                        {ADVISING_SCHEDULE_SLOTS.map((slot, slotIdx) => {
                            const lastRow = slotIdx === ADVISING_SCHEDULE_SLOTS.length - 1;
                            return [
                                <Stack
                                    key={`${slot.label}-label`}
                                    gap={2}
                                    p={10}
                                    bg="gray.0"
                                    style={{
                                        borderRight: "1px solid var(--mantine-color-gray-2)",
                                        borderBottom: lastRow
                                            ? undefined
                                            : "1px solid var(--mantine-color-gray-1)",
                                    }}
                                >
                                    <Text fz={13} fw={600}>
                                        {slot.label}
                                    </Text>
                                    <Text fz={11} c="dimmed">
                                        {slot.startTime} – {slot.endTime}
                                    </Text>
                                </Stack>,
                                ...DAYS.map((day, dayIdx) => {
                                    const here = schedule.meetings.filter(
                                        (meeting) =>
                                            meeting.day === day && slotIndex(meeting) === slotIdx,
                                    );
                                    const off = !busyDays.has(day);
                                    return (
                                        <Stack
                                            key={`${slot.label}-${day}`}
                                            gap={6}
                                            p={6}
                                            miw={0}
                                            style={{
                                                borderRight:
                                                    dayIdx < DAYS.length - 1
                                                        ? "1px solid var(--mantine-color-gray-1)"
                                                        : undefined,
                                                borderBottom: lastRow
                                                    ? undefined
                                                    : "1px solid var(--mantine-color-gray-1)",
                                                background: off
                                                    ? "repeating-linear-gradient(135deg, #fafbfc 0 6px, #f3f4f6 6px 12px)"
                                                    : undefined,
                                            }}
                                        >
                                            {here.map((meeting) => (
                                                <MeetingCard
                                                    key={meetingKey(meeting)}
                                                    meeting={meeting}
                                                    color={colorOf(meeting.courseCode)}
                                                    pending={pendingKeys.has(meetingKey(meeting))}
                                                    onRequestChange={onRequestChange}
                                                    picking={picking}
                                                    selected={selectedKey === meetingKey(meeting)}
                                                    onSelect={onSelect}
                                                />
                                            ))}
                                        </Stack>
                                    );
                                }),
                            ];
                        })}
                    </Box>
                </ScrollArea>

                {offGrid.length > 0 && (
                    <Stack gap={6} mt={14}>
                        <Text fz={13} fw={600}>
                            At other times
                        </Text>
                        {offGrid.map((meeting) => (
                            <Text key={meetingKey(meeting)} fz={13} c="dimmed">
                                {meeting.courseCode} {SESSION_LABEL[meeting.sessionType]} ·{" "}
                                {meeting.day} {meeting.startTime}–{meeting.endTime} ·{" "}
                                {meeting.location}
                            </Text>
                        ))}
                    </Stack>
                )}
            </Box>
        </Paper>
    );
}
