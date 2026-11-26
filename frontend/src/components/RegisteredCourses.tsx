import { useState } from "react";
import { Group, Modal, Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconClock, IconMapPin, IconUser, IconUsersGroup } from "@tabler/icons-react";
import type { CourseSession, RegisteredCourse } from "../api/scheduleCourses.ts";
import type { SessionType } from "../api/schedules.ts";
import { SCHEDULE_SESSION_STYLES } from "./scheduleSessionStyles.ts";
import { groupText, TEACHING_DAYS } from "./schedule/scheduleWeek.ts";
import { DataTable } from "./ui/DataTable.tsx";

const SESSION_ORDER: SessionType[] = ["lecture", "tutorial", "lab"];
const DAYS: readonly string[] = [...TEACHING_DAYS, "Friday"];

function creditLabel(creditHours: number | null): string {
    if (creditHours === null) return "Credit hours not set";
    return `${creditHours} credit ${creditHours === 1 ? "hour" : "hours"}`;
}

/** Lecture, tutorial then lab, each in the order of the week. */
function sessionsOf(course: RegisteredCourse): CourseSession[] {
    return SESSION_ORDER.flatMap((type) =>
        [...course.sessions[type]].sort(
            (a, b) =>
                DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime),
        ),
    );
}

function instructorsOf(course: RegisteredCourse): string {
    const names = sessionsOf(course).flatMap(({ instructor }) => instructor ?? []);
    return [...new Set(names)].join(", ") || "Not assigned";
}

function sessionKey(session: CourseSession): string {
    return `${session.sessionType}-${session.day}-${session.startTime}-${session.groupNumber}`;
}

/** Req 33: the assigned lecture, tutorial and lab of one registered course. */
function CourseDetails({ course }: { course: RegisteredCourse }) {
    const sessions = sessionsOf(course);

    return (
        <Stack gap={16}>
            <Text fz="sm" c="dimmed">
                {course.courseCode} · {creditLabel(course.creditHours)}
            </Text>
            {sessions.map((session) => {
                const style = SCHEDULE_SESSION_STYLES[session.sessionType];
                const details = [
                    [IconClock, `${session.day} ${session.startTime}–${session.endTime}`],
                    [IconMapPin, session.location],
                    [IconUser, session.instructor ?? "Instructor not assigned"],
                    [IconUsersGroup, groupText(session.groupNumber)],
                ] as const;
                return (
                    <Paper
                        key={sessionKey(session)}
                        p={16}
                        radius="md"
                        bg={style.bg}
                        style={{ borderLeft: `3px solid ${style.border}` }}
                    >
                        <Text fw={600} fz="sm" mb={8}>
                            {style.label}
                        </Text>
                        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing={8}>
                            {details.map(([Icon, text]) => (
                                <Group key={text} gap={8} wrap="nowrap">
                                    <Icon size={16} color="var(--mantine-color-gray-6)" />
                                    <Text fz="sm">{text}</Text>
                                </Group>
                            ))}
                        </SimpleGrid>
                    </Paper>
                );
            })}
            {sessions.length === 0 && (
                <Text fz="sm">No lecture, tutorial or lab is assigned for this course.</Text>
            )}
        </Stack>
    );
}

/** Req 32: the registered courses with their credit hours, the total, and their sessions. */
export function RegisteredCourses({
    courses,
    totalCreditHours,
    creditHoursComplete,
}: {
    courses: RegisteredCourse[];
    totalCreditHours: number;
    creditHoursComplete: boolean;
}) {
    const [opened, setOpened] = useState<RegisteredCourse | null>(null);

    if (courses.length === 0) {
        return (
            <Paper p={32}>
                <Text c="dimmed">You have no registered courses for this term.</Text>
            </Paper>
        );
    }

    return (
        <Stack gap={12}>
            <Text fz="sm">
                <Text span inherit fw={700}>
                    {totalCreditHours} registered credit {totalCreditHours === 1 ? "hour" : "hours"}
                </Text>
                {` · ${courses.length} ${courses.length === 1 ? "course" : "courses"}`}
                {!creditHoursComplete && (
                    <Text span inherit c="orange.9">
                        {" · some courses have no credit hours recorded yet"}
                    </Text>
                )}
            </Text>

            <DataTable<RegisteredCourse>
                rows={courses}
                rowKey={(course) => course.courseCode}
                minWidth={560}
                onRowClick={setOpened}
                rowLabel={(course) => `Open the details of ${course.courseCode}`}
                empty={{ title: "You have no registered courses for this term." }}
                columns={[
                    {
                        key: "course",
                        header: "Course",
                        render: (course) => (
                            <Text fz="sm" fw={600}>
                                {course.courseName}
                            </Text>
                        ),
                    },
                    {
                        key: "code",
                        header: "Code",
                        nowrap: true,
                        render: (course) => course.courseCode,
                    },
                    {
                        key: "instructor",
                        header: "Instructor",
                        render: instructorsOf,
                    },
                    {
                        key: "credit",
                        header: "Credit hours",
                        render: (course) => course.creditHours ?? "Not set",
                    },
                ]}
            />

            <Modal
                opened={!!opened}
                onClose={() => setOpened(null)}
                title={opened?.courseName}
                size="md"
            >
                {opened && <CourseDetails course={opened} />}
            </Modal>
        </Stack>
    );
}
