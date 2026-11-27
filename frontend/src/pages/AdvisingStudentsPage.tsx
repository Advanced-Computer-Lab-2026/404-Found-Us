import { useEffect, useState } from "react";

import { useNavigate } from "react-router";

import { Badge, Box, Group, SegmentedControl, Select, Stack, Text, Tooltip } from "@mantine/core";

import { AppHeader } from "../components/AppHeader.tsx";

import { useAuth } from "../context/AuthContext.tsx";

import {
    getAdvisingStudents,
    getAdvisors,
    type Advisor,
    type AdvisingStudent,
} from "../api/advisors.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { WorkflowStatus } from "../components/ui/WorkflowStatus.tsx";
import { formatRelative } from "../utils/format.ts";
import { AdvisingScheduleAction } from "../components/AdvisingScheduleAction.tsx";
import { listAdvisingScheduleStudents } from "../api/advisingSchedules.ts";

// The list endpoint sends the populated advisor as { _id, ... } rather than
// the { id, ... } its type declares, so accept either.
function advisorIdOf(student: AdvisingStudent): string | undefined {
    const advisor = student.assignedAdvisor as
        (AdvisingStudent["assignedAdvisor"] & { _id?: string }) | null;
    return advisor?.id ?? advisor?._id;
}

// Req 59's advising reasons, in the same words as the Advising reason filter,
// so a long reason fits the row. The full wording stays on the details page.
const SHORT_REASONS: Record<string, string> = {
    Probation: "Probation",
    "More than two failed courses in a season": "Failed courses",
    "Unattended courses": "Unattended courses",
    "Undeclared major": "Undeclared",
    "Transfer student": "Transfer",
};

// The filter sends the reason as the server calculates it, and shows the short name.
const REASON_OPTIONS = Object.entries(SHORT_REASONS).map(([value, label]) => ({ value, label }));

function shortReason(reason: string): string {
    return SHORT_REASONS[reason] ?? reason;
}

/*
 * TODO: replace with the real pending-request types once the backend
 * defines them. These values are sent as ?pendingRequestType=...
 */
const PENDING_REQUEST_TYPES = [
    { value: "None", label: "None" },
    { value: "Slot Change", label: "Slot Change" },
    { value: "Mandatory Course Removal", label: "Mandatory-Course Removal" },
    { value: "Extra Hours", label: "Extra Hours" },
    { value: "Graduation Plan Approval", label: "Graduation Plan Approval" },
    { value: "Exit Exam", label: "Exit Exam" },
];

// The Advisor filter's "Unassigned" choice, applied in the page rather than on the server.
const UNASSIGNED = "unassigned";

const DEFAULT_FILTERS = {
    search: "",
    advisor: "",
    major: "",
    reason: "",
    status: "",
    pending: "",
    scope: "all",
};

export function AdvisingStudentsPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const myId = user?.id;
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS, ["search", "scope"]);

    // My students / all students is applied here, so it does not ask the server again.
    const serverFilters = { ...applied, scope: "" };
    const { data, error, reload } = useLoad(
        () =>
            getAdvisingStudents({
                search: applied.search.trim() || undefined,
                // "Unassigned" is filtered here in the page, so the server gets no advisor
                advisor:
                    applied.advisor && applied.advisor !== UNASSIGNED
                        ? applied.advisor
                        : undefined,
                major:
                    applied.major === "CS" || applied.major === "DMET" ? applied.major : undefined,
                advisingReason: applied.reason || undefined,
                scheduleStatus: applied.status || undefined,
                pendingRequestType: applied.pending || undefined,
            }),
        JSON.stringify(serverFilters),
        { fallback: "Failed to load advising students." },
    );

    // Each student's schedule this term, for the Schedule column. The list works
    // without it: with no active term there are no schedules to open.
    const { data: schedules } = useLoad(() => listAdvisingScheduleStudents());
    const scheduleOf = new Map(
        schedules?.students.map((student) => [student.studentId, student.schedule]),
    );

    // Every advisor from the backend, so the Advisor list stays the same
    // even after the students are filtered down.
    const [advisors, setAdvisors] = useState<Advisor[]>([]);
    useEffect(() => {
        getAdvisors()
            .then(setAdvisors)
            .catch(() => setAdvisors([]));
    }, []);

    const loaded = data ?? [];
    const students =
        applied.advisor === UNASSIGNED
            ? loaded.filter((student) => !advisorIdOf(student))
            : loaded;
    const mine = students.filter((student) => myId && advisorIdOf(student) === myId);
    const shown = filters.scope === "mine" ? mine : students;

    return (
        <Stack gap={24}>
            <AppHeader
                title="Advising students"
                subtitle="Open a student's details, or go straight to their schedule"
            />

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student ID, name or GUC email"
                filterCount={filterCount}
                active={active}
                onClear={clear}
                summary={
                    <SegmentedControl
                        size="xs"
                        aria-label="Which students"
                        value={filters.scope}
                        onChange={(scope) => setFilters({ scope })}
                        data={[
                            { value: "mine", label: `My students (${mine.length})` },
                            { value: "all", label: `All students (${students.length})` },
                        ]}
                    />
                }
            >
                <Select
                    label="Advisor"
                    placeholder="All advisors"
                    data={[
                        ...advisors.map((advisor) => ({
                            value: advisor.id,
                            label:
                                advisor.id === myId ? `Me (${advisor.fullName})` : advisor.fullName,
                        })),
                        // Students with no Advisor yet
                        { value: UNASSIGNED, label: "Unassigned" },
                    ]}
                    value={filters.advisor || null}
                    onChange={(advisor) => setFilters({ advisor })}
                    searchable
                    clearable
                />
                <Select
                    label="Major"
                    placeholder="All majors"
                    data={[
                        { value: "CS", label: "Computer Science" },
                        { value: "DMET", label: "Digital Media Engineering" },
                    ]}
                    value={filters.major || null}
                    onChange={(major) => setFilters({ major })}
                    clearable
                />
                <Select
                    label="Advising reason"
                    placeholder="All reasons"
                    data={REASON_OPTIONS}
                    value={filters.reason || null}
                    onChange={(reason) => setFilters({ reason })}
                    clearable
                />
                <Select
                    label="Schedule status"
                    placeholder="All statuses"
                    data={["Not Started", "Draft", "Ready for Student Review", "Processed"]}
                    value={filters.status || null}
                    onChange={(status) => setFilters({ status })}
                    clearable
                />
                <Select
                    label="Pending request"
                    placeholder="All types"
                    data={PENDING_REQUEST_TYPES}
                    value={filters.pending || null}
                    onChange={(pending) => setFilters({ pending })}
                    clearable
                />
            </FilterBar>

            <DataTable<AdvisingStudent>
                rows={data ? shown : null}
                rowKey={(student) => student.studentId}
                error={error}
                onRetry={reload}
                noun="student"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={960}
                verticalSpacing="xs"
                onRowClick={(student) =>
                    navigate(`/advising-students/${encodeURIComponent(student.studentId)}`)
                }
                rowLabel={(student) => `Open ${student.fullName}'s advising details`}
                empty={
                    active
                        ? {
                              title: "No advising students match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : { title: "No advising students yet" }
                }
                columns={[
                    // Req 50/51: name, then the XX-XXXX ID and GUC email that search covers
                    {
                        key: "student",
                        header: "Student",
                        render: (student) => (
                            <PersonCell
                                name={student.fullName}
                                detail={student.studentId}
                            />
                        ),
                    },
                    // Req 52: major and semester, one short line
                    {
                        key: "major",
                        header: "Major",
                        nowrap: true,
                        render: (student) => (
                            <Text fz="sm">
                                {student.major ?? "—"}{" "}
                                <Text span fz="sm" c="dimmed">
                                    · Sem {student.currentSemester ?? "—"}
                                </Text>
                            </Text>
                        ),
                    },
                    // Req 52: the first advising reason on one line; any others in a "+N"
                    // whose tooltip lists them all. Every reason is on the details page.
                    {
                        key: "reason",
                        header: "Advising reason",
                        nowrap: true,
                        render: (student) => {
                            const reasons = (student.advisingReasons ?? []).map(shortReason);
                            if (reasons.length === 0) {
                                return (
                                    <Text fz="sm" c="dimmed">
                                        —
                                    </Text>
                                );
                            }
                            return (
                                <Group gap={6} wrap="nowrap">
                                    <Text fz="sm">{reasons[0]}</Text>
                                    {reasons.length > 1 && (
                                        <Tooltip label={reasons.join(", ")} withArrow>
                                            <Badge
                                                size="sm"
                                                variant="light"
                                                color="gray"
                                                aria-label={`All reasons: ${reasons.join(", ")}`}
                                            >
                                                +{reasons.length - 1}
                                            </Badge>
                                        </Tooltip>
                                    )}
                                </Group>
                            );
                        },
                    },
                    // Req 50 and 52: every student's Advisor, with the Advisor's own marked
                    {
                        key: "advisor",
                        header: "Advisor",
                        render: (student) => {
                            const name = student.assignedAdvisor?.fullName;
                            if (!name) return <Text fz="sm" c="dimmed">Unassigned</Text>;
                            // The signed-in Advisor's own students say "You", not their name
                            if (myId && advisorIdOf(student) === myId) {
                                return (
                                    <Text fz="sm" fw={600}>
                                        You
                                    </Text>
                                );
                            }
                            return <Text fz="sm">{name}</Text>;
                        },
                    },
                    // Req 50: workflow status, with the blocking step under it
                    {
                        key: "status",
                        header: "Workflow status",
                        align: "left",
                        render: (student) => (
                            <WorkflowStatus
                                status={student.workflowStatus}
                                blockingStep={student.blockingStep}
                            />
                        ),
                    },
                    // Req 50: last update time
                    {
                        key: "updated",
                        header: "Updated",
                        nowrap: true,
                        render: (student) => (
                            <Text fz="sm" c="dimmed">
                                {formatRelative(student.lastUpdated)}
                            </Text>
                        ),
                    },
                    {
                        key: "schedule",
                        header: "Schedule",
                        align: "center",
                        render: (student) =>
                            schedules && scheduleOf.has(student.studentId) ? (
                                // The row opens the student; the button only their schedule.
                                <Box onClick={(event) => event.stopPropagation()}>
                                    <AdvisingScheduleAction
                                        inList
                                        iconOnly
                                        studentId={student.studentId}
                                        known={{
                                            termId: schedules.term.id,
                                            schedule: scheduleOf.get(student.studentId) ?? null,
                                        }}
                                    />
                                </Box>
                            ) : (
                                "—"
                            ),
                    },
                ]}
            />
        </Stack>
    );
}
