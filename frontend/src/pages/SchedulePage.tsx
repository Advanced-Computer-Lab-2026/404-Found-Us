import { useEffect, useRef, useState } from "react";

import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import {
    Alert,
    Anchor,
    Badge,
    Box,
    Button,
    Center,
    Grid,
    Modal,
    Progress,
    Group,
    Loader,
    Paper,
    Stack,
    Text,
    Textarea,
    TextInput,
} from "@mantine/core";

import { IconArrowLeft, IconCalendarOff, IconSearch, IconSend } from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import { DraftMeetingModal, type DraftMeetingDraft } from "../components/DraftMeetingModal.tsx";
import { ScheduleReviewActions } from "../components/ScheduleReviewActions.tsx";
import { SlotChangeRequestModal } from "../components/SlotChangeRequestModal.tsx";
import {
    MyPreferencesForm,
    PreferenceConflictsAlert,
    UnmetPreferencesAlert,
} from "../components/CreatePreference.tsx";
import { RegisteredCourses } from "../components/RegisteredCourses.tsx";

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
    markScheduleReadyForReview,
    type ScheduleStudent,
    type UnmetPreference,
    type WeeklySchedule,
} from "../api/schedules.ts";
import {
    processAdvisingSchedule,
    reopenAdvisingSchedule,
} from "../api/advisingSchedules.ts";
import { getStudentById } from "../api/students.ts";

import { StudentPreferencesPanel } from "../components/StudentPreferencesPanel.tsx";

import { MandatoryCoursesCard } from "../components/MandatoryCoursesCard.tsx";
import { ScheduleRecommendations } from "../components/ScheduleRecommendations.tsx";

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
            onUpdated(await markScheduleReadyForReview(studentId, schedule.term.id));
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
            <Paper radius="xl" p={24}>
                <Stack gap={12}>
                    <Box>
                        <Text fw={600}>Process this schedule</Text>
                        <Text fz={13} c="dimmed">
                            Processing finalizes the schedule. The student can view and download
                            it, but cannot submit pre-processing slot-change requests.
                        </Text>
                    </Box>
                    {error && !confirmationOpen && <Alert color="red">{error}</Alert>}
                    <Button w="fit-content" onClick={() => setConfirmationOpen(true)}>
                        Process Schedule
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
                    <Text fz={14}>
                        This finalizes the schedule. Any pending slot-change request or unresolved
                        approval/payment choice must be resolved before processing.
                    </Text>
                    {error && <Alert color="red">{error}</Alert>}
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
            <Paper radius="xl" p={24}>
                <Stack gap={12}>
                    <Box>
                        <Text fw={600}>Reopen this schedule</Text>
                        <Text fz={13} c="dimmed">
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
                        Reopen Schedule
                    </Button>
                </Stack>
            </Paper>

            <Modal
                opened={opened}
                onClose={closeDialog}
                title="Reopen this processed schedule?"
                centered
                radius="lg"
                size="sm"
            >
                <Stack gap={16}>
                    <Text fz={14} c="dimmed">
                        The schedule will return to Draft and be hidden from the student until it
                        is ready for review again.
                    </Text>
                    {error && <Alert color="red">{error}</Alert>}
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
                            Reopen Schedule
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
            radius={24}
            p={24}
            h="100%"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <Group justify="space-between" align="center" wrap="nowrap">
                <Text fz={18} fw={600}>
                    Credit Hours
                </Text>

                <Text fz={13} c="dark">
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
}: {
    studentId?: string;
    showPreferences?: boolean;
    showMandatoryCourses?: boolean;
    canCreate?: boolean;
}) {
    const { user } = useAuth();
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
    const [scheduleReopened, setScheduleReopened] = useState(false);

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
                {showMandatoryCourses && studentId && (
                    <MandatoryCoursesCard studentId={studentId} layout="table" />
                )}

                <Paper radius="xl" p={32}>
                    <Stack align="center" gap={8}>
                        <IconCalendarOff size={28} color="var(--mantine-color-gray-5)" />

                        <Text fw={600}>Schedule unavailable</Text>
                        <Text fz={14} c="dimmed" ta="center">
                            {unavailable}
                        </Text>

                        {createError && (
                            <Alert color="red" mt={8}>
                                {createError}
                            </Alert>
                        )}

                        {canCreate && (
                            <Button mt={8} loading={creating} onClick={() => void handleCreate()}>
                                Create schedule
                            </Button>
                        )}
                    </Stack>
                </Paper>

                {studentId && canCreate && (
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

    /*
     * Preferences are only relevant while an Advisor/Coordinator is
     * creating or updating a draft schedule.
     */
    const showPreferencesPanel = Boolean(
        showPreferences && studentId && schedule.status === "draft",
    );

    const calendarCard = (
        <Stack gap={24}>
            {studentId && schedule.canEdit && (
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
                            <Text key={warning} fz={13}>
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
                            <Text key={warning} fz={13}>
                                {warning}
                            </Text>
                        ))}
                    </Stack>
                </Alert>
            )}
            <Paper radius="xl" p={24}>
                <WeeklyScheduleCalendar
                    schedule={schedule}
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
        <Stack gap={24} className="print-hidden">
            {scheduleReopened && schedule.status === "draft" && (
                <Alert color="orange" title="Schedule reopened">
                    This schedule is now a hidden draft. The student cannot access it until it is
                    completed, validated, and marked Ready for Student Review.
                </Alert>
            )}

            {studentId &&
                user?.role === "Advisor" &&
                advisorAssignment?.key === `${studentId}:${user.id}` &&
                advisorAssignment.error && (
                    <Alert color="red">
                        Unable to verify the student assignment: {advisorAssignment.error}
                    </Alert>
                )}

            {(schedule.revisionComments?.length ?? 0) > 0 && (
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

            {/* Req 40: ask to change one slot while the schedule is Ready for Student Review */}
            {!studentId && schedule.canRespond && (
                <Paper radius="xl" p={24}>
                    <Stack gap={12}>
                        <Box>
                            <Text fw={600}>Need a different slot?</Text>
                            <Text fz={13} c="dimmed">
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
            {coursesError && <Alert color="red">{coursesError}</Alert>}

            {courses && (
                <RegisteredCourses
                    courses={courses.courses}
                    totalCreditHours={courses.totalRegisteredCreditHours}
                    creditHoursComplete={courses.creditHoursComplete}
                />
            )}
        </>
    );

    return (
        <Stack gap={24}>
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
                                {showMandatoryCourses && studentId && (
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
                            {showMandatoryCourses && <CreditHoursCard />}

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
                        {studentId && (
                            <Grid align="stretch">
                                <Grid.Col span={{ base: 12, lg: 9 }}>
                                    {showMandatoryCourses && studentId && (
                                        <MandatoryCoursesCard studentId={studentId} layout="table" />
                                    )}
                                </Grid.Col>

                                {showMandatoryCourses && (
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
                        onReopened={() => setScheduleReopened(true)}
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
                                    if (student.studentId) {
                                        onSelect(student.studentId);
                                    }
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

// Req 57: the advising student's schedule with their preferences form, shown
// even before a schedule exists. Unmet preferences are repeated above the
// calendar once the schedule is released.
function AdvisingStudentSchedule() {
    const [unmetPreferences, setUnmetPreferences] = useState<UnmetPreference[]>([]);

    return (
        <Stack gap={24}>
            <UnmetPreferencesAlert items={unmetPreferences} />
            <ScheduleResult />
            <MyPreferencesForm onUnmetChange={setUnmetPreferences} />
        </Stack>
    );
}

export function SchedulePage() {
    const { user } = useAuth();

    const navigate = useNavigate();

    const { studentId: routeStudentId } = useParams();

    const [params, setParams] = useSearchParams();

    const selectedId = routeStudentId ?? params.get("student");

    const staff = isStaffRole(user?.role);

    const canViewPreferences = user?.role === "Advisor" || user?.role === "Coordinator";

    const canViewMandatoryCourses = user?.role === "Advisor" || user?.role === "Coordinator";

    const canCreateSchedule = canViewMandatoryCourses;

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
                        if (routeStudentId) {
                            navigate(`/advising-students/${encodeURIComponent(routeStudentId)}`);
                        } else {
                            setParams({});
                        }
                    }}
                >
                    {routeStudentId ? "Back to student" : "Back to students"}
                </Button>
            )}

            {user?.role === "Advising Student" ? (
                <AdvisingStudentSchedule />
            ) : (
                !staff && <ScheduleResult />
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
