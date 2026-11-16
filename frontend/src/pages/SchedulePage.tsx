import { useEffect, useState } from "react";

import { Link, useNavigate, useParams, useSearchParams } from "react-router";

import {
    Alert,
    Anchor,
    Badge,
    Box,
    Button,
    Grid,
    Group,
    Progress,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";

import { IconCalendarOff, IconSearch, IconSend, IconUsers } from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import {
    EmptyState,
    FilterPanel,
    ErrorState,
    LoadingState,
    PageBack,
    PageStack,
    Panel,
    RecordRow,
} from "../components/ui/index.tsx";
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

import { StudentPreferencesPanel } from "../components/StudentPreferencesPanel.tsx";

import { MandatoryCoursesCard } from "../components/MandatoryCoursesCard.tsx";
import { ScheduleRecommendations } from "../components/ScheduleRecommendations.tsx";
import { AdvisingScheduleAction } from "../components/AdvisingScheduleAction.tsx";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";
import { StudentProfileLink } from "../components/StudentProfileLink.tsx";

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
        <Panel
            title="Release this draft to the student"
            description="A draft stays hidden until you mark it Ready for Student Review."
        >
            <Stack gap={12}>
                {error && <ErrorState message={error} />}

                {!schedule.canMarkReadyForReview && blockers.length > 0 && (
                    <Alert color="orange" variant="light" title="Resolve these first">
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
                    variant="filled"
                    color="brand"
                    leftSection={<IconSend size={16} />}
                    w="fit-content"
                    disabled={!schedule.canMarkReadyForReview}
                    loading={submitting}
                    onClick={() => void handleClick()}
                >
                    Mark Ready for Student Review
                </Button>
            </Stack>
        </Panel>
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
        <Panel
            title="Credit hours"
            description={`${PLACEHOLDER_USED_HOURS} of ${PLACEHOLDER_ALLOWED_HOURS} allowed`}
            h="100%"
        >
            <Progress
                value={percent}
                size={8}
                radius="xl"
                color="brand"
                aria-label="Credit hours used"
            />
        </Panel>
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
    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);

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
            <Stack gap={16}>
                {showMandatoryCourses && studentId && (
                    <Panel title="Mandatory courses">
                        <MandatoryCoursesCard studentId={studentId} layout="table" />
                    </Panel>
                )}

                <Panel>
                    <EmptyState
                        icon={IconCalendarOff}
                        title="Schedule unavailable"
                        description={unavailable}
                        action={
                            <Stack gap={10} align="center">
                                {createError && <ErrorState message={createError} />}
                                {canCreate && (
                                    <Button
                                        variant="filled"
                                        color="brand"
                                        loading={creating}
                                        onClick={() => void handleCreate()}
                                    >
                                        Create schedule
                                    </Button>
                                )}
                            </Stack>
                        }
                    />
                </Panel>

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
            <EmptyState
                icon={IconSend}
                title="Change request sent"
                description={`${changeRequestSent}. Your advisor can see the comment and update the draft. It stays hidden until they mark it ready for review again.`}
            />
        );
    }

    if (!schedule) {
        return <LoadingState label="Loading schedule…" />;
    }

    /*
     * Preferences are only relevant while an Advisor/Coordinator is
     * creating or updating a draft schedule.
     */
    const showPreferencesPanel = Boolean(
        showPreferences && studentId && schedule.status === "draft",
    );

    const calendarCard = (
        <Stack gap={16}>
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
                <Alert color="orange" variant="light" title="Prerequisite warning">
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
                <Alert color="orange" variant="light" title="Offering data needs attention">
                    <Stack gap={2}>
                        {schedule.offeringDataWarnings?.map((warning) => (
                            <Text key={warning} fz={13}>
                                {warning}
                            </Text>
                        ))}
                    </Stack>
                </Alert>
            )}
            <Panel>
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
            </Panel>
        </Stack>
    );

    const reviewBlock = (
        <Stack gap={16} className="print-hidden">
            {(schedule.revisionComments?.length ?? 0) > 0 && (
                <Panel title="Requested changes">
                    <Stack gap={8}>
                        {schedule.revisionComments.map((comment) => (
                            <RecordRow key={`${comment.createdAt}-${comment.body}`}>
                                <Text fz={14}>{comment.body}</Text>
                                <Text fz={12} c="var(--app-text-muted)">
                                    {new Date(comment.createdAt).toLocaleString()}
                                </Text>
                            </RecordRow>
                        ))}
                    </Stack>
                </Panel>
            )}

            {!studentId && schedule.canRespond && (
                <ScheduleReviewActions
                    onAccepted={setSchedule}
                    onChangeRequested={setChangeRequestSent}
                />
            )}

            {/* Req 40: ask to change one slot while the schedule is Ready for Student Review */}
            {!studentId && schedule.canRespond && (
                <Panel
                    title="Need a different slot?"
                    description="Ask your advisor to change one lecture, tutorial or lab slot before the advising deadline."
                >
                    <Stack gap={12}>
                        {slotChangeSent && (
                            <Alert color="green" variant="light">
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
                </Panel>
            )}
        </Stack>
    );

    const coursesBlock = (
        <>
            {coursesError && <ErrorState message={coursesError} />}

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
        <Stack gap={16}>
            {showPreferencesPanel && studentId ? (
                /*
                 * Draft + advisor/coordinator: 9/3 layout. The right column
                 * holds Credit Hours and the sticky Student Preferences panel
                 * next to the schedule.
                 */
                <Grid align="start">
                    <Grid.Col span={{ base: 12, lg: 9 }}>
                        <Box id="printable-schedule">
                            <Stack gap={16}>
                                {showMandatoryCourses && studentId && (
                                    <Panel title="Mandatory courses">
                                        <MandatoryCoursesCard
                                            studentId={studentId}
                                            layout="table"
                                        />
                                    </Panel>
                                )}

                                {calendarCard}

                                {reviewBlock}

                                {coursesBlock}
                            </Stack>
                        </Box>
                    </Grid.Col>

                    <Grid.Col span={{ base: 12, lg: 3 }}>
                        <Stack gap={16}>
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
                    <Stack gap={16}>
                        {studentId && (
                            <Grid align="stretch">
                                <Grid.Col span={{ base: 12, lg: 9 }}>
                                    {showMandatoryCourses && studentId && (
                                        <Panel title="Mandatory courses" h="100%">
                                            <MandatoryCoursesCard
                                                studentId={studentId}
                                                layout="table"
                                            />
                                        </Panel>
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

function StudentDirectory({
    role,
}: {
    role?: string;
}) {
    const [search, setSearch] = useState("");

    const [students, setStudents] = useState<ScheduleStudent[] | null>(null);

    const [error, setError] = useState<string | null>(null);
    const pagination = useListPagination(students ?? [], search);
    const usesAdvisingWorkflow = role === "Advisor" || role === "Coordinator";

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
        <Stack gap={16}>
            <FilterPanel
                active={search !== ""}
                onClear={() => {
                    setStudents(null);
                    setError(null);
                    setSearch("");
                }}
            >
                <TextInput
                    aria-label="Search students"
                    placeholder="Search by name, student ID, or email"
                    leftSection={<IconSearch size={16} />}
                    value={search}
                    onChange={(event) => {
                        setStudents(null);
                        setError(null);
                        setSearch(event.currentTarget.value);
                    }}
                />
            </FilterPanel>

            <Panel
                title="Students"
                description={
                    students
                        ? `${students.length} ${students.length === 1 ? "student" : "students"}`
                        : undefined
                }
            >
                {error && <ErrorState message={error} />}

                {!students && !error && <LoadingState label="Loading students…" />}

                {students && students.length === 0 && (
                    <EmptyState
                        icon={IconUsers}
                        title="No students match this search"
                        description="Try a different name, student ID, or email."
                    />
                )}

                {students && students.length > 0 && (
                    <>
                    <Stack gap={8}>
                        {pagination.items.map((student) => {
                            const badge = scheduleBadge(student);

                            return (
                                <RecordRow
                                    key={student.studentId ?? student.email}
                                >
                                    <Group justify="space-between" wrap="nowrap" gap={12}>
                                        <Box miw={0}>
                                            {student.studentId ? (
                                            <StudentProfileLink
                                                studentId={student.studentId}
                                                directory="advising-students"
                                            >
                                            <Text fz={14} fw={650}>
                                                {student.fullName}
                                            </Text>

                                            <Text fz={13} c="var(--app-text-muted)">
                                                {student.studentId} · {student.major} · Semester{" "}
                                                {student.currentSemester}
                                            </Text>
                                            </StudentProfileLink>
                                            ) : (
                                                <Text fz={14} fw={650}>{student.fullName}</Text>
                                            )}
                                        </Box>

                                        <Stack gap={8} align="flex-end">
                                            <Badge variant="light" color={badge.color}>
                                                {badge.label}
                                            </Badge>
                                            {usesAdvisingWorkflow && student.studentId && (
                                                <AdvisingScheduleAction
                                                    studentId={student.studentId}
                                                />
                                            )}
                                        </Stack>
                                    </Group>
                                </RecordRow>
                            );
                        })}
                    </Stack>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                    </>
                )}
            </Panel>
        </Stack>
    );
}

// Req 57: the advising student's schedule with their preferences form, shown
// even before a schedule exists. Unmet preferences are repeated above the
// calendar once the schedule is released.
function AdvisingStudentSchedule() {
    const [unmetPreferences, setUnmetPreferences] = useState<UnmetPreference[]>([]);

    return (
        <Stack gap={16}>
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

    const title =
        user?.role === "Coordinator" ? "Students schedules" : staff ? "Schedules" : "My schedule";

    const subtitle = staff
        ? user?.role === "Administrator"
            ? "Read-only weekly schedules for students"
            : "Weekly schedules for advising students"
        : "Your current weekly lectures, tutorials, and labs";

    return (
        <PageStack>
            <AppHeader title={title} subtitle={subtitle} />

            {staff && selectedId && (
                <PageBack
                    label="Back"
                    onClick={() => {
                        if (routeStudentId) {
                            navigate(`/advising-students/${encodeURIComponent(routeStudentId)}`);
                        } else {
                            setParams({});
                        }
                    }}
                />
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
                <StudentDirectory
                    role={user?.role}
                />
            )}
        </PageStack>
    );
}
