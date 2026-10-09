import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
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
import { IconArrowLeft, IconCalendarOff, IconSearch, IconSend } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { DraftMeetingModal, type DraftMeetingDraft } from "../components/DraftMeetingModal.tsx";
import { ScheduleReviewActions } from "../components/ScheduleReviewActions.tsx";
import { RegisteredCourses } from "../components/RegisteredCourses.tsx";
import { ScheduleExportActions } from "../components/ScheduleExportActions.tsx";
import { WeeklyScheduleCalendar } from "../components/WeeklySchedule.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import {
    getRegisteredCourses,
    type RegisteredCourses as RegisteredCoursesPayload,
} from "../api/courses.ts";
import {
    getMySchedule,
    getStudentSchedule,
    listScheduleStudents,
    markScheduleReadyForReview,
    type ScheduleStudent,
    type WeeklySchedule,
} from "../api/schedules.ts";

function isStaffRole(role: string | undefined): boolean {
    return role === "Advisor" || role === "Coordinator" || role === "Administrator";
}

function errorMessage(err: unknown): string {
    return err instanceof ApiError ? err.message : "Something went wrong";
}

function ReadyForReviewAction({
    studentId,
    schedule,
    onUpdated,
}: {
    studentId: string;
    schedule: WeeklySchedule;
    onUpdated: (schedule: WeeklySchedule) => void;
}) {
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (schedule.status !== "draft" || !schedule.canEdit) {
        return null;
    }

    const blockers = [
        ...(schedule.blockingIssues ?? []),
        ...(schedule.missingSessions ?? []).map(
            (slot) =>
                `${slot.courseCode} ${slot.sessionType}: ${slot.assigned} of ${slot.required} assigned`,
        ),
    ];

    async function handleClick() {
        setSubmitting(true);
        setError(null);
        try {
            onUpdated(await markScheduleReadyForReview(studentId));
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <Paper radius="xl" p={24}>
            <Stack gap={12}>
                <Box>
                    <Text fw={600}>Release this draft to the student</Text>
                    <Text fz={13} c="dimmed">
                        A draft stays hidden until you mark it Ready for Student Review.
                    </Text>
                </Box>

                {error && <Alert color="red">{error}</Alert>}

                {!schedule.canMarkReadyForReview && blockers.length > 0 && (
                    <Alert color="orange" title="Resolve these first">
                        <Stack gap={2}>
                            {blockers.map((item) => (
                                <Text key={item} fz={13}>
                                    {item}
                                </Text>
                            ))}
                        </Stack>
                    </Alert>
                )}

                <Button
                    leftSection={<IconSend size={16} />}
                    w="fit-content"
                    disabled={!schedule.canMarkReadyForReview}
                    loading={submitting}
                    onClick={() => void handleClick()}
                >
                    Mark Ready for Student Review
                </Button>
            </Stack>
        </Paper>
    );
}

function ScheduleResult({ studentId }: { studentId?: string }) {
    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [unavailable, setUnavailable] = useState<string | null>(null);
    const [editor, setEditor] = useState<DraftMeetingDraft | null>(null);
    const [courses, setCourses] = useState<RegisteredCoursesPayload | null>(null);
    const [coursesError, setCoursesError] = useState<string | null>(null);
    const [changeRequestSent, setChangeRequestSent] = useState<string | null>(null);

    // Registered courses and credit hours are only exposed for the signed-in
    // student's own schedule, so staff viewing a student skip this call.
    useEffect(() => {
        if (studentId) return;
        let cancelled = false;

        getRegisteredCourses()
            .then((result) => {
                if (!cancelled) setCourses(result);
            })
            .catch((err: unknown) => {
                if (!cancelled && !(err instanceof ApiError && err.status === 404)) {
                    setCoursesError(errorMessage(err));
                }
            });

        return () => {
            cancelled = true;
        };
    }, [studentId]);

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

    if (changeRequestSent) {
        return (
            <Paper radius="xl" p={32}>
                <Stack align="center" gap={8}>
                    <Text fw={600}>Change request sent</Text>
                    <Text fz={14} c="dimmed" ta="center" maw={460}>
                        {changeRequestSent}. Your advisor can see the comment and update the draft.
                        It stays hidden until they mark it ready for review again.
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
        <Stack gap={24}>
            <Box id="printable-schedule">
                <Stack gap={24}>
                    <Paper radius="xl" p={24}>
                        <WeeklyScheduleCalendar
                            schedule={schedule}
                            onEditMeeting={
                                schedule.canEdit
                                    ? (index, meeting) =>
                                          setEditor({ mode: "edit", index, meeting })
                                    : undefined
                            }
                            onAssignSession={
                                schedule.canEdit
                                    ? (session) => setEditor({ mode: "add", session })
                                    : undefined
                            }
                        />
                    </Paper>

                    <Stack gap={24} className="print-hidden">
                        {schedule.revisionComments.length > 0 && (
                            <Paper radius="xl" p={24}>
                                <Stack gap={10}>
                                    <Text fw={600}>Requested changes</Text>
                                    {schedule.revisionComments.map((comment) => (
                                        <Box key={`${comment.createdAt}-${comment.body}`}>
                                            <Text fz={14}>{comment.body}</Text>
                                            <Text fz={12} c="dimmed">
                                                {new Date(comment.createdAt).toLocaleString()}
                                            </Text>
                                        </Box>
                                    ))}
                                </Stack>
                            </Paper>
                        )}

                        {!studentId && schedule.canRespond && (
                            <ScheduleReviewActions
                                onAccepted={setSchedule}
                                onChangeRequested={setChangeRequestSent}
                            />
                        )}
                    </Stack>

                    {coursesError && <Alert color="red">{coursesError}</Alert>}

                    {courses && (
                        <RegisteredCourses
                            courses={courses.courses}
                            totalCreditHours={courses.totalRegisteredCreditHours}
                            creditHoursComplete={courses.creditHoursComplete}
                        />
                    )}
                </Stack>
            </Box>

            {courses && (
                <ScheduleExportActions
                    schedule={schedule}
                    courses={courses.courses}
                    totalCreditHours={courses.totalRegisteredCreditHours}
                />
            )}

            {studentId && (
                <ReadyForReviewAction
                    studentId={studentId}
                    schedule={schedule}
                    onUpdated={setSchedule}
                />
            )}

            {studentId && editor && (
                <DraftMeetingModal
                    key={
                        editor.mode === "edit"
                            ? `edit-${editor.index}-${editor.meeting.day}-${editor.meeting.startTime}`
                            : `add-${editor.session.courseCode}-${editor.session.sessionType}`
                    }
                    studentId={studentId}
                    draft={editor}
                    onClose={() => setEditor(null)}
                    onSaved={setSchedule}
                />
            )}
        </Stack>
    );
}

function scheduleBadge(student: ScheduleStudent): { color: string; label: string } {
    if (!student.schedulePhase) {
        return { color: "gray", label: "No schedule" };
    }
    if (student.schedulePhase === "processed" || student.visibleToStudent) {
        return {
            color: student.schedulePhase === "processed" ? "green" : "brand",
            label: student.scheduleStatus ?? "Schedule",
        };
    }
    return {
        color: "orange",
        label: `${student.scheduleStatus ?? "Draft"} · hidden from student`,
    };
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
                    {students?.map((student) => {
                        const badge = scheduleBadge(student);
                        return (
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
                                    <Badge variant="light" color={badge.color}>
                                        {badge.label}
                                    </Badge>
                                </Group>
                            </Box>
                        );
                    })}
                </Stack>
            </Stack>
        </Paper>
    );
}

export function SchedulePage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const { studentId: routeStudentId } = useParams();
    const [params, setParams] = useSearchParams();
    const selectedId = routeStudentId ?? params.get("student");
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
                    onClick={() => {
                        if (routeStudentId) navigate("/advising-students");
                        else setParams({});
                    }}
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
