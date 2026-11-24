import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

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
    Progress,
    Group,
    Paper,
    Stack,
    Text,
    Textarea,
} from "@mantine/core";

import { IconArrowsLeftRight, IconCalendarOff } from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import { DraftMeetingModal, type DraftMeetingDraft } from "../components/DraftMeetingModal.tsx";
import { ScheduleReviewActions } from "../components/ScheduleReviewActions.tsx";
import { SlotChangeRequestModal } from "../components/SlotChangeRequestModal.tsx";
import { AdvisingStudentSchedule } from "../components/AdvisingStudentSchedule.tsx";
import { PreferenceConflictsAlert } from "../components/CreatePreference.tsx";
import { RegisteredCourses } from "../components/RegisteredCourses.tsx";
import { MandatoryCoursesCard } from "../components/MandatoryCoursesCard.tsx";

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
import { showSuccess } from "../utils/feedback.ts";
import { getEligibleSwapGroups } from "../api/swaps.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDateTime, daysUntil, formatDate } from "../utils/format.ts";
import { LoadingState, ErrorState } from "../components/ui/PageStates.tsx";
import { NextClassCard } from "../components/schedule/NextClassCard.tsx";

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
            <Paper p={24}>
                <Stack gap={12}>
                    <Box>
                        <Text fw={600}>Process this schedule</Text>
                        <Text fz="xs" c="dimmed">
                            Processing finalizes the schedule. The student can view and download
                            it, but cannot submit pre-processing slot-change requests.
                        </Text>
                    </Box>
                    {error && !confirmationOpen && <Alert color="red">{error}</Alert>}
                    <Button w="fit-content" onClick={() => setConfirmationOpen(true)}>
                        Process schedule
                    </Button>
                </Stack>
            </Paper>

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
            <Paper p={24}>
                <Stack gap={12}>
                    <Box>
                        <Text fw={600}>Reopen this schedule</Text>
                        <Text fz="xs" c="dimmed">
                            Reopening returns it to a hidden draft. The student will not see it
                            again until it is completed, validated, and marked Ready for Student
                            Review.
                        </Text>
                    </Box>
                    {error && !opened && <Alert color="red">{error}</Alert>}
                    <Button
                        w="fit-content"
                        onClick={() => {
                            setError(null);
                            setReason("");
                            setReasonError(null);
                            setOpened(true);
                        }}
                    >
                        Reopen schedule
                    </Button>
                </Stack>
            </Paper>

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

/*
 * Visual-only credit hours card for the schedule page.
 * This is currently a UI placeholder and does not use backend credit-hour data.
 * Replace these constants with real data when the backend exposes it.
 */
const PLACEHOLDER_USED_HOURS = 12;
const PLACEHOLDER_ALLOWED_HOURS = 15;

function CreditHoursCard() {
    const percent = Math.min(100, (PLACEHOLDER_USED_HOURS / PLACEHOLDER_ALLOWED_HOURS) * 100);

    return (
        <Paper
            bg="white"
            p={24}
            h="100%"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <Group justify="space-between" align="center" wrap="nowrap">
                <Text fz="lg" fw={600}>
                    Credit hours
                </Text>

                <Text fz="xs" c="dark">
                    <Text component="span" fw={700} inherit>
                        {PLACEHOLDER_USED_HOURS}
                    </Text>{" "}
                    <Text component="span" c="dimmed" fw={400} inherit>
                        of {PLACEHOLDER_ALLOWED_HOURS} allowed
                    </Text>
                </Text>
            </Group>

            <Progress value={percent} size={8} radius="xl" mt={16} color="brand" />
        </Paper>
    );
}

function ScheduleResult({
    studentId,
    showPreferences = false,
    showMandatoryCourses = false,
    canCreate = false,
    aside,
}: {
    studentId?: string;
    /** Beside the next class, on the student's own schedule. */
    aside?: ReactNode;
    showPreferences?: boolean;
    showMandatoryCourses?: boolean;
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

    if (unavailable) {
        return (
            <Stack gap={24}>
                {showMandatoryCourses && studentId && !isNormalStudent && (
                    <MandatoryCoursesCard studentId={studentId} layout="table" />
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

    // Mandatory courses and credit hours exist only for advising schedules; a
    // Coordinator viewing a normal student's standard schedule sees just the schedule.
    const showAdvisingCards = showMandatoryCourses && schedule.kind === "advising";

    /*
     * Preferences are only relevant while an Advisor/Coordinator is
     * creating or updating a draft schedule.
     */
    const showPreferencesPanel = Boolean(
        showPreferences && studentId && schedule.status === "draft",
    );

    const calendarCard = (
        <Stack gap={24}>
            {studentId && schedule.canEdit && canCreate && (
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
            {(schedule.advisingWarnings?.length ?? 0) > 0 && (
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
            {(schedule.offeringDataWarnings?.length ?? 0) > 0 && (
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
                    headerActions={
                        !studentId && user?.role === "Normal Student" ? (
                            <ScheduleExportActions schedule={schedule} />
                        ) : undefined
                    }
                    onEditMeeting={
                        schedule.canEdit
                            ? (index, meeting) =>
                                  setEditor({
                                      mode: "edit",
                                      index,
                                      meeting,
                                  })
                            : undefined
                    }
                    onAssignSession={
                        schedule.canEdit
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

            {(schedule.revisionComments?.length ?? 0) > 0 && (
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

    const coursesBlock = (
        <>
            {!studentId && user?.role === "Normal Student" ? null : (
                <>
                    {coursesError && <Alert color="red">{coursesError}</Alert>}
                    {courses && (
                        <RegisteredCourses
                            courses={courses.courses}
                            totalCreditHours={courses.totalRegisteredCreditHours}
                            creditHoursComplete={courses.creditHoursComplete}
                        />
                    )}
                </>
            )}
        </>
    );

    return (
        <Stack gap={16}>
            {!studentId && schedule.status === "processed" && !schedule.projectOnly && (
                <NextClassCard schedule={schedule} aside={aside} />
            )}
            {showPreferencesPanel && studentId ? (
                /*
                 * Draft + advisor/coordinator: 9/3 layout. The right column
                 * holds Credit Hours and the sticky Student Preferences panel
                 * next to the schedule.
                 */
                <Grid align="start">
                    <Grid.Col span={{ base: 12, lg: 9 }}>
                        <Box id="printable-schedule">
                            <Stack gap={24}>
                                {showAdvisingCards && studentId && (
                                    <MandatoryCoursesCard studentId={studentId} layout="table" />
                                )}

                                {calendarCard}

                                {reviewBlock}

                                {coursesBlock}
                            </Stack>
                        </Box>
                    </Grid.Col>

                    <Grid.Col span={{ base: 12, lg: 3 }}>
                        <Stack gap={24}>
                            {showAdvisingCards && <CreditHoursCard />}

                            <StudentPreferencesPanel studentId={studentId} />
                        </Stack>
                    </Grid.Col>
                </Grid>
            ) : (
                /*
                 * No preferences panel (not a draft, or read-only role):
                 * Mandatory Courses and Credit Hours share a top row, and the
                 * schedule fills the full page width below them.
                 */
                <Box id="printable-schedule">
                    <Stack gap={24}>
                        {studentId && showAdvisingCards && (
                            <Grid align="stretch">
                                <Grid.Col span={{ base: 12, lg: 9 }}>
                                    {showAdvisingCards && studentId && (
                                        <MandatoryCoursesCard
                                            studentId={studentId}
                                            layout="table"
                                        />
                                    )}
                                </Grid.Col>

                                {showAdvisingCards && (
                                    <Grid.Col span={{ base: 12, lg: 3 }}>
                                        <CreditHoursCard />
                                    </Grid.Col>
                                )}
                            </Grid>
                        )}

                        {calendarCard}

                        {reviewBlock}

                        {coursesBlock}
                    </Stack>
                </Box>
            )}

            {/* Req 58: Advisors and Coordinators see the student's preferences while editing */}
            {studentId && schedule.preferenceConflicts && (
                <>
                    <PreferenceConflictsAlert items={schedule.preferenceConflicts} />
                </>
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
): Promise<DirectoryStudent[]> {
    if (!managing) return (await listScheduleStudents(search)).students;

    const { term, students } = await listAdvisingScheduleStudents(search);
    return students.map((student) => ({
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
}

const DIRECTORY_FILTERS = { search: "" };

function StudentDirectory({ onSelect }: { onSelect: (studentId: string) => void }) {
    const { user } = useAuth();
    const managing = user?.role === "Advisor" || user?.role === "Coordinator";
    const { filters, applied, appliedKey, setFilters, clear, active } =
        useFilterParams(DIRECTORY_FILTERS);
    const { data, error, reload } = useLoad(
        () => loadScheduleStudents(applied.search, managing),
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
                                <AdvisingScheduleAction
                                    inList
                                    studentId={student.studentId}
                                    known={student.known}
                                />
                            ) : (
                                <Button
                                    variant="light"
                                    size="xs"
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

    const navigate = useNavigate();
    const [swapDeadline, setSwapDeadline] = useState<string | null>(null);
    const [swapDeadlineOpen, setSwapDeadlineOpen] = useState(false);
    const [swapAvailabilityError, setSwapAvailabilityError] = useState<string | null>(null);

    const { studentId: routeStudentId } = useParams();

    const [params, setParams] = useSearchParams();

    const selectedId = routeStudentId ?? params.get("student");

    const staff = isStaffRole(user?.role);

    useEffect(() => {
        if (user?.role !== "Normal Student") return;
        let cancelled = false;
        getEligibleSwapGroups()
            .then((result) => {
                if (cancelled) return;
                setSwapDeadlineOpen(!result.swapDeadlinePassed);
                setSwapDeadline(result.swapDeadline);
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                if (!(err instanceof ApiError && err.status === 404)) {
                    setSwapAvailabilityError(errorMessage(err));
                }
                setSwapDeadlineOpen(false);
            });
        return () => {
            cancelled = true;
        };
    }, [user?.role]);

    const swapDays = daysUntil(swapDeadline);
    const swapAside = swapDeadlineOpen ? (
        <Group gap={16}>
            {swapDeadline && (
                <Box>
                    <Text fz="xs" c="dimmed">
                        Swaps close
                    </Text>
                    <Text fz="sm" fw={600}>
                        {formatDate(swapDeadline)}
                        {swapDays !== null &&
                            swapDays >= 0 &&
                            ` · ${swapDays === 0 ? "today" : `${swapDays} day${swapDays === 1 ? "" : "s"} left`}`}
                    </Text>
                </Box>
            )}
            <Button
                leftSection={<IconArrowsLeftRight size={16} />}
                onClick={() => navigate("/swap-schedule")}
            >
                Request schedule swap
            </Button>
        </Group>
    ) : undefined;

    const canViewPreferences = user?.role === "Advisor" || user?.role === "Coordinator";

    const canViewMandatoryCourses =
        !slotSelection && (user?.role === "Advisor" || user?.role === "Coordinator");

    const canCreateSchedule = canViewMandatoryCourses;

    const title = slotSelection
        ? "Choose schedule slots"
        : !staff
          ? "My schedule"
          : selectedId
            ? "Student's schedule"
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

    // An advisor's schedules are in the Advising students list.
    if (user?.role === "Advisor" && !selectedId) {
        return <Navigate to="/advising-students" replace />;
    }

    return (
        <Stack gap={selectedId || !staff ? 16 : 24} style={{ flex: 1 }}>
            <AppHeader title={title} subtitle={subtitle} />

            {swapAvailabilityError && !staff && user?.role === "Normal Student" && (
                <Alert color="red" className="print-hidden">
                    Could not check the schedule swap deadline: {swapAvailabilityError}
                </Alert>
            )}

            {isAdvisingStudent ? (
                <AdvisingStudentSchedule />
            ) : (
                !staff && <ScheduleResult aside={swapAside} />
            )}

            {staff && selectedId && (
                <ScheduleResult
                    key={selectedId}
                    studentId={selectedId}
                    showPreferences={canViewPreferences}
                    showMandatoryCourses={canViewMandatoryCourses}
                    canCreate={canCreateSchedule}
                />
            )}

            {staff && !selectedId && (
                <StudentDirectory onSelect={(studentId) => setParams({ student: studentId })} />
            )}
        </Stack>
    );
}
