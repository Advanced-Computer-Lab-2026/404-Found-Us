import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Paper,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import { IconArrowLeft, IconCalendarOff, IconSearch } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { WeeklyScheduleCalendar } from "../components/WeeklySchedule.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import {
    getMySchedule,
    getStudentSchedule,
    listScheduleStudents,
    type ScheduleStudent,
    type WeeklySchedule,
} from "../api/schedules.ts";

function isStaffRole(role: string | undefined): boolean {
    return role === "Advisor" || role === "Coordinator" || role === "Administrator";
}

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

function ScheduleResult({ studentId }: { studentId?: string }) {
    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [unavailable, setUnavailable] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        const request = studentId ? getStudentSchedule(studentId) : getMySchedule();
        request
            .then((result) => {
                if (!cancelled) setSchedule(result);
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                if (err instanceof ApiError && err.status === 404) {
                    setUnavailable(err.message);
                } else {
                    setError(errorMessage(err));
                }
            });

        return () => {
            cancelled = true;
        };
    }, [studentId]);

    if (error) return <Alert color="red">{error}</Alert>;

    if (unavailable) {
        return (
            <Paper radius="xl" p={32}>
                <Stack align="center" gap={8}>
                    <IconCalendarOff size={28} color="var(--mantine-color-gray-5)" />
                    <Text fw={600}>Schedule unavailable</Text>
                    <Text fz={14} c="dimmed" ta="center">
                        {unavailable}
                    </Text>
                </Stack>
            </Paper>
        );
    }

    if (!schedule) {
        return (
            <Center py={40}>
                <Loader color="brand" />
            </Center>
        );
    }

    return (
        <Paper radius="xl" p={24}>
            <WeeklyScheduleCalendar schedule={schedule} />
        </Paper>
    );
}

function StudentDirectory({ onSelect }: { onSelect: (studentId: string) => void }) {
    const [search, setSearch] = useState("");
    const [students, setStudents] = useState<ScheduleStudent[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        listScheduleStudents(search)
            .then((result) => {
                if (!cancelled) setStudents(result.students);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });

        return () => {
            cancelled = true;
        };
    }, [search]);

    return (
        <Paper radius="xl" p={24}>
            <Stack gap={16}>
                <TextInput
                    placeholder="Search by name, student ID, or email"
                    leftSection={<IconSearch size={16} />}
                    value={search}
                    onChange={(event) => {
                        setStudents(null);
                        setError(null);
                        setSearch(event.currentTarget.value);
                    }}
                />
                {error && <Alert color="red">{error}</Alert>}
                {!students && !error && (
                    <Center py={24}>
                        <Loader color="brand" size="sm" />
                    </Center>
                )}
                {students && students.length === 0 && (
                    <Text fz={14} c="dimmed">
                        No students match this search.
                    </Text>
                )}
                <Stack gap={8}>
                    {students?.map((student) => (
                        <Box
                            key={student.studentId ?? student.email}
                            component="button"
                            type="button"
                            onClick={() => {
                                if (student.studentId) onSelect(student.studentId);
                            }}
                            style={{
                                textAlign: "left",
                                background: "white",
                                border: "1px solid var(--mantine-color-gray-2)",
                                borderRadius: 16,
                                padding: 16,
                                cursor: "pointer",
                            }}
                        >
                            <Group justify="space-between" wrap="nowrap">
                                <Box>
                                    <Text fz={15} fw={600}>
                                        {student.fullName}
                                    </Text>
                                    <Text fz={13} c="dimmed">
                                        {student.studentId} · {student.major} · Semester{" "}
                                        {student.currentSemester}
                                    </Text>
                                </Box>
                                <Badge variant="light" color="gray">
                                    {student.scheduleStatus}
                                </Badge>
                            </Group>
                        </Box>
                    ))}
                </Stack>
            </Stack>
        </Paper>
    );
}

export function SchedulePage() {
    const { user } = useAuth();
    const [params, setParams] = useSearchParams();
    const selectedId = params.get("student");
    const staff = isStaffRole(user?.role);

    const title = staff ? "Schedules" : "My schedule";
    const subtitle = staff
        ? user?.role === "Administrator"
            ? "Read-only weekly schedules for students"
            : "Weekly schedules for advising students"
        : "Your current weekly lectures, tutorials, and labs";

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader title={title} subtitle={subtitle} />

            {staff && selectedId && (
                <Button
                    variant="subtle"
                    color="gray"
                    leftSection={<IconArrowLeft size={16} />}
                    w="fit-content"
                    onClick={() => setParams({})}
                >
                    Back to students
                </Button>
            )}

            {!staff && <ScheduleResult />}

            {staff && selectedId && <ScheduleResult key={selectedId} studentId={selectedId} />}

            {staff && !selectedId && (
                <StudentDirectory onSelect={(studentId) => setParams({ student: studentId })} />
            )}
        </Stack>
    );
}
