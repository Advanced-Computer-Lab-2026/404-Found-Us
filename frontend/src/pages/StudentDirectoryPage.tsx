import { useEffect, useState } from "react";
import { Select, Stack } from "@mantine/core";
import { useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { WorkflowStatus } from "../components/ui/WorkflowStatus.tsx";
import {
    getAdvisorOptions,
    getStudents,
    type StudentDirectoryEntry,
    type StudentFilters,
} from "../api/students.ts";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDateTime } from "../utils/format.ts";

const DEFAULT_FILTERS = {
    search: "",
    assignedAdvisor: "",
    studentType: "",
    major: "",
    currentSemester: "",
    academicStanding: "",
    workflowStatus: "",
    accountStatus: "",
    blockingStep: "",
};

type FilterName = Exclude<keyof typeof DEFAULT_FILTERS, "search">;

const SEMESTERS = Array.from({ length: 10 }, (_, index) => String(index + 1));

const WORKFLOW_STATUSES = [
    "Schedule Assigned",
    "Swap Request Open",
    "Swap Completed",
    "Swap Withdrawn",
    "Swap Expired",
    "Not Started",
    "Draft",
    "Ready for Student Review",
    "Change Request Pending",
    "Pending Approval",
    "Awaiting Payment Choice",
    "Deferred to Next Installment",
    "Ready to Process",
    "Processed",
    "Reopened",
];

const BLOCKING_STEPS = [
    "Awaiting Swap Completion",
    "Awaiting Draft Creation",
    "Awaiting Draft Completion",
    "Major Declaration Required",
    "Schedule Validation Issue",
    "Awaiting Student Review",
    "Awaiting Slot-Change Decision",
    "Awaiting Coordinator Approval",
    "Awaiting Payment Choice",
    "Awaiting Payment Completion",
    "Awaiting Schedule Processing",
];

export function StudentDirectoryPage() {
    const navigate = useNavigate();
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);
    const { data, error, reload } = useLoad(
        () => {
            const { search, ...rest } = applied;
            return getStudents(search, rest as StudentFilters);
        },
        appliedKey,
        { fallback: "Failed to load the student directory." },
    );

    const [advisorOptions, setAdvisorOptions] = useState<{ value: string; label: string }[]>([]);
    useEffect(() => {
        getAdvisorOptions()
            .then((advisors: { _id?: string; id?: string; fullName: string }[]) =>
                setAdvisorOptions(
                    advisors.map((advisor) => ({
                        value: advisor._id ?? advisor.id ?? "",
                        label: advisor.fullName,
                    })),
                ),
            )
            .catch(() => setAdvisorOptions([]));
    }, []);

    function filterSelect(
        name: FilterName,
        label: string,
        placeholder: string,
        data: (string | { value: string; label: string })[],
    ) {
        return (
            <Select
                label={label}
                placeholder={placeholder}
                data={data}
                value={filters[name] || null}
                onChange={(value) => setFilters({ [name]: value })}
                searchable={data.length > 6}
                clearable
            />
        );
    }

    return (
        <Stack gap={24}>
            <AppHeader
                title="Student directory"
                subtitle="View all GUC students and their current scheduling workflow status"
            />

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student ID, name or GUC email"
                filterCount={filterCount}
                active={active}
                onClear={clear}
            >
                {filterSelect(
                    "workflowStatus",
                    "Workflow status",
                    "All statuses",
                    WORKFLOW_STATUSES,
                )}
                {filterSelect(
                    "blockingStep",
                    "Blocking step",
                    "All blocking steps",
                    BLOCKING_STEPS,
                )}
                {filterSelect("assignedAdvisor", "Advisor", "All advisors", advisorOptions)}
                {filterSelect("studentType", "Student type", "All types", ["Normal", "Advising"])}
                {filterSelect("major", "Major", "All majors", ["CS", "DMET"])}
                {filterSelect("currentSemester", "Semester", "All semesters", SEMESTERS)}
                {filterSelect("academicStanding", "Standing", "All standings", [
                    "Good Academic Standing",
                    "Probation",
                ])}
                {filterSelect("accountStatus", "Account status", "All accounts", [
                    { value: "active", label: "Active" },
                    { value: "inactive", label: "Inactive" },
                ])}
            </FilterBar>

            <DataTable<StudentDirectoryEntry>
                rows={data}
                rowKey={(student) => student.id}
                error={error}
                onRetry={reload}
                noun="student"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={980}
                onRowClick={(student) => navigate(`/students/${student.studentId}`)}
                rowLabel={(student) => `Open ${student.fullName}'s student details`}
                empty={
                    active
                        ? {
                              title: "No students match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : { title: "No students in the directory" }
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
                    { key: "type", header: "Type", render: (student) => student.studentType },
                    {
                        key: "major",
                        header: "Major · Semester",
                        nowrap: true,
                        render: (student) =>
                            `${student.major ?? "—"} · Sem ${student.currentSemester ?? "—"}`,
                    },
                    {
                        key: "advisor",
                        header: "Advisor",
                        render: (student) => student.assignedAdvisor?.fullName ?? "—",
                    },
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
                    {
                        key: "updated",
                        header: "Last update",
                        nowrap: true,
                        render: (student) => formatDateTime(student.lastUpdated),
                    },
                ]}
            />
        </Stack>
    );
}
