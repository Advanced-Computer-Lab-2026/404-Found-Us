import { Badge, Box, Button, Group, Stack, Text } from "@mantine/core";
import { IconMapPin, IconUser } from "@tabler/icons-react";
import type { EligibleGroup, GroupSession, GroupWeekDay } from "../api/swaps.ts";
import type { SessionType } from "../api/schedules.ts";
import { Panel } from "./ui/index.tsx";

const SESSION_STYLE: Record<SessionType, { label: string; bg: string; border: string }> = {
    lecture: {
        label: "Lecture",
        bg: "var(--mantine-color-brand-0)",
        border: "var(--mantine-color-brand-2)",
    },
    tutorial: {
        label: "Tutorial",
        bg: "var(--mantine-color-orange-0)",
        border: "var(--mantine-color-orange-2)",
    },
    lab: {
        label: "Lab",
        bg: "var(--mantine-color-green-0)",
        border: "var(--mantine-color-green-2)",
    },
};

function SessionBlock({ session }: { session: GroupSession }) {
    const style = SESSION_STYLE[session.sessionType];

    return (
        <Box
            style={{
                background: style.bg,
                border: `1px solid ${style.border}`,
                borderRadius: 12,
                padding: "8px 10px",
            }}
        >
            <Text fz={12} fw={700} lh={1.3}>
                {session.courseCode}
            </Text>
            <Text fz={11} c="dimmed" lh={1.3} lineClamp={2}>
                {session.courseName}
            </Text>
            <Text fz={11} fw={600} lh={1.4} mt={2}>
                {style.label}
                {session.groupNumber && session.groupNumber !== "shared"
                    ? ` · Group ${session.groupNumber}`
                    : ""}
            </Text>
            <Text fz={11} lh={1.4}>
                {session.startTime} – {session.endTime}
            </Text>
            <Group gap={4} wrap="nowrap">
                <IconMapPin size={11} color="var(--app-text-muted)" />
                <Text fz={11} lh={1.4}>
                    {session.location}
                </Text>
            </Group>
            {session.instructor && (
                <Group gap={4} wrap="nowrap">
                    <IconUser size={11} color="var(--app-text-muted)" />
                    <Text fz={11} c="dimmed" lh={1.4} lineClamp={1}>
                        {session.instructor}
                    </Text>
                </Group>
            )}
        </Box>
    );
}

function DayColumn({ day }: { day: GroupWeekDay }) {
    return (
        <Stack gap={8} style={{ minWidth: 0 }}>
            <Box
                style={{
                    borderBottom: "1px solid var(--app-border)",
                    paddingBottom: 6,
                }}
            >
                <Text fz={13} fw={600} ta="center">
                    {day.day}
                </Text>
            </Box>

            {day.isDayOff ? (
                <Box
                    style={{
                        border: "1px dashed var(--app-border)",
                        borderRadius: 12,
                        padding: "12px 8px",
                    }}
                >
                    <Text fz={11} c="dimmed" ta="center">
                        Day off
                    </Text>
                </Box>
            ) : (
                day.sessions.map((session) => (
                    <SessionBlock
                        key={`${session.courseCode}-${session.sessionType}-${session.startTime}`}
                        session={session}
                    />
                ))
            )}
        </Stack>
    );
}

function plural(count: number, noun: string): string {
    return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** One eligible destination group: its identity, capacity, and full week. */
export function SwapGroupCard({
    group,
    selected,
    selecting,
    deadlinePassed = false,
    onToggle,
}: {
    group: EligibleGroup;
    selected: boolean;
    selecting?: boolean;
    deadlinePassed?: boolean;
    onToggle: () => void;
}) {
    const { lecture, tutorial, lab } = group.sessionCounts;

    return (
        <Panel>
            <Stack gap={18}>
                <Group justify="space-between" align="flex-start" wrap="wrap" gap={12}>
                    <Box>
                        <Group gap={10} align="center">
                            <Text fz={16} fw={650}>
                                Group {group.studyGroup}
                            </Text>
                            <Badge variant="light" color="gray">
                                {group.major} · Semester {group.semester}
                            </Badge>
                        </Group>
                        <Text fz={13} c="dimmed" mt={4}>
                            {plural(lecture, "lecture")} · {plural(tutorial, "tutorial")} ·{" "}
                            {plural(lab, "lab")}
                            {group.daysOff.length > 0 && ` · Days off: ${group.daysOff.join(", ")}`}
                        </Text>
                    </Box>

                    <Group gap={10}>
                        <Badge
                            size="lg"
                            variant="light"
                            color={group.seatsAvailable > 5 ? "green" : "orange"}
                        >
                            {plural(group.seatsAvailable, "seat")} left
                        </Badge>
                        <Button
                            color="brand"
                            variant={selected ? "light" : "filled"}
                            loading={selecting}
                            disabled={!group.hasSpace || deadlinePassed}
                            onClick={onToggle}
                        >
                            {selected
                                ? "Selected"
                                : deadlinePassed
                                  ? "Swap deadline passed"
                                  : "Select group"}
                        </Button>
                    </Group>
                </Group>

                <Group gap={6}>
                    {group.courseCodes.map((courseCode) => (
                        <Badge key={courseCode} variant="light" color="gray">
                            {courseCode}
                        </Badge>
                    ))}
                </Group>

                <Box style={{ overflowX: "auto" }}>
                    <Box
                        style={{
                            display: "grid",
                            gridTemplateColumns: `repeat(${group.week.length}, minmax(150px, 1fr))`,
                            gap: 12,
                            minWidth: group.week.length * 150,
                        }}
                    >
                        {group.week.map((day) => (
                            <DayColumn key={day.day} day={day} />
                        ))}
                    </Box>
                </Box>
            </Stack>
        </Panel>
    );
}
