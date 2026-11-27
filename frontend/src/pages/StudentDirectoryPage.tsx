import { useEffect, useState } from "react";
import { ActionIcon, Select, Stack, Text, Tooltip } from "@mantine/core";
import { IconEye } from "@tabler/icons-react";
import { useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { WorkflowStatus } from "../components/ui/WorkflowStatus.tsx";
import {
    getAdvisorOptions,
    getBlockingSteps,
    getStudents,
    type StudentDirectoryEntry,
    type StudentFilters,
} from "../api/students.ts";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDateTime } from "../utils/format.ts";
import "./studentDirectory.css";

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

/** The Advisor filter's "Unassigned" choice: advising students with no Advisor yet. */
const UNASSIGNED = "unassigned";


export function StudentDirectoryPage() {
    const navigate = useNavigate();
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);
    const { data, error, reload } = useLoad(
        () => {
            const { search, ...rest } = applied;
            // "Unassigned" is applied in the page, so the server is not asked for an advisor.
            if (rest.assignedAdvisor === UNASSIGNED) rest.assignedAdvisor = "";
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

    // Req 8: the blocking steps students really have, so every option finds someone.
    const [blockingSteps, setBlockingSteps] = useState<string[]>([]);
    useEffect(() => {
        getBlockingSteps()
            .then(setBlockingSteps)
            .catch(() => setBlockingSteps([]));
    }, []);

    const students =
        data && applied.assignedAdvisor === UNASSIGNED
            ? data.filter(
                  (student) => student.studentType === "Advising" && !student.assignedAdvisor,
              )
            : data;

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
                    blockingSteps,
                )}
                {filterSelect("assignedAdvisor", "Advisor", "All advisors", [
                    ...advisorOptions,
                    { value: UNASSIGNED, label: "Unassigned" },
                ])}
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
                rows={students}
                rowKey={(student) => student.id}
                error={error}
                onRetry={reload}
                noun="student"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={1000}
                verticalSpacing="xs"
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
                // Req 6: every field the list must show, in six columns. Each cell holds a
                // main value and at most one smaller grey line under it. The student takes the
                // free width; the other columns have fixed widths, so the rows line up.
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        render: (student) => (
                            <PersonCell
                                name={student.fullName}
                                detail={
                                    <span className="dir-student-detail" title={student.email}>
                                        <span className="dir-student-id">{student.studentId}</span>
                                        {" · "}
                                        {student.email}
                                    </span>
                                }
                            />
                        ),
                    },
                    {
                        key: "major",
                        header: "Major · Type",
                        width: 130,
                        nowrap: true,
                        render: (student) => (
                            <>
                                <Text fz="sm">
                                    {student.major ?? "—"} · Sem {student.currentSemester ?? "—"}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    {student.studentType}
                                </Text>
                            </>
                        ),
                    },
                    {
                        key: "advisor",
                        header: "Advisor",
                        width: 170,
                        render: (student) =>
                            student.assignedAdvisor ? (
                                <Text fz="sm">{student.assignedAdvisor.fullName}</Text>
                            ) : (
                                <Text fz="sm" c="dimmed">
                                    {student.studentType === "Advising"
                                        ? "Unassigned"
                                        : "Not applicable"}
                                </Text>
                            ),
                    },
                    {
                        key: "status",
                        header: "Workflow status",
                        align: "left",
                        width: 240,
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
                        width: 140,
                        render: (student) => (
                            <Text fz="xs" c="dimmed">
                                {formatDateTime(student.lastUpdated)}
                            </Text>
                        ),
                    },
                    // Req 31: the student's weekly schedule. The row itself opens their
                    // details (Req 9); this eye opens the schedule.
                    {
                        key: "schedule",
                        header: "Schedule",
                        width: 90,
                        render: (student) => (
                            <Tooltip label="View schedule" withArrow>
                                <ActionIcon
                                    variant="subtle"
                                    aria-label={`View ${student.fullName}'s schedule`}
                                    onClick={(event) => {
                                        event.stopPropagation();
                                        navigate(
                                            `/schedule?student=${encodeURIComponent(student.studentId)}`,
                                        );
                                    }}
                                >
                                    <IconEye size={18} />
                                </ActionIcon>
                            </Tooltip>
                        ),
                    },
                ]}
            />
        </Stack>
    );
}
