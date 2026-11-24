import { useEffect, useState } from "react";

import { useNavigate } from "react-router";

import { Select, Stack, SegmentedControl, Box } from "@mantine/core";

import { AppHeader } from "../components/AppHeader.tsx";

import { useAuth } from "../context/AuthContext.tsx";

import {
    getAdvisingStudent,
    getAdvisingStudents,
    getAdvisors,
    type Advisor,
    type AdvisingStudent,
    type AdvisingStudentDetails,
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

interface StudentRowData extends AdvisingStudent {
    major?: AdvisingStudentDetails["major"];
    currentSemester?: AdvisingStudentDetails["currentSemester"];
    advisingReasons?: AdvisingStudentDetails["advisingReasons"];
}

// The list endpoint sends the populated advisor as { _id, ... } rather than
// the { id, ... } its type declares, so accept either.
function advisorIdOf(student: StudentRowData): string | undefined {
    const advisor = student.assignedAdvisor as
        (StudentRowData["assignedAdvisor"] & { _id?: string }) | null;
    return advisor?.id ?? advisor?._id;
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

const DEFAULT_FILTERS = {
    search: "",
    advisor: "",
    major: "",
    reason: "",
    status: "",
    pending: "",
    scope: "all",
};

async function withDetails(student: AdvisingStudent): Promise<StudentRowData> {
    try {
        const details = await getAdvisingStudent(student.studentId);
        return {
            ...student,
            major: details.major,
            currentSemester: details.currentSemester,
            advisingReasons: details.advisingReasons,
        };
    } catch {
        return student;
    }
}

export function AdvisingStudentsPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const myId = user?.id;
    const { filters, applied, appliedKey, setFilters, clear, active } =
        useFilterParams(DEFAULT_FILTERS);

    // My students / all students is applied here, so it does not ask the server again.
    const serverFilters = { ...applied, scope: "" };
    const { data, error, reload } = useLoad(
        async () =>
            Promise.all(
                (
                    await getAdvisingStudents({
                        search: applied.search.trim() || undefined,
                        advisor: applied.advisor || undefined,
                        major:
                            applied.major === "CS" || applied.major === "DMET"
                                ? applied.major
                                : undefined,
                        advisingReason: applied.reason || undefined,
                        scheduleStatus: applied.status || undefined,
                        pendingRequestType: applied.pending || undefined,
                    })
                ).map(withDetails),
            ),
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

    const students = data ?? [];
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
                    data={advisors.map((advisor) => ({
                        value: advisor.id,
                        label: advisor.id === myId ? `Me (${advisor.fullName})` : advisor.fullName,
                    }))}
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
                    data={["Probation", "Unattended courses", "Failed courses", "Transfer"]}
                    value={filters.reason || null}
                    onChange={(reason) => setFilters({ reason })}
                    clearable
                />
                <Select
                    label="Schedule status"
                    placeholder="All statuses"
                    data={["Draft", "Ready for Student Review", "Processed"]}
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

            <DataTable<StudentRowData>
                rows={data ? shown : null}
                rowKey={(student) => student.studentId}
                error={error}
                onRetry={reload}
                noun="student"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={1120}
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
                        render: (student) => student.studentId,
                    },
                    {
                        key: "major",
                        header: "Major · Semester",
                        nowrap: true,
                        render: (student) =>
                            `${student.major ?? "—"} · Sem ${student.currentSemester ?? "—"}`,
                    },
                    {
                        key: "reason",
                        header: "Advising reason",
                        render: (student) => student.advisingReasons?.join(", ") || "—",
                    },
                    {
                        key: "advisor",
                        header: "Advisor",
                        render: (student) => student.assignedAdvisor?.fullName ?? "Unassigned",
                    },
                    {
                        key: "status",
                        header: "Workflow status",
                        render: (student) => (
                            <WorkflowStatus
                                status={student.workflowStatus}
                                blockingStep={student.blockingStep}
                            />
                        ),
                    },
                    {
                        key: "updated",
                        header: "Updated",
                        nowrap: true,
                        render: (student) => formatRelative(student.lastUpdated),
                    },
                    {
                        key: "schedule",
                        header: "Schedule",
                        render: (student) =>
                            schedules && scheduleOf.has(student.studentId) ? (
                                // The row opens the student; the button only their schedule.
                                <Box onClick={(event) => event.stopPropagation()}>
                                    <AdvisingScheduleAction
                                        inList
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
