import { useEffect, useState } from "react";

import { useNavigate } from "react-router";

import { Box, Select, Stack, Tabs, Text } from "@mantine/core";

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
import { CopyableEmail } from "../components/ui/CopyableEmail.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { AdvisingScheduleAction } from "../components/AdvisingScheduleAction.tsx";
import { listAdvisingScheduleStudents } from "../api/advisingSchedules.ts";

// The list endpoint sends the populated advisor as { _id, ... } rather than
// the { id, ... } its type declares, so accept either.
function advisorIdOf(student: AdvisingStudent): string | undefined {
    const advisor = student.assignedAdvisor as
        (AdvisingStudent["assignedAdvisor"] & { _id?: string }) | null;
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

/** The reasons the backend calculates (Req 59), for the Advising reason filter. */
const ADVISING_REASONS = [
    "Probation",
    "More than two failed courses in a season",
    "Unattended courses",
    "Undeclared major",
    "Transfer student",
];

const DEFAULT_FILTERS = {
    search: "",
    advisor: "",
    major: "",
    reason: "",
    status: "",
    pending: "",
    // An advisor works mostly with their own students, so the list opens on them.
    scope: "mine",
};

export function AdvisingStudentsPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const myId = user?.id;
    const { filters, applied, appliedKey, setFilters, filterCount } = useFilterParams(
        DEFAULT_FILTERS,
        ["search", "scope"],
    );
    // The tab is a view, not a filter: it neither shows "Clear" nor is reset by it.
    const active = filterCount > 0 || filters.search.trim() !== "";
    const clear = () =>
        setFilters({ search: "", advisor: "", major: "", reason: "", status: "", pending: "" });

    // Scope and reason are applied here, on what each row shows: the reasons in
    // the table are calculated, so matching them in the browser keeps the filter
    // and the table in agreement.
    const serverFilters = { ...applied, scope: "", reason: "" };
    const { data, error, reload } = useLoad(
        () =>
            getAdvisingStudents({
                search: applied.search.trim() || undefined,
                advisor: applied.advisor || undefined,
                major:
                    applied.major === "CS" || applied.major === "DMET" ? applied.major : undefined,
                // Req 52: the schedule's own status (Draft, Ready for Student Review,
                // Processed), not the workflow status of Req 6.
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

    const students = (data ?? []).filter(
        (student) => !applied.reason || student.advisingReasons?.includes(applied.reason),
    );
    const isMine = (student: AdvisingStudent) => Boolean(myId) && advisorIdOf(student) === myId;
    const mine = students.filter(isMine);
    const showingMine = filters.scope === "mine";
    const shown = showingMine ? mine : students;

    return (
        <Stack gap={20}>
            <AppHeader
                title="Advising students"
                subtitle="Open a student's details, or go straight to their schedule"
            />

            <Tabs
                value={filters.scope}
                onChange={(scope) => setFilters({ scope: scope ?? "mine" })}
            >
                <Tabs.List>
                    <Tabs.Tab value="mine">My students{data ? ` (${mine.length})` : ""}</Tabs.Tab>
                    <Tabs.Tab value="all">All students{data ? ` (${students.length})` : ""}</Tabs.Tab>
                </Tabs.List>
            </Tabs>

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student ID, name or GUC email"
                filterCount={filterCount}
                active={active}
                onClear={clear}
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
                    data={ADVISING_REASONS}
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

            <DataTable<AdvisingStudent>
                rows={data ? shown : null}
                rowKey={(student) => student.studentId}
                error={error}
                onRetry={reload}
                noun="student"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={showingMine ? 860 : 1000}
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
                        align: "left",
                        render: (student) => <PersonCell name={student.fullName} />,
                    },
                    {
                        key: "email",
                        header: "GUC email",
                        align: "left",
                        nowrap: true,
                        render: (student) => (
                            <CopyableEmail
                                email={student.email}
                                label={`Copy ${student.fullName}'s email`}
                            />
                        ),
                    },
                    {
                        key: "id",
                        header: "ID",
                        align: "left",
                        nowrap: true,
                        render: (student) => student.studentId,
                    },
                    {
                        key: "major",
                        header: "Major",
                        align: "left",
                        render: (student) => student.major ?? "—",
                    },
                    {
                        key: "semester",
                        header: "Semester",
                        align: "left",
                        render: (student) => student.currentSemester ?? "—",
                    },
                    // On "My students" every row would say "You", so the column is left out.
                    ...(showingMine
                        ? []
                        : [
                              {
                                  key: "advisor",
                                  header: "Advisor",
                                  align: "left" as const,
                                  nowrap: true,
                                  render: (student: AdvisingStudent) =>
                                      isMine(student) ? (
                                          <Text fz="sm" fw={600}>
                                              You
                                          </Text>
                                      ) : (
                                          (student.assignedAdvisor?.fullName ?? (
                                              <Text fz="sm" c="dimmed">
                                                  Unassigned
                                              </Text>
                                          ))
                                      ),
                              },
                          ]),
                    {
                        key: "schedule",
                        header: "Schedule",
                        render: (student) =>
                            schedules && scheduleOf.has(student.studentId) ? (
                                // The row opens the student; the button only their schedule.
                                <Box onClick={(event) => event.stopPropagation()}>
                                    <AdvisingScheduleAction
                                        inList
                                        quiet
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
