import { ExtraHoursRequestDetails } from "../components/ExtraHoursRequestDetails.tsx";

import { useState } from "react";
import { Select, Stack } from "@mantine/core";

import { AppHeader } from "../components/AppHeader.tsx";
import {
    getExtraHoursRequests,
    type CoordinatorExtraHoursRequest,
    type ExtraHoursPerson,
    type ExtraHoursRequestFilters,
} from "../api/extraHours.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDate } from "../utils/format.ts";

function getPersonName(person: ExtraHoursPerson | string): string {
    return typeof person === "string" ? person : person.fullName || "Unknown";
}

function getStudentId(person: ExtraHoursPerson | string): string {
    if (typeof person === "string") return "Not available";
    return person.student?.studentId || "Not available";
}

const DEFAULT_FILTERS = {
    studentId: "",
    advisorId: "",
    status: "",
    settlementOption: "",
    settlementStatus: "",
};

// Req 84: Coordinator views requests.
// Req 85: Coordinator searches by Student ID.
// Req 86: Coordinator filters requests.
// Req 87: Coordinator makes a decision.
export function CoordinatorExtraHoursRequestsPage() {
    const { user } = useAuth();

    const allowed = ["Coordinator", "Administrator"].includes(user?.role ?? "");
    const { filters, applied, appliedKey, setFilters, clear, active } =
        useFilterParams(DEFAULT_FILTERS);
    // Unfiltered, for the choices in the filter lists.
    const { data: all, reload: reloadAll } = useLoad(() => getExtraHoursRequests(), "", {
        enabled: allowed,
    });
    // Req 85 and Req 86: search and filter through the backend API.
    const { data, error, reload } = useLoad(
        () => getExtraHoursRequests(applied as ExtraHoursRequestFilters),
        appliedKey,
        { enabled: allowed },
    );
    const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
    const allRequests = all?.requests ?? [];

    if (!allowed) {
        return (
            <NoAccess text="Only coordinators and administrators can view extra-hours requests." />
        );
    }

    // Build Advisor dropdown options from the unfiltered requests.
    const advisorOptions = Array.from(
        new Map(
            allRequests
                .filter((request) => typeof request.advisor !== "string")
                .map((request) => {
                    const advisor = request.advisor as ExtraHoursPerson;

                    return [
                        advisor._id,
                        {
                            value: advisor._id,
                            label: advisor.fullName,
                        },
                    ];
                }),
        ).values(),
    );

    // Use existing settlement values; do not invent payment options.
    const settlementOptionValues = Array.from(
        new Set(
            allRequests
                .map((request) => request.settlementOption?.trim())
                .filter((value): value is string => Boolean(value)),
        ),
    );

    const settlementStatusValues = Array.from(
        new Set(
            allRequests
                .map((request) => request.settlementStatus?.trim())
                .filter((value): value is string => Boolean(value)),
        ),
    );

    const hasUnsetOption = allRequests.some((request) => !request.settlementOption?.trim());

    const hasUnsetStatus = allRequests.some((request) => !request.settlementStatus?.trim());

    const settlementOptionOptions = [
        ...settlementOptionValues.map((value) => ({
            value,
            label: value,
        })),
        ...(hasUnsetOption ? [{ value: "__empty__", label: "Not set" }] : []),
    ];

    const settlementStatusOptions = [
        ...settlementStatusValues.map((value) => ({
            value,
            label: value,
        })),
        ...(hasUnsetStatus ? [{ value: "__empty__", label: "Not set" }] : []),
    ];

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Extra-hours requests"
                subtitle="Review advisor requests and manage extra-credit approvals"
            />

            <FilterBar
                search={filters.studentId}
                onSearch={(studentId) => setFilters({ studentId })}
                searchPlaceholder="Student ID"
                active={active}
                onClear={clear}
            >
                <Select
                    label="Advisor"
                    placeholder="All advisors"
                    data={advisorOptions}
                    searchable
                    clearable
                    value={filters.advisorId || null}
                    onChange={(advisorId) => setFilters({ advisorId })}
                />
                <Select
                    label="Coordinator decision"
                    placeholder="All decisions"
                    data={["Pending", "Approved", "Rejected", "Withdrawn", "Cancelled"]}
                    clearable
                    value={filters.status || null}
                    onChange={(status) => setFilters({ status })}
                />
                <Select
                    label="Settlement option"
                    placeholder="All settlement options"
                    data={settlementOptionOptions}
                    clearable
                    value={filters.settlementOption || null}
                    onChange={(settlementOption) => setFilters({ settlementOption })}
                />
                <Select
                    label="Settlement status"
                    placeholder="All settlement statuses"
                    data={settlementStatusOptions}
                    clearable
                    value={filters.settlementStatus || null}
                    onChange={(settlementStatus) => setFilters({ settlementStatus })}
                />
            </FilterBar>

            <DataTable<CoordinatorExtraHoursRequest>
                rows={data?.requests}
                rowKey={(request) => request._id}
                error={error}
                onRetry={reload}
                noun="request"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={850}
                onRowClick={(request) => setSelectedRequestId(request._id)}
                rowLabel={(request) => `Open ${getPersonName(request.student)}'s request`}
                empty={
                    active
                        ? {
                              title: "No extra-hours requests match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : {
                              title: "No extra-hours requests yet",
                              text: "Requests from advisors appear here.",
                          }
                }
                columns={[
                    {
                        key: "student",
                        header: "Student",
                        render: (request) => (
                            <PersonCell
                                name={getPersonName(request.student)}
                                detail={getStudentId(request.student)}
                            />
                        ),
                    },
                    {
                        key: "advisor",
                        header: "Advisor",
                        render: (request) => getPersonName(request.advisor),
                    },
                    {
                        key: "hours",
                        header: "Extra hours",
                        align: "right",
                        render: (request) => request.totalHours,
                    },
                    {
                        key: "cost",
                        header: "Total cost",
                        align: "right",
                        nowrap: true,
                        render: (request) => `EGP ${request.totalCost}`,
                    },
                    {
                        key: "submitted",
                        header: "Submitted",
                        nowrap: true,
                        render: (request) => formatDate(request.createdAt),
                    },
                    {
                        key: "decision",
                        header: "Decision",
                        render: (request) => <StatusBadge status={request.status} />,
                    },
                ]}
            />

            <ExtraHoursRequestDetails
                key={selectedRequestId ?? "closed"}
                requestId={selectedRequestId}
                onClose={() => setSelectedRequestId(null)}
                onDecisionSaved={() => {
                    reload();
                    reloadAll();
                }}
            />
        </Stack>
    );
}
