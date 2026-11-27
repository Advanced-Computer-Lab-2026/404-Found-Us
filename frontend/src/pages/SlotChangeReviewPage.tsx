import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { Alert, Box, Group, Paper, Select, Stack, Text, TextInput } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { SlotChangeDecisionPanel } from "../components/SlotChangeDecisionPanel.tsx";
import { HistoryTimetable } from "../components/schedule/HistoryTimetable.tsx";
import { getAdvisors, type Advisor } from "../api/advisors.ts";
import { listCourses } from "../api/courses.ts";
import { getStudentSchedule, type ScheduleMeeting } from "../api/schedules.ts";
import {
    formatSlot,
    getSlotChangeRequest,
    getSlotChangeRequests,
    type SlotChangeFilters,
    type SlotChangeSlot,
    type SlotOption,
    type StaffSlotChangeRequest,
} from "../api/slotChanges.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { NoAccess, LoadingState, ErrorState } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDate, formatDateTime } from "../utils/format.ts";
import { errorMessage } from "../utils/errors.ts";
import { showSuccess } from "../utils/feedback.ts";
// The timetable's own styles, and this page's request window.
import "./scheduleHistory.css";
import "./slotChangeReview.css";

const STATUS_OPTIONS = [
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
    { value: "withdrawn", label: "Withdrawn" },
];

// Labelled detail, styled like Schedule history's left column.
function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <Box miw={0}>
            <Text fz="xxs" fw={600} c="gray.7" tt="uppercase" lts={0.5} mb={3}>
                {label}
            </Text>
            {children}
        </Box>
    );
}

/** A slot from the request as a meeting, so the timetable can mark it. */
function toSlotMeeting(request: StaffSlotChangeRequest, slot: SlotChangeSlot): ScheduleMeeting {
    return {
        courseCode: request.courseCode,
        courseName: request.courseName,
        sessionType: request.sessionType,
        groupNumber: slot.groupNumber,
        day: slot.day as ScheduleMeeting["day"],
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.location,
    };
}

/** The picked alternative as a meeting, so the timetable can draw it hatched. */
function toPreviewMeeting(request: StaffSlotChangeRequest, slot: SlotOption): ScheduleMeeting {
    return {
        courseCode: request.courseCode,
        courseName: request.courseName,
        sessionType: request.sessionType,
        // Offerings name groups like "T4"; the timetable wants the number.
        groupNumber:
            slot.tutorialNumber ??
            slot.lectureGroupNumber ??
            (Number(/\d+$/.exec(slot.groupNumber)?.[0]) || 1),
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.location,
    };
}

// Req 46-48: one request on its own page (/slot-change-review/:id), with the student's
// week beside its details and the decision. The class the student wants to leave is
// outlined; the alternative picked is hatched.
export function SlotChangeRequestPage() {
    const { id = "" } = useParams<{ id: string }>();
    const { user } = useAuth();
    const allowed = user?.role === "Coordinator" || user?.role === "Advisor";
    const [request, setRequest] = useState<StaffSlotChangeRequest | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [meetings, setMeetings] = useState<ScheduleMeeting[] | null>(null);
    const [scheduleError, setScheduleError] = useState<string | null>(null);
    const [picked, setPicked] = useState<SlotOption | null>(null);

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        getSlotChangeRequest(id)
            .then((result) => {
                if (!cancelled) setRequest(result.request);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [allowed, id]);

    // The student's schedule this term. It is reloaded after a decision, which moves the class.
    const studentId = request?.student?.studentId ?? null;
    const status = request?.status;
    useEffect(() => {
        if (!studentId) return;
        let cancelled = false;
        getStudentSchedule(studentId)
            .then((schedule) => {
                if (!cancelled) setMeetings(schedule.meetings);
            })
            .catch((err: unknown) => {
                if (!cancelled) setScheduleError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [studentId, status]);

    // The slot an approved request moved the student to.
    const replacement =
        request?.status === "approved" ? (request.response?.replacementSlot ?? null) : null;

    const scheduleMessage =
        request && !studentId
            ? "This request has no student ID, so the schedule cannot be shown."
            : scheduleError;

    if (!allowed) {
        return <NoAccess text="Only advisors and coordinators can view slot-change requests." />;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Slot-change request"
                subtitle=""
                pageName={
                    request?.student
                        ? `${request.student.fullName}'s slot change`
                        : "Slot-change request"
                }
            />
            {error && <ErrorState message={error} />}
            {!request && !error && <LoadingState variant="list" rows={3} />}
            {request && (
                <Paper withBorder p="lg" className="slot-change-review">
                    {/* <div className="slot-change-review-layout"> */}
                    <div
                        className={`slot-change-review-layout${request.status === "pending" ? "" : " is-decided"}`}
                    >
                        <Stack gap={12} className="slot-change-review-info">
                            <Field label="Student">
                                <Text fz="sm" fw={600}>
                                    {request.student?.fullName ?? "Student"}
                                </Text>
                                <Text fz="xs" c="gray.7">
                                    {request.student?.studentId ?? request.student?.email}
                                </Text>
                            </Field>
                            <Field label="Status">
                                <StatusBadge status={request.status} w="fit-content" />
                            </Field>
                            <Field label="Course">
                                <Text fz="sm">
                                    {request.courseCode} {request.courseName}
                                </Text>
                                <Text fz="xs" c="gray.7">
                                    {request.sessionType}
                                </Text>
                            </Field>
                            {/* <Field label="Current slot">
                                <Text fz="sm">{formatSlot(request.currentSlot)}</Text>
                            </Field> */}
                            {replacement ? (
                                <>
                                    <Field label="New slot">
                                        <Text fz="sm" fw={600} c="green.8">
                                            {formatSlot(replacement)}
                                        </Text>
                                    </Field>
                                    <Field label="Previous slot">
                                        <Text fz="sm" c="gray.7" td="line-through">
                                            {formatSlot(request.currentSlot)}
                                        </Text>
                                    </Field>
                                </>
                            ) : (
                                <Field label="Current slot">
                                    <Text fz="sm">{formatSlot(request.currentSlot)}</Text>
                                </Field>
                            )}
                            <Field label="Advisor">
                                <Text fz="sm">{request.advisor?.fullName ?? "Not assigned"}</Text>
                            </Field>
                            <Field label="Student note">
                                <Text fz="sm" style={{ overflowWrap: "anywhere" }}>
                                    {request.note ?? "None"}
                                </Text>
                            </Field>
                            <Field label="Submitted">
                                <Text fz="sm">{formatDateTime(request.createdAt)}</Text>
                            </Field>
                            {request.withdrawnAt && (
                                <Field label="Withdrawn">
                                    <Text fz="sm">{formatDateTime(request.withdrawnAt)}</Text>
                                </Field>
                            )}
                            {/* {request.response && (
                                <Field label="Response">
                                    {request.response.message && (
                                        <Text fz="sm" style={{ overflowWrap: "anywhere" }}>
                                            {request.response.message}
                                        </Text>
                                    )}
                                    {request.response.replacementSlot && (
                                        <Text fz="xs" c="gray.7">
                                            Replacement:{" "}
                                            {formatSlot(request.response.replacementSlot)}
                                        </Text>
                                    )}
                                </Field>
                            )} */}
                            {/* The new slot is in "New slot" above; only a message is left to show. */}
                            {request.response?.message && (
                                <Field label="Response">
                                    <Text fz="sm" style={{ overflowWrap: "anywhere" }}>
                                        {request.response.message}
                                    </Text>
                                </Field>
                            )}
                        </Stack>

                        <Box miw={0}>
                            <Text fz="sm" fw={600} mb={10}>
                                Schedule this term
                            </Text>
                            {scheduleMessage ? (
                                <Alert color="orange">{scheduleMessage}</Alert>
                            ) : !meetings ? (
                                <LoadingState variant="schedule" />
                            ) : (
                                <>
                                    {/* <HistoryTimetable
                                        meetings={meetings}
                                        highlight={{
                                            courseCode: request.courseCode,
                                            sessionType: request.sessionType,
                                            day: request.currentSlot.day,
                                            startTime: request.currentSlot.startTime,
                                        }}
                                        preview={
                                            picked ? toPreviewMeeting(request, picked) : undefined
                                        }
                                    />
                                    <Group gap={16} mt={8}>
                                        <Group gap={6}>
                                            <Box className="slot-change-legend is-highlight" />
                                            <Text fz="xs">Moving from</Text>
                                        </Group>
                                        <Group gap={6}>
                                            <Box className="slot-change-legend is-preview" />
                                            <Text fz="xs">Moving to (the picked slot)</Text>
                                        </Group>
                                    </Group> */}
                                    {/* Approved: the old slot is a faded orange ghost, the new one green. */}
                                    <HistoryTimetable
                                        compact
                                        meetings={meetings}
                                        highlight={
                                            replacement
                                                ? undefined
                                                : {
                                                      courseCode: request.courseCode,
                                                      sessionType: request.sessionType,
                                                      day: request.currentSlot.day,
                                                      startTime: request.currentSlot.startTime,
                                                  }
                                        }
                                        previous={
                                            replacement
                                                ? toSlotMeeting(request, request.currentSlot)
                                                : undefined
                                        }
                                        fresh={
                                            replacement
                                                ? {
                                                      courseCode: request.courseCode,
                                                      sessionType: request.sessionType,
                                                      day: replacement.day,
                                                      startTime: replacement.startTime,
                                                  }
                                                : undefined
                                        }
                                        preview={
                                            picked ? toPreviewMeeting(request, picked) : undefined
                                        }
                                    />
                                    {replacement ? (
                                        <Group gap={16} mt={8}>
                                            <Group gap={6}>
                                                <Box className="slot-change-legend is-previous" />
                                                <Text fz="xs">Previous slot</Text>
                                            </Group>
                                            <Group gap={6}>
                                                <Box className="slot-change-legend is-new" />
                                                <Text fz="xs">New slot</Text>
                                            </Group>
                                        </Group>
                                    ) : (
                                        <Group gap={16} mt={8}>
                                            <Group gap={6}>
                                                <Box className="slot-change-legend is-highlight" />
                                                <Text fz="xs">Moving from</Text>
                                            </Group>
                                            <Group gap={6}>
                                                <Box className="slot-change-legend is-preview" />
                                                <Text fz="xs">Moving to (the picked slot)</Text>
                                            </Group>
                                        </Group>
                                    )}
                                </>
                            )}
                        </Box>

                        {/* <Box className="slot-change-review-decide">
                            {request.status === "pending" ? (
                                <SlotChangeDecisionPanel
                                    request={request}
                                    onSelect={setPicked}
                                    onDecided={(decided) => {
                                        setRequest(decided);
                                        setPicked(null);
                                        showSuccess(
                                            decided.status === "approved"
                                                ? "Slot change approved"
                                                : "Slot change rejected",
                                            "The student can see your decision.",
                                        );
                                    }}
                                />
                            ) : (
                                <Text fz="sm" c="gray.7">
                                    This request is {request.status}, so there is nothing to
                                    decide.
                                </Text>
                            )}
                        </Box> */}
                        {/* Only a pending request has a decision to make. */}
                        {request.status === "pending" && (
                            <Box className="slot-change-review-decide">
                                <SlotChangeDecisionPanel
                                    request={request}
                                    onSelect={setPicked}
                                    onDecided={(decided) => {
                                        setRequest(decided);
                                        setPicked(null);
                                        showSuccess(
                                            decided.status === "approved"
                                                ? "Slot change approved"
                                                : "Slot change rejected",
                                            "The student can see your decision.",
                                        );
                                    }}
                                />
                            </Box>
                        )}
                    </div>
                </Paper>
            )}
        </Stack>
    );
}

const DEFAULT_FILTERS = {
    search: "",
    status: "",
    advisorId: "",
    courseCode: "",
    from: "",
    to: "",
};

// Req 43-46: Advisors see their students' requests, Coordinators see all.
export function SlotChangeReviewPage() {
    const { user } = useAuth();
    const isCoordinator = user?.role === "Coordinator";
    const allowed = isCoordinator || user?.role === "Advisor";
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);
    const { data, error, reload } = useLoad(
        () => getSlotChangeRequests(applied as SlotChangeFilters),
        appliedKey,
        { enabled: allowed },
    );
    const [advisors, setAdvisors] = useState<Advisor[]>([]);
    // Req 45: the course filter offers the catalogue's codes, so nobody has to guess the format.
    const { data: courses } = useLoad(() => listCourses(), "", { enabled: allowed });
    const courseOptions = (courses ?? [])
        .map((course) => ({
            value: course.courseCode,
            label: `${course.courseCode} · ${course.courseName}`,
        }))
        .sort((a, b) => a.value.localeCompare(b.value));
    const navigate = useNavigate();

    useEffect(() => {
        if (!isCoordinator) return;
        getAdvisors()
            .then(setAdvisors)
            .catch(() => undefined);
    }, [isCoordinator]);

    if (!allowed) {
        return <NoAccess text="Only advisors and coordinators can view slot-change requests." />;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Slot-change requests"
                subtitle={
                    isCoordinator
                        ? "Every advising student's slot-change requests"
                        : "Slot-change requests from your advising students"
                }
            />

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student ID, student name or course code"
                filterCount={filterCount}
                active={active}
                onClear={clear}
            >
                <Select
                    label="Status"
                    placeholder="All statuses"
                    data={STATUS_OPTIONS}
                    value={filters.status || null}
                    onChange={(status) => setFilters({ status })}
                    clearable
                />
                {isCoordinator && (
                    <Select
                        label="Advisor"
                        placeholder="All advisors"
                        data={advisors.map((advisor) => ({
                            value: advisor.id,
                            label: advisor.fullName,
                        }))}
                        value={filters.advisorId || null}
                        onChange={(advisorId) => setFilters({ advisorId })}
                        searchable
                        clearable
                    />
                )}
                <Select
                    label="Course"
                    placeholder="All courses"
                    data={courseOptions}
                    value={filters.courseCode || null}
                    onChange={(courseCode) => setFilters({ courseCode })}
                    searchable
                    clearable
                    nothingFoundMessage="No course matches"
                />
                <TextInput
                    label="Submitted from"
                    type="date"
                    value={filters.from}
                    max={filters.to || undefined}
                    onChange={(event) => setFilters({ from: event.currentTarget.value })}
                />
                <TextInput
                    label="Submitted to"
                    type="date"
                    value={filters.to}
                    min={filters.from || undefined}
                    onChange={(event) => setFilters({ to: event.currentTarget.value })}
                />
            </FilterBar>

            <DataTable<StaffSlotChangeRequest>
                rows={data?.requests}
                rowKey={(request) => request.id}
                error={error}
                onRetry={reload}
                noun="request"
                pageSize={10}
                resetKey={appliedKey}
                onRowClick={(request) => void navigate(`/slot-change-review/${request.id}`)}
                rowLabel={(request) =>
                    `Open ${request.student?.fullName ?? "student"}'s request for ${request.courseCode}`
                }
                empty={
                    active
                        ? {
                              title: "No slot-change requests match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : {
                              title: "No slot-change requests yet",
                              text: "They appear here when a student asks for a different slot.",
                          }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        render: (request) => (
                            <PersonCell
                                name={request.student?.fullName ?? "Student"}
                                detail={request.student?.studentId ?? request.student?.email}
                            />
                        ),
                    },
                    {
                        key: "course",
                        header: "Course",
                        render: (request) => `${request.courseCode} ${request.sessionType}`,
                    },
                    {
                        key: "slot",
                        header: "Current slot",
                        render: (request) =>
                            `${request.currentSlot.day} ${request.currentSlot.startTime}`,
                    },
                    {
                        key: "advisor",
                        header: "Advisor",
                        render: (request) => request.advisor?.fullName ?? "—",
                    },
                    {
                        key: "submitted",
                        header: "Submitted",
                        nowrap: true,
                        render: (request) => formatDate(request.createdAt),
                    },
                    {
                        key: "status",
                        header: "Status",
                        render: (request) => <StatusBadge status={request.status} />,
                    },
                ]}
            />
        </Stack>
    );
}
