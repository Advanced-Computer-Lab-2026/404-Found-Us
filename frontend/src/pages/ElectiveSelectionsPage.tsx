import { useNavigate } from "react-router";
import { Badge, Group, Select, Stack, Text, Tooltip } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import {
    getElectiveStudents,
    type ElectiveStudentFilters,
    type ElectiveStudentRow,
} from "../api/electiveSelection.ts";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { ElectiveAutoAssign } from "../components/electives/ElectiveAutoAssign.tsx";
import { statusColor } from "../utils/status.ts";

const DEFAULT_FILTERS: ElectiveStudentFilters = {
    search: "",
    studentType: "",
    major: "",
    semester: "",
    advisor: "",
    survey: "",
    status: "",
    elective: "",
};

const SURVEY_LABELS: Record<ElectiveStudentRow["surveyStatus"], string> = {
    not_started: "Not started",
    draft: "Draft",
    submitted: "Submitted",
    skipped: "Skipped",
};

/** Req 137: every selection status, in the order a student moves through them. */
const STATUSES = [
    "Not Started",
    "Survey Completed",
    "Submitted",
    "Confirmed",
    "Approved",
    "Rejected",
    "Auto-assigned",
    "Withdrawn",
];

/** "Not Started" → "Not started"; the stored status stays as it is for filtering. */
const sentenceCase = (text: string) => text.charAt(0) + text.slice(1).toLowerCase();

/**
 * Req 140-141 (Coordinator): every 9th- and 10th-semester student and where they
 * are in elective selection, searched by ID, name or email and filtered by any
 * combination of type, major, semester, advisor, survey, status and elective.
 * Req 143: auto-assign sits above the list once the window has closed.
 */
export function ElectiveSelectionsPage() {
    const navigate = useNavigate();
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS, ["search"]);
    const { data, error, reload, loading } = useLoad(
        () => getElectiveStudents(applied),
        appliedKey,
    );
    const options = data?.options;

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader title="Elective selection" />

            {data && <ElectiveAutoAssign list={data} onDone={reload} />}

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student ID, name or GUC email"
                filterCount={filterCount}
                active={active}
                onClear={clear}
            >
                <Select
                    label="Student type"
                    placeholder="All types"
                    data={["Normal", "Advising"]}
                    clearable
                    value={filters.studentType || null}
                    onChange={(studentType) => setFilters({ studentType })}
                />
                <Select
                    label="Major"
                    placeholder="All majors"
                    data={options?.majors ?? []}
                    clearable
                    value={filters.major || null}
                    onChange={(major) => setFilters({ major })}
                />
                <Select
                    label="Semester"
                    placeholder="9th and 10th"
                    data={[
                        { value: "9", label: "9th semester" },
                        { value: "10", label: "10th semester" },
                    ]}
                    clearable
                    value={filters.semester || null}
                    onChange={(semester) => setFilters({ semester })}
                />
                <Select
                    label="Advisor"
                    placeholder="All advisors"
                    data={[
                        { value: "none", label: "No advisor (Normal Students)" },
                        ...(options?.advisors ?? []).map((a) => ({
                            value: a.id,
                            label: a.fullName,
                        })),
                    ]}
                    searchable
                    clearable
                    value={filters.advisor || null}
                    onChange={(advisor) => setFilters({ advisor })}
                />
                <Select
                    label="Survey"
                    placeholder="Any survey status"
                    data={Object.entries(SURVEY_LABELS).map(([value, label]) => ({ value, label }))}
                    clearable
                    value={filters.survey || null}
                    onChange={(survey) => setFilters({ survey })}
                />
                <Select
                    label="Selection status"
                    placeholder="Any status"
                    data={STATUSES.map((value) => ({ value, label: sentenceCase(value) }))}
                    clearable
                    value={filters.status || null}
                    onChange={(status) => setFilters({ status })}
                />
                <Select
                    label="Elective"
                    placeholder="Any elective"
                    data={(options?.electives ?? []).map((e) => ({
                        value: e.courseCode,
                        label: `${e.courseCode} · ${e.courseName}`,
                    }))}
                    searchable
                    clearable
                    value={filters.elective || null}
                    onChange={(elective) => setFilters({ elective })}
                />
            </FilterBar>

            <DataTable<ElectiveStudentRow>
                rows={data?.rows}
                rowKey={(row) => row.id}
                loading={loading}
                error={error}
                onRetry={reload}
                noun="student"
                pageSize={15}
                resetKey={appliedKey}
                minWidth={1000}
                defaultSort={{ key: "student", direction: "asc" }}
                onRowClick={(row) =>
                    navigate(
                        `/students/${encodeURIComponent(row.studentId)}${row.studentType === "Advising" ? "?tab=electives" : ""}`,
                    )
                }
                rowLabel={(row) => `Open ${row.fullName}`}
                empty={
                    active
                        ? {
                              title: "No students match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : {
                              title: "No 9th- or 10th-semester students",
                              text: "Students in their 9th or 10th semester appear here.",
                          }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        sort: (row) => row.fullName,
                        render: (row) => <PersonCell name={row.fullName} detail={row.studentId} />,
                    },
                    {
                        key: "type",
                        header: "Type",
                        sort: (row) => row.studentType,
                        render: (row) => row.studentType,
                    },
                    {
                        key: "major",
                        header: "Major",
                        nowrap: true,
                        sort: (row) => `${row.major} ${row.semester}`,
                        render: (row) => (
                            <Text fz="sm">
                                {row.major}{" "}
                                <Text span c="dimmed" fz="sm">
                                    · Sem {row.semester}
                                </Text>
                            </Text>
                        ),
                    },
                    {
                        key: "advisor",
                        header: "Advisor",
                        sort: (row) => row.advisor?.fullName ?? "",
                        render: (row) =>
                            row.advisor ? (
                                row.advisor.fullName
                            ) : (
                                <Text c="dimmed" fz="sm">
                                    —
                                </Text>
                            ),
                    },
                    {
                        key: "survey",
                        header: "Survey",
                        sort: (row) => SURVEY_LABELS[row.surveyStatus],
                        render: (row) => (
                            <StatusBadge
                                status={
                                    row.surveyStatus === "not_started"
                                        ? "not started"
                                        : row.surveyStatus
                                }
                                label={SURVEY_LABELS[row.surveyStatus]}
                            />
                        ),
                    },
                    {
                        key: "electives",
                        header: "Chosen electives",
                        align: "left",
                        render: (row) =>
                            row.electives.length === 0 ? (
                                <Text c="dimmed" fz="sm">
                                    —
                                </Text>
                            ) : (
                                <Group gap={4} wrap="wrap">
                                    {row.electives.map((e) => (
                                        <Tooltip
                                            key={e.courseCode}
                                            label={`${e.courseName} · ${e.status}`}
                                        >
                                            <Badge
                                                variant="light"
                                                color={
                                                    e.status === "alternative"
                                                        ? "gray"
                                                        : statusColor(e.status)
                                                }
                                            >
                                                {e.courseCode}
                                            </Badge>
                                        </Tooltip>
                                    ))}
                                </Group>
                            ),
                    },
                    {
                        key: "status",
                        header: "Selection status",
                        sort: (row) => STATUSES.indexOf(row.status),
                        // Sentence case, like the survey column beside it.
                        render: (row) => (
                            <StatusBadge status={row.status} label={sentenceCase(row.status)} />
                        ),
                    },
                ]}
            />
        </Stack>
    );
}
