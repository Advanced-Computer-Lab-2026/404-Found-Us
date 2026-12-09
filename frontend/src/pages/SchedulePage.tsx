import { useEffect, useRef, useState, type ComponentProps } from "react";

import { Navigate, Link, useNavigate, useParams, useSearchParams } from "react-router";
import { AdvisingScheduleAction } from "../components/AdvisingScheduleAction.tsx";
import {listAdvisingScheduleStudents,} from "../api/advisingSchedules.ts";
import {
    Alert,
    Anchor,
    Box,
    Button,
    Grid,
    Modal,
    Group,
    Paper,
    Stack,
    Tabs,
    Text,
    Textarea,
} from "@mantine/core";

import { IconCalendarOff } from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import { ElectiveSurveyPrompt } from "../components/electives/ElectiveSurveyPrompt.tsx";
import { DraftMeetingModal, type DraftMeetingDraft } from "../components/DraftMeetingModal.tsx";
import { ScheduleReviewActions } from "../components/ScheduleReviewActions.tsx";
import { SlotChangeRequestModal } from "../components/SlotChangeRequestModal.tsx";
import { AdvisingStudentSchedule } from "../components/AdvisingStudentSchedule.tsx";
import { PreferenceConflictsAlert } from "../components/CreatePreference.tsx";
import { RegisteredCourses } from "../components/RegisteredCourses.tsx";

import { GoogleCalendarButton } from "../components/GoogleCalendarButton.tsx";
import { ScheduleExportActions } from "../components/ScheduleExportActions.tsx";

import { WeeklyScheduleCalendar } from "../components/WeeklySchedule.tsx";

import { useAuth } from "../context/AuthContext.tsx";

import { ApiError } from "../api/client.ts";

import {
    getRegisteredCourses,
    type RegisteredCourses as RegisteredCoursesPayload,
} from "../api/scheduleCourses.ts";

import {
    createAdvisingSchedule,
    getMySchedule,
    getStudentSchedule,
    listScheduleStudents,
    type ScheduleStudent,
    type WeeklySchedule,
} from "../api/schedules.ts";
import {
    processAdvisingSchedule,
    reopenAdvisingSchedule,
} from "../api/advisingSchedules.ts";
import { getStudentById } from "../api/students.ts";

import { StudentPreferencesPanel } from "../components/StudentPreferencesPanel.tsx";

import { ScheduleRecommendations } from "../components/ScheduleRecommendations.tsx";
import { showError, showSuccess } from "../utils/feedback.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDateTime } from "../utils/format.ts";
import { LoadingState, ErrorState } from "../components/ui/PageStates.tsx";
import { NextClassLine } from "../components/schedule/NextClassLine.tsx";

function isStaffRole(role: string | undefined): boolean {
    return role === "Advisor" || role === "Coordinator" || role === "Administrator";
}

function ProcessScheduleAction({
    studentId,
    schedule,
    onUpdated,
}: {
    studentId: string;
    schedule: WeeklySchedule;
    onUpdated: (schedule: WeeklySchedule) => void;
}) {
    const [confirmationOpen, setConfirmationOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const submittingRef = useRef(false);

    async function handleProcess() {
        if (submittingRef.current) return;

        submittingRef.current = true;
        setSubmitting(true);
        setError(null);
        try {
            const processed = await processAdvisingSchedule(studentId, schedule.term.id);
            if (processed.status !== "processed") {
                setError("The server did not confirm that the schedule was processed.");
                return;
            }

            onUpdated(await getStudentSchedule(studentId));
            showSuccess("Schedule finalized", "The schedule has been processed and published to the student.");
            setConfirmationOpen(false);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            submittingRef.current = false;
            setSubmitting(false);
        }
    }

    return (
        <>
            {/* Just the button, above the calendar, so it is visible without scrolling. */}
            <Stack gap={8} className="print-hidden">
                <Group justify="flex-end">
                    <Button size="sm" onClick={() => setConfirmationOpen(true)}>
                        Process schedule
                    </Button>
                </Group>
                {error && !confirmationOpen && <Alert color="red">{error}</Alert>}
            </Stack>

            <Modal
                opened={confirmationOpen}
                onClose={() => {
                    if (!submitting) setConfirmationOpen(false);
                }}
                title="Process this schedule?"
                centered
                radius="lg"
                size="sm"
            >
                <Stack gap={16}>
                    <Text fz="sm">
                        This finalizes the schedule. Any pending slot-change request or unresolved
                        approval/payment choice must be resolved before processing.
                    </Text>
                    {error && <ErrorState message={error} />}
                    <Group justify="flex-end" gap={10}>
                        <Button
                            variant="default"
                            disabled={submitting}
                            onClick={() => setConfirmationOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            loading={submitting}
                            disabled={submitting}
                            onClick={() => void handleProcess()}
                        >
                            Confirm processing
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </>
    );
}

function ReopenScheduleAction({
    studentId,
    schedule,
    onUpdated,
    onReopened,
}: {
    studentId: string;
    schedule: WeeklySchedule;
    onUpdated: (schedule: WeeklySchedule) => void;
    onReopened: () => void;
}) {
    const [opened, setOpened] = useState(false);
    const [reason, setReason] = useState("");
    const [reasonError, setReasonError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const submittingRef = useRef(false);

    function closeDialog() {
        if (submittingRef.current) return;
        setOpened(false);
        setReason("");
        setReasonError(null);
    }

    async function handleReopen() {
        if (submittingRef.current) return;

        const trimmedReason = reason.trim();
        if (!trimmedReason) {
            setReasonError("A reason is required to reopen this schedule.");
            return;
        }

        submittingRef.current = true;
        setSubmitting(true);
        setError(null);
        setReasonError(null);
        try {
            const reopened = await reopenAdvisingSchedule(
                studentId,
                schedule.term.id,
                trimmedReason,
            );
            if (reopened.status !== "draft") {
                setError("The server did not confirm that the schedule was reopened.");
                return;
            }

            onUpdated(await getStudentSchedule(studentId));
            onReopened();
            showSuccess("Schedule reopened", "The schedule has returned to draft status for editing.");
            setOpened(false);
            setReason("");
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            submittingRef.current = false;
            setSubmitting(false);
        }
    }

    return (
        <>
            {/* Just the button, above the calendar; the dialog explains what reopening does. */}
            <Stack gap={8} className="print-hidden">
                <Group justify="flex-end">
                    <Button
                        size="sm"
                        onClick={() => {
                            setError(null);
                            setReason("");
                            setReasonError(null);
                            setOpened(true);
                        }}
                    >
                        Reopen schedule
                    </Button>
                </Group>
                {error && !opened && <Alert color="red">{error}</Alert>}
            </Stack>

            <Modal
                opened={opened}
                onClose={closeDialog}
                title="Reopen this processed schedule?"
                size="sm"
            >
                <Stack gap={16}>
                    <Text fz="sm" c="dimmed">
                        The schedule will return to Draft and be hidden from the student until it
                        is ready for review again.
                    </Text>
                    {error && <ErrorState message={error} />}
                    <Textarea
                        label="Reason for reopening"
                        placeholder="Explain why this schedule needs to be reopened."
                        value={reason}
                        onChange={(event) => {
                            const value = event.currentTarget.value;
                            setReason(value);
                            if (value.trim()) setReasonError(null);
                        }}
                        error={reasonError}
                        required
                        maxLength={1000}
                        autosize
                        minRows={3}
                    />
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" disabled={submitting} onClick={closeDialog}>
                            Cancel
                        </Button>
                        <Button
                            loading={submitting}
                            disabled={submitting}
                            onClick={() => void handleReopen()}
                        >
                            Reopen schedule
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </>
    );
}

function ScheduleResult({
    studentId,
    showPreferences = false,
    canCreate = false,
}: {
    studentId?: string;
    showPreferences?: boolean;
    canCreate?: boolean;
}) {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
    const [advisorAssignment, setAdvisorAssignment] = useState<{
        key: string;
        advisorId: string | null;
        error: string | null;
    } | null>(null);

    const [error, setError] = useState<string | null>(null);

    const [unavailable, setUnavailable] = useState<string | null>(null);

    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);

    const [editor, setEditor] = useState<DraftMeetingDraft | null>(null);

    const [params, setParams] = useSearchParams();
    const tab = params.get("tab") === "courses" ? "courses" : "schedule";
    function selectTab(value: string | null) {
        setParams(value === "courses" ? { tab: value } : {}, { replace: true });
    }

    const [courses, setCourses] = useState<RegisteredCoursesPayload | null>(null);

    const [coursesError, setCoursesError] = useState<string | null>(null);
    const [changeRequestSent, setChangeRequestSent] = useState<string | null>(null);
    const [slotChangeOpen, setSlotChangeOpen] = useState(false);
    const [slotChangeSent, setSlotChangeSent] = useState(false);

    useEffect(() => {
        if (!studentId || user?.role !== "Advisor" || !user.id) return;

        let cancelled = false;
        const key = `${studentId}:${user.id}`;
        getStudentById(studentId)
            .then((student) => {
                if (!cancelled) {
                    setAdvisorAssignment({
                        key,
                        advisorId: student.assignedAdvisor?.id ?? null,
                        error: null,
                    });
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setAdvisorAssignment({
                        key,
                        advisorId: null,
                        error: errorMessage(err),
                    });
                }
            });

        return () => {
            cancelled = true;
        };
    }, [studentId, user?.id, user?.role]);

    // Staff viewing a student: is it a normal student? Their page shows only the schedule,
    // with no advising cards, recommendations or "Create schedule".
    const [isNormalStudent, setIsNormalStudent] = useState(false);
    useEffect(() => {
        if (!studentId || user?.role !== "Coordinator") return;
        let cancelled = false;
        getStudentById(studentId)
            .then((student) => {
                if (!cancelled) setIsNormalStudent(student.studentType === "Normal");
            })
            .catch(() => {
                // Unknown type: keep the advising view, as before.
            });
        return () => {
            cancelled = true;
        };
    }, [studentId, user?.role]);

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

    if (error) return <ErrorState message={error} />;

    async function handleCreate() {
        if (!studentId) return;
        setCreating(true);
        setCreateError(null);

        try {
            const created = await createAdvisingSchedule(studentId);
            setSchedule(created);
            setUnavailable(null);
        } catch (err) {
            setCreateError(errorMessage(err));
        } finally {
            setCreating(false);
        }
    }

    // Staff viewing a student with no schedule yet (Not Started): one line, no actions.
    // Drafts are created from the advising-students list (Req 62).
    if (unavailable && studentId) {
        return (
            <Paper p={32}>
                <Stack align="center" gap={8}>
                    <IconCalendarOff size={28} color="var(--mantine-color-gray-5)" />
                    <Text fw={600}>No schedule created</Text>
                </Stack>
            </Paper>
        );
    }

    if (unavailable) {
        return (
            <Stack gap={24}>
                {!studentId && (
                    <Group justify="flex-end" mb={-12}>
                        <GoogleCalendarButton />
                    </Group>
                )}
                <Paper p={32}>
                    <Stack align="center" gap={8}>
                        <IconCalendarOff size={28} color="var(--mantine-color-gray-5)" />

                        <Text fw={600}>Schedule unavailable</Text>
                        <Text fz="sm" c="dimmed" ta="center">
                            {unavailable}
                        </Text>

                        {createError && (
                            <Alert color="red" mt={8}>
                                {createError}
                            </Alert>
                        )}

                        {canCreate && !isNormalStudent && (
                            <Button mt={8} loading={creating} onClick={() => void handleCreate()}>
                                Create schedule
                            </Button>
                        )}
                    </Stack>
                </Paper>

                {studentId && canCreate && !isNormalStudent && (
                    <ScheduleRecommendations
                        studentId={studentId}
                        scheduledCodes={[]}
                        canAdd={false}
                        onAdded={setSchedule}
                    />
                )}
            </Stack>
        );
    }

    if (changeRequestSent) {
        return (
            <Paper p={32}>
                <Stack align="center" gap={8}>
                    <Text fw={600}>Change request sent</Text>
                    <Text fz="sm" c="dimmed" ta="center" maw={460}>
                        {changeRequestSent}. Your advisor can see the comment and update the draft.
                        It stays hidden until they mark it ready for review again.
                    </Text>
                </Stack>
            </Paper>
        );
    }

    if (!schedule) {
        return (
            <LoadingState variant="schedule" />
        );
    }

    // Staff viewing a student's schedule (the eye icon) see only the timetable, read-only,
    // in every status, plus its Process/Reopen action (Req 31, 81, 82). Creating and editing
    // the draft, its validation and the student's preferences live on the course and slot
    // selection pages (Req 58, 62, 79), so they are not repeated here.
    const scheduleOnly = Boolean(studentId);
    const showPreferencesPanel = Boolean(
        showPreferences && studentId && schedule.status === "draft" && !scheduleOnly,
    );

    const calendarCard = (
        <Stack gap={24}>
            {studentId && !scheduleOnly && schedule.canEdit && canCreate && (
                <ScheduleRecommendations
                    studentId={studentId}
                    scheduledCodes={[
                        ...new Set([
                            ...schedule.meetings.map((meeting) => meeting.courseCode),
                            ...(schedule.requiredSessions ?? []).map(
                                (session) => session.courseCode,
                            ),
                        ]),
                    ]}
                    canAdd
                    onAdded={setSchedule}
                />
            )}
            {!scheduleOnly && (schedule.advisingWarnings?.length ?? 0) > 0 && (
                <Alert color="orange" title="Prerequisite warning">
                    <Stack gap={2}>
                        {schedule.advisingWarnings?.map((warning) => (
                            <Text key={warning} fz="xs">
                                {warning}
                            </Text>
                        ))}
                    </Stack>
                </Alert>
            )}
            {!scheduleOnly && (schedule.offeringDataWarnings?.length ?? 0) > 0 && (
                <Alert color="orange" title="Offering data needs attention">
                    <Stack gap={2}>
                        {schedule.offeringDataWarnings?.map((warning) => (
                            <Text key={warning} fz="xs">
                                {warning}
                            </Text>
                        ))}
                    </Stack>
                </Alert>
            )}
            <Paper px={20} py={14}>
                <WeeklyScheduleCalendar
                    schedule={schedule}
                    onEditMeeting={
                        schedule.canEdit && !scheduleOnly
                            ? (index, meeting) =>
                                  setEditor({
                                      mode: "edit",
                                      index,
                                      meeting,
                                  })
                            : undefined
                    }
                    onAssignSession={
                        schedule.canEdit && !scheduleOnly
                            ? (session) =>
                                  setEditor({
                                      mode: "add",
                                      session,
                                  })
                            : undefined
                    }
                />
            </Paper>
        </Stack>
    );

    const reviewBlock = (
        <Stack gap={24} className="print-hidden hide-empty">
            {studentId &&
                user?.role === "Advisor" &&
                advisorAssignment?.key === `${studentId}:${user.id}` &&
                advisorAssignment.error && (
                    <Alert color="red">
                        Unable to verify the student assignment: {advisorAssignment.error}
                    </Alert>
                )}

            {!scheduleOnly && (schedule.revisionComments?.length ?? 0) > 0 && (
                <Paper p={24}>
                    <Stack gap={10}>
                        <Text fw={600}>Requested changes</Text>
                        {schedule.revisionComments.map((comment) => (
                            <Box key={`${comment.createdAt}-${comment.body}`}>
                                <Text fz="sm">{comment.body}</Text>
                                <Text fz="xs" c="dimmed">
                                    {formatDateTime(comment.createdAt)}
                                </Text>
                            </Box>
                        ))}
                    </Stack>
                </Paper>
            )}

            {!studentId && schedule.canRespond && (
                <ScheduleReviewActions onChangeRequested={setChangeRequestSent} />
            )}

            {/* Req 40: ask to change one slot while the schedule is Ready for Student Review */}
            {!studentId && schedule.canRespond && (
                <Paper p={24}>
                    <Stack gap={12}>
                        <Box>
                            <Text fw={600}>Need a different slot?</Text>
                            <Text fz="xs" c="dimmed">
                                Ask your advisor to change one lecture, tutorial or lab slot before
                                the advising deadline.
                            </Text>
                        </Box>
                        {slotChangeSent && (
                            <Alert color="green">
                                Slot-change request sent. Track it under{" "}
                                <Anchor component={Link} to="/slot-change-requests">
                                    Slot-change requests
                                </Anchor>
                                .
                            </Alert>
                        )}
                        <Button
                            variant="light"
                            w="fit-content"
                            onClick={() => setSlotChangeOpen(true)}
                        >
                            Request slot change
                        </Button>
                    </Stack>
                    <SlotChangeRequestModal
                        meetings={schedule.meetings}
                        opened={slotChangeOpen}
                        onClose={() => setSlotChangeOpen(false)}
                        onSubmitted={() => setSlotChangeSent(true)}
                    />
                </Paper>
            )}
        </Stack>
    );

    const currentAdvisorAssignment =
        advisorAssignment?.key === `${studentId}:${user?.id}` ? advisorAssignment : null;
    const canManageAdvisingSchedule =
        user?.role === "Coordinator" ||
        (user?.role === "Advisor" && currentAdvisorAssignment?.advisorId === user.id);

    const timetable =
        showPreferencesPanel && studentId ? (
            <Grid align="start">
                <Grid.Col span={{ base: 12, lg: 9 }}>
                    <Box id="printable-schedule">
                        <Stack gap={24}>
                            {calendarCard}

                            {reviewBlock}
                        </Stack>
                    </Box>
                </Grid.Col>

                <Grid.Col span={{ base: 12, lg: 3 }}>
                    <StudentPreferencesPanel studentId={studentId} />
                </Grid.Col>
            </Grid>
        ) : (
            <Box id="printable-schedule">
                <Stack gap={24}>
                    {calendarCard}

                    {reviewBlock}
                </Stack>
            </Box>
        );

    return (
        <Stack gap={16}>
            {!studentId && schedule.status === "processed" && !schedule.projectOnly && (
                <NextClassLine schedule={schedule} />
            )}
            {studentId &&
                schedule.kind === "advising" &&
                schedule.status === "ready_for_review" &&
                canManageAdvisingSchedule && (
                    <ProcessScheduleAction
                        studentId={studentId}
                        schedule={schedule}
                        onUpdated={setSchedule}
                    />
                )}

            {studentId &&
                schedule.kind === "advising" &&
                schedule.status === "processed" &&
                canManageAdvisingSchedule && (
                    <ReopenScheduleAction
                        studentId={studentId}
                        schedule={schedule}
                        onUpdated={setSchedule}
                        onReopened={() =>
                            navigate(
                                `/advising-students/${encodeURIComponent(studentId)}` +
                                    `/advising-schedule/courses?termId=${encodeURIComponent(schedule.term.id)}`,
                            )
                        }
                    />
                )}

            {studentId ? (
                timetable
            ) : (
                <Tabs value={tab} onChange={selectTab} color="brand" keepMounted={false}>
                    <Tabs.List className="print-hidden" mb={12}>
                        <Tabs.Tab value="schedule">Schedule</Tabs.Tab>
                        <Tabs.Tab value="courses">Courses</Tabs.Tab>
                        {tab === "schedule" && (
                            <Group gap={8} ml="auto" my={2} wrap="nowrap">
                                <GoogleCalendarButton />
                                <ScheduleExportActions schedule={schedule} />
                            </Group>
                        )}
                    </Tabs.List>

                    <Tabs.Panel value="schedule">{timetable}</Tabs.Panel>

                    <Tabs.Panel value="courses">
                        {coursesError && <Alert color="red">{coursesError}</Alert>}
                        {courses ? (
                            <RegisteredCourses
                                courses={courses.courses}
                                totalCreditHours={courses.totalRegisteredCreditHours}
                                creditHoursComplete={courses.creditHoursComplete}
                            />
                        ) : (
                            !coursesError && <LoadingState variant="list" />
                        )}
                    </Tabs.Panel>
                </Tabs>
            )}

            {/* Req 58: Advisors and Coordinators see the student's preferences while editing */}
            {studentId && !scheduleOnly && schedule.preferenceConflicts && (
                <>
                    <PreferenceConflictsAlert items={schedule.preferenceConflicts} />
                </>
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

const SCHEDULE_STATUS_LABELS = {
    draft: "Draft",
    ready_for_review: "Ready for Student Review",
    processed: "Processed",
};

/** A row and, for staff who build schedules, what its button needs to open one. */
type DirectoryStudent = ScheduleStudent & {
    known?: ComponentProps<typeof AdvisingScheduleAction>["known"];
};

async function loadScheduleStudents(
    search: string,
    managing: boolean,
    isCoordinator: boolean,
): Promise<DirectoryStudent[]> {
    if (!managing) return (await listScheduleStudents(search)).students;

    // Coordinators also see normal students; their rows open the read-only schedule view.
    const [{ term, students }, normalStudents] = await Promise.all([
        listAdvisingScheduleStudents(search),
        isCoordinator
            ? listScheduleStudents(search).then((result) =>
                  result.students.filter((student) => student.role === "Normal Student"),
              )
            : Promise.resolve([]),
    ]);
    const advisingStudents: DirectoryStudent[] = students.map((student) => ({
        ...student,
        known: { termId: term.id, schedule: student.schedule },
        role: "Advising Student",
        schedulePhase: student.schedule?.status ?? null,
        scheduleStatus: student.schedule
            ? SCHEDULE_STATUS_LABELS[student.schedule.status]
            : "No schedule",
        visibleToStudent:
            student.schedule?.status === "ready_for_review" ||
            student.schedule?.status === "processed",
    }));
    return [...advisingStudents, ...normalStudents];
}

const DIRECTORY_FILTERS = { search: "" };

function StudentDirectory({ onSelect }: { onSelect: (studentId: string) => void }) {
    const { user } = useAuth();
    const managing = user?.role === "Advisor" || user?.role === "Coordinator";
    const isCoordinator = user?.role === "Coordinator";
    const { filters, applied, appliedKey, setFilters, clear, active } =
        useFilterParams(DIRECTORY_FILTERS);
    const { data, error, reload } = useLoad(
        () => loadScheduleStudents(applied.search, managing, isCoordinator),
        appliedKey,
    );

    return (
        <>
            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student ID, name or GUC email"
                active={active}
                onClear={clear}
            />
            <DataTable<DirectoryStudent>
                rows={data}
                rowKey={(student) => student.studentId ?? student.email}
                error={error}
                onRetry={reload}
                noun="student"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={760}
                empty={
                    active
                        ? { title: "No students match your search" }
                        : { title: "No students to show" }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        render: (student) => (
                            <PersonCell name={student.fullName} detail={student.email} />
                        ),
                    },
                    {
                        key: "id",
                        header: "ID",
                        nowrap: true,
                        render: (student) => student.studentId ?? "—",
                    },
                    {
                        key: "major",
                        header: "Major · Semester",
                        nowrap: true,
                        render: (student) =>
                            `${student.major ?? "—"} · Sem ${student.currentSemester ?? "—"}`,
                    },
                    {
                        key: "status",
                        header: "Schedule status",
                        render: (student) => (
                            <>
                                <StatusBadge
                                    status={
                                        student.schedulePhase
                                            ? (student.scheduleStatus ?? "Draft")
                                            : "No schedule"
                                    }
                                />
                                {student.schedulePhase === "draft" && !student.visibleToStudent && (
                                    <Text fz="xs" c="dimmed" mt={4}>
                                        Hidden from student
                                    </Text>
                                )}
                            </>
                        ),
                    },
                    {
                        key: "actions",
                        header: "Actions",
                        render: (student) =>
                            managing &&
                            student.role === "Advising Student" &&
                            student.studentId ? (
                                // Words, not icons: Create draft, Continue draft or View
                                // schedule, in outlined buttons of one width so they line up.
                                <AdvisingScheduleAction
                                    inList
                                    quiet
                                    studentId={student.studentId}
                                    known={student.known}
                                />
                            ) : (
                                <Button
                                    variant="default"
                                    size="xs"
                                    w={124}
                                    disabled={!student.studentId}
                                    onClick={() => {
                                        if (student.studentId) onSelect(student.studentId);
                                    }}
                                    aria-label={"View schedule for " + student.fullName}
                                >
                                    View schedule
                                </Button>
                            ),
                    },
                ]}
            />
        </>
    );
}

export function SchedulePage({ slotSelection = false }: { slotSelection?: boolean }) {
    const { user } = useAuth();

    const { studentId: routeStudentId } = useParams();

    const [params, setParams] = useSearchParams();

    const selectedId = routeStudentId ?? params.get("student");

    const staff = isStaffRole(user?.role);

    // The title names whose schedule this is; it is loaded on its own, so it shows even
    // when the student has no schedule yet.
    const [studentName, setStudentName] = useState<{ id: string; name: string } | null>(null);
    useEffect(() => {
        if (!staff || !selectedId) return;
        let cancelled = false;
        getStudentById(selectedId)
            .then((student) => {
                if (!cancelled) setStudentName({ id: selectedId, name: student.fullName });
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [staff, selectedId]);
    const shownName = studentName && studentName.id === selectedId ? studentName.name : null;

    const canViewPreferences = user?.role === "Advisor" || user?.role === "Coordinator";

    const canCreateSchedule = !slotSelection && canViewPreferences;

    const title = slotSelection
        ? "Choose schedule slots"
        : !staff
          ? "My schedule"
          : selectedId
            ? shownName
                ? `${shownName}'s schedule`
                : "Student's schedule"
            : "Schedules";

    const isAdvisingStudent = user?.role === "Advising Student";

    const subtitle = slotSelection
        ? "Assign and review every required session, then mark the schedule ready for student review"
        : staff
          ? user?.role === "Administrator"
              ? "Read-only weekly schedules for students"
              : "Weekly schedules for advising students"
          : isAdvisingStudent
            ? "Your advising schedule, slot changes and preferences"
            : "Your next class and your week";

    // A student who opens another student's schedule URL is sent back to their own.
    const deniedOtherSchedule = Boolean(user) && !staff && Boolean(selectedId);
    const deniedToastShown = useRef(false);
    useEffect(() => {
        if (!deniedOtherSchedule || deniedToastShown.current) return;
        deniedToastShown.current = true; // StrictMode runs effects twice; show one toast
        showError("Access denied", "You can only view your own schedule.");
    }, [deniedOtherSchedule]);

    if (deniedOtherSchedule) {
        return <Navigate to="/schedule" replace />;
    }

    // An advisor's schedules are in the Advising students list.
    if (user?.role === "Advisor" && !selectedId) {
        return <Navigate to="/advising-students" replace />;
    }

    return (
        <Stack gap={selectedId || !staff ? 16 : 24} style={{ flex: 1 }}>
            <AppHeader title={title} subtitle={subtitle} />

            {/* Req 129: 9th- and 10th-semester students are prompted for the elective survey. */}
            {!staff && <ElectiveSurveyPrompt />}

            {isAdvisingStudent ? (
                <AdvisingStudentSchedule />
            ) : (
                !staff && <ScheduleResult />
            )}

            {staff && selectedId && (
                <ScheduleResult
                    key={selectedId}
                    studentId={selectedId}
                    showPreferences={canViewPreferences}
                    canCreate={canCreateSchedule}
                />
            )}

            {staff && !selectedId && (
                <StudentDirectory onSelect={(studentId) => setParams({ student: studentId })} />
            )}
        </Stack>
    );
}
