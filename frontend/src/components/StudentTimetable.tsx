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
import { SCHEDULE_SESSION_STYLES } from "./scheduleSessionStyles.ts";
import { ADVISING_SCHEDULE_SLOTS } from "./advisingScheduleSlots.ts";
import { meetingKey } from "./meetingKey.ts";

// GUC teaching week: Saturday to Thursday.
const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"] as const;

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
    color: (typeof SCHEDULE_SESSION_STYLES)[ScheduleMeeting["sessionType"]];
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
            p={4}
            title={`${meeting.courseName}${meeting.instructor ? ` · ${meeting.instructor}` : ""}`}
            style={{
                border: selected
                    ? "3px solid var(--mantine-color-brand-6)"
                    : `1px solid ${color.border}`,
                boxShadow: selected ? "0 0 0 4px var(--mantine-color-brand-1)" : undefined,
                background: color.bg,
                borderRadius: 12,
                display: "flex",
                flexDirection: "column",
                gap: 3,
                opacity: picking && pending ? 0.45 : 1,
                cursor: pickable ? "pointer" : picking ? "not-allowed" : undefined,
                transition: "box-shadow 120ms ease",
            }}
        >
            <Flex justify="space-between" align="center" gap={4}>
                <Text fz={11} fw={700} style={{ color: color.text }} truncate>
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
                    padding: "3px 4px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    textAlign: "center",
                    gap: 2,
                    border: pending
                        ? "1.5px dashed var(--mantine-color-orange-5)"
                        : `1px solid ${color.bg}`,
                }}
            >
                <Text fz={10} fw={700} lh={1.2}>
                    {label}
                </Text>
                <Text fz={10} c="dimmed" lh={1.2} lineClamp={1}>
                    {meeting.startTime}–{meeting.endTime} · {meeting.location}
                </Text>
                {pending ? (
                    <Text fz={10} fw={700} c="orange.8">
                        Change pending
                    </Text>
                ) : null}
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
            <Box p={10}>
                <ScrollArea type="auto" offsetScrollbars>
                    <Box
                        style={{
                            display: "grid",
                            gridTemplateColumns: "56px repeat(6, minmax(0, 1fr))",
                            gridTemplateRows: "32px repeat(5, minmax(58px, auto))",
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
                                gap={3}
                                bg="gray.0"
                                style={{
                                    borderBottom: "1px solid var(--mantine-color-gray-2)",
                                    borderRight:
                                        index < DAYS.length - 1
                                            ? "1px solid var(--mantine-color-gray-1)"
                                            : undefined,
                                }}
                            >
                                <Text fz={11} fw={600}>
                                    {day}
                                </Text>
                                {!busyDays.has(day) && (
                                    <Badge size="xs" variant="light" color="gray" title="Day off">
                                        Off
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
                                    p={6}
                                    bg="gray.0"
                                    style={{
                                        borderRight: "1px solid var(--mantine-color-gray-2)",
                                        borderBottom: lastRow
                                            ? undefined
                                            : "1px solid var(--mantine-color-gray-1)",
                                    }}
                                >
                                    <Text fz={11} fw={600}>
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
                                            p={3}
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
                                                    color={SCHEDULE_SESSION_STYLES[meeting.sessionType]}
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
