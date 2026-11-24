import { Accordion, Badge, Box, Button, Group, Paper, Stack, Text } from "@mantine/core";
import type { EligibleGroup } from "../api/swaps.ts";
import type { WeeklySchedule } from "../api/schedules.ts";
import { WeeklyScheduleGrid, type ScheduleCalendarMeeting } from "./WeeklySchedule.tsx";
import { weekOf } from "./schedule/scheduleWeek.ts";

function plural(count: number, noun: string): string {
    return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/** One eligible destination group: its identity, capacity, and full week. */
export function SwapGroupCard({
    group,
    currentSchedule,
    currentStudyGroup,
    selected,
    selecting,
    deadlinePassed = false,
    onToggle,
}: {
    group: EligibleGroup;
    currentSchedule: WeeklySchedule;
    currentStudyGroup: string | null;
    selected: boolean;
    selecting?: boolean;
    deadlinePassed?: boolean;
    onToggle: () => void;
}) {
    const { lecture, tutorial, lab } = group.sessionCounts;
    const destinationMeetings: ScheduleCalendarMeeting[] = group.week.flatMap(
        (day) => day.sessions,
    );
    const destinationWeek = weekOf(destinationMeetings);

    return (
        <Paper p={24} withBorder>
            <Stack gap={18}>
                <Group justify="space-between" align="flex-start" wrap="wrap" gap={12}>
                    <Box>
                        <Group gap={10} align="center">
                            <Text fz="lg" fw={700}>
                                Group {group.studyGroup}
                            </Text>
                            <Badge variant="light" color="gray">
                                {group.major} · Semester {group.semester}
                            </Badge>
                        </Group>
                        <Text fz="xs" c="dimmed" mt={4}>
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
                        <Badge key={courseCode} variant="outline" color="brand" radius="sm">
                            {courseCode}
                        </Badge>
                    ))}
                </Group>

                {selected ? (
                    <Group align="flex-start" gap="lg" wrap="wrap">
                        <Box style={{ flex: "1 1 520px", minWidth: 0 }}>
                            <Text fw={600} fz="sm" mb="sm">
                                Your current schedule · Group {currentStudyGroup ?? "—"}
                            </Text>
                            <WeeklyScheduleGrid
                                week={currentSchedule.week}
                                meetings={currentSchedule.meetings}
                            />
                        </Box>
                        <Box style={{ flex: "1 1 520px", minWidth: 0 }}>
                            <Text fw={600} fz="sm" mb="sm">
                                Destination schedule · Group {group.studyGroup}
                            </Text>
                            <WeeklyScheduleGrid
                                week={destinationWeek}
                                meetings={destinationMeetings}
                            />
                        </Box>
                    </Group>
                ) : (
                    <Accordion variant="contained" radius="md">
                        <Accordion.Item value={group.studyGroup}>
                            <Accordion.Control>Preview destination timetable</Accordion.Control>
                            <Accordion.Panel>
                                <WeeklyScheduleGrid
                                    week={destinationWeek}
                                    meetings={destinationMeetings}
                                />
                            </Accordion.Panel>
                        </Accordion.Item>
                    </Accordion>
                )}
            </Stack>
        </Paper>
    );
}
