import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Select, Stack, Text, TextInput } from "@mantine/core";
import { AppHeader } from "../components/AppHeader.tsx";
import { GraduationPlanTabs } from "../components/GraduationPlanTabs.tsx";
import { getAdvisors, type Advisor } from "../api/advisors.ts";
import { useAuth } from "../context/AuthContext.tsx";
import {
    SUBMITTED_PLAN_STATUS_OPTIONS,
    getSubmittedGraduationPlans,
    planStatusLabel,
    type SubmittedPlanSummary,
} from "../api/graduationPlans.ts";
import { DataTable, type DataColumn } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDate } from "../utils/format.ts";

/** A "YYYY-MM-DD" date field as the start of that local day, for the server. */
function startOfDay(value: string): string | undefined {
    if (!value) return undefined;
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year!, month! - 1, day!).toISOString();
}

/** The end of that local day, so the "to" date is included. */
function endOfDay(value: string): string | undefined {
    if (!value) return undefined;
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year!, month! - 1, day!, 23, 59, 59, 999).toISOString();
}

const SUBMISSION_DATE_OPTIONS = [
    { value: "any", label: "Any time" },
    { value: "today", label: "Today", days: 1 },
    { value: "last-7-days", label: "Last 7 days", days: 7 },
    { value: "last-30-days", label: "Last 30 days", days: 30 },
    { value: "custom", label: "Custom range" },
];

const DEFAULT_FILTERS = { search: "", status: "", advisor: "", dateRange: "", from: "", to: "" };
const UNCOUNTED_FILTERS = ["search", "dateRange", "from", "to"] as const;

function submissionDateBounds({ dateRange, from, to }: typeof DEFAULT_FILTERS) {
    const days = SUBMISSION_DATE_OPTIONS.find((option) => option.value === dateRange)?.days;
    if (!days) return { from: startOfDay(from), to: endOfDay(to) };

    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - (days - 1));
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    return { from: start.toISOString(), to: end.toISOString() };
}

/**
 * Req 110: submitted graduation plans and their statuses. An Advisor sees the
 * plans they submitted, a Coordinator sees every submitted plan. Drafts never
 * appear here; they stay private to their Advisor.
 */
export function SubmittedGraduationPlansPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const isCoordinator = user?.role === "Coordinator";
    const allowed = isCoordinator || user?.role === "Advisor";
    // Req 111-112: the Coordinator's filters and search, applied on the server.
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS, UNCOUNTED_FILTERS);
    const dateOption = SUBMISSION_DATE_OPTIONS.find((option) => option.value === filters.dateRange);
    const dateRange = dateOption?.value ?? (filters.from || filters.to ? "custom" : "any");
    const activeFilterCount =
        filterCount + Number(!!(dateOption?.days || filters.from || filters.to));
    const { data, error, reload } = useLoad(
        () =>
            getSubmittedGraduationPlans({
                search: applied.search.trim() || undefined,
                status: applied.status || undefined,
                advisor: applied.advisor || undefined,
                ...submissionDateBounds(applied),
            }),
        appliedKey,
        { enabled: allowed, fallback: "Failed to load graduation plans." },
    );
    const [advisors, setAdvisors] = useState<Advisor[]>([]);

    useEffect(() => {
        if (!isCoordinator) return;
        getAdvisors()
            .then(setAdvisors)
            .catch(() => setAdvisors([]));
    }, [isCoordinator]);

    if (!allowed) {
        return (
            <NoAccess text="Only advisors and coordinators can view submitted graduation plans." />
        );
    }

    // The Advisor column only matters when the plans come from several advisors.
    const advisorColumn: DataColumn<SubmittedPlanSummary> = {
        key: "advisor",
        header: "Advisor",
        sort: (plan) => plan.advisor?.fullName,
        render: (plan) => (
            <>
                <Text fz="sm">{plan.advisor?.fullName ?? "—"}</Text>
                <Text fz="xs" c="dimmed">
                    {plan.advisor?.email}
                </Text>
            </>
        ),
    };

    return (
        <Stack gap={24}>
            <AppHeader
                title={isCoordinator ? "Graduation plans" : "Submitted plans"}
                subtitle={
                    isCoordinator
                        ? "Every graduation plan submitted by an advisor, with its status"
                        : "The graduation plans you submitted, with their status"
                }
            />

            {isCoordinator ? (
                <FilterBar
                    search={filters.search}
                    onSearch={(search) => setFilters({ search })}
                    searchPlaceholder="Student ID, advisor name or GUC email"
                    filterCount={activeFilterCount}
                    active={active}
                    onClear={clear}
                >
                    <Select
                        label="Status"
                        placeholder="All statuses"
                        data={SUBMITTED_PLAN_STATUS_OPTIONS}
                        value={filters.status || null}
                        onChange={(status) => setFilters({ status })}
                        clearable
                    />
                    <Select
                        label="Advisor"
                        placeholder="All advisors"
                        data={advisors.map((a) => ({ value: a.id, label: a.fullName }))}
                        value={filters.advisor || null}
                        onChange={(advisor) => setFilters({ advisor })}
                        searchable
                        clearable
                    />
                    <Select
                        label="Submission date"
                        data={SUBMISSION_DATE_OPTIONS}
                        value={dateRange}
                        allowDeselect={false}
                        onChange={(dateRange) =>
                            setFilters({
                                dateRange: dateRange === "any" ? "" : dateRange,
                                from: "",
                                to: "",
                            })
                        }
                    />
                    {dateRange === "custom" && (
                        <>
                            <TextInput
                                label="From"
                                type="date"
                                value={filters.from}
                                max={filters.to || undefined}
                                onChange={(event) =>
                                    setFilters({ from: event.currentTarget.value })
                                }
                            />
                            <TextInput
                                label="To"
                                type="date"
                                value={filters.to}
                                min={filters.from || undefined}
                                onChange={(event) => setFilters({ to: event.currentTarget.value })}
                            />
                        </>
                    )}
                </FilterBar>
            ) : (
                <GraduationPlanTabs active="/graduation-plans/submitted" />
            )}

            <DataTable<SubmittedPlanSummary>
                rows={data}
                rowKey={(plan) => plan.id}
                error={error}
                onRetry={reload}
                noun="plan"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={isCoordinator ? 960 : 800}
                onRowClick={(plan) =>
                    navigate(`/graduation-plans/submitted/${encodeURIComponent(plan.id)}`)
                }
                rowLabel={(plan) => `Open ${plan.student?.fullName ?? "this student"}'s plan`}
                defaultSort={{ key: "submitted", direction: "desc" }}
                empty={
                    filters.search || activeFilterCount > 0
                        ? {
                              title: "No submitted plans match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : {
                              title: "No submitted plans yet",
                              text: isCoordinator
                                  ? "Plans appear here when an advisor submits one."
                                  : "You have not submitted any graduation plans yet.",
                          }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        width: isCoordinator ? 250 : undefined,
                        sort: (plan) => plan.student?.fullName,
                        render: (plan) => (
                            <PersonCell
                                name={plan.student?.fullName ?? "Unknown student"}
                                detail={
                                    plan.student
                                        ? `${plan.student.major} · Sem ${plan.student.currentSemester}`
                                        : undefined
                                }
                            />
                        ),
                    },
                    {
                        key: "id",
                        header: "ID",
                        nowrap: true,
                        sort: (plan) => plan.student?.studentId,
                        render: (plan) => plan.student?.studentId ?? "—",
                    },
                    isCoordinator
                        ? advisorColumn
                        : {
                              key: "failed",
                              header: "Failed courses",
                              nowrap: true,
                              sort: (plan) => plan.failedCourses,
                              render: (plan) =>
                                  plan.failedCourses === null
                                      ? "—"
                                      : `${plan.failedCourses} · ${plan.failedCredits ?? 0} h`,
                          },
                    {
                        key: "submitted",
                        header: "Submitted",
                        nowrap: true,
                        sort: (plan) => (plan.submittedAt ? Date.parse(plan.submittedAt) : null),
                        render: (plan) => formatDate(plan.submittedAt),
                    },
                    {
                        key: "status",
                        header: "Status",
                        sort: (plan) => planStatusLabel(plan),
                        render: (plan) => <StatusBadge status={planStatusLabel(plan)} />,
                    },
                ]}
            />
        </Stack>
    );
}
