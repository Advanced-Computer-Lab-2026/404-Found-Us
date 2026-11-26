import { Badge, Button, Group, Stack } from "@mantine/core";
import { useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import { getSwapRequests, type StaffSwapRequest } from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";

const DEFAULT_FILTERS = { search: "" };

export function SwapRequestsPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    // Req 122: the Coordinator's; Advisors have no part in normal-student swaps.
    const allowed = user?.role === "Coordinator";
    const { filters, setFilters, clear, active } = useFilterParams(DEFAULT_FILTERS);
    const { data, error, reload } = useLoad(getSwapRequests, "", { enabled: allowed });
    const visible = data?.requests.filter((request) =>
        `${request.student?.fullName ?? ""} ${request.student?.studentId ?? ""} ${request.fromGroup} ${request.toGroup} ${request.desiredGroups?.join(" ") ?? ""} ${request.courseCodes.join(" ")}`
            .toLowerCase()
            .includes(filters.search.trim().toLowerCase()),
    );

    if (!allowed) {
        return <NoAccess text="Only coordinators can view swap requests." />;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Swap requests"
                subtitle="Normal students asking to move into another standard group"
            />
            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student, group or course"
                active={active}
                onClear={clear}
            />
            <DataTable<StaffSwapRequest>
                rows={visible}
                rowKey={(request) => request.id}
                error={error}
                onRetry={reload}
                noun="request"
                pageSize={10}
                resetKey={filters.search}
                empty={
                    active
                        ? {
                              title: "No requests match your search",
                              text: "Try another student, group or course.",
                          }
                        : {
                              title: "No open swap requests",
                              text: "Whole-schedule swap requests appear here when students open them.",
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
                    { key: "from", header: "From", render: (request) => request.fromGroup },
                    {
                        key: "to",
                        header: "Requested groups",
                        render: (request) => (
                            <Group gap={6}>
                                {(request.desiredGroups?.length
                                    ? request.desiredGroups
                                    : [request.toGroup]
                                ).map((group) => (
                                    <Badge key={group} variant="light">
                                        {group}
                                    </Badge>
                                ))}
                            </Group>
                        ),
                    },
                    {
                        key: "courses",
                        header: "Courses",
                        render: (request) => (
                            <Group gap={6}>
                                {request.courseCodes.map((code) => (
                                    <Badge key={code} variant="light" color="gray">
                                        {code}
                                    </Badge>
                                ))}
                            </Group>
                        ),
                    },
                    {
                        key: "actions",
                        header: "Actions",
                        render: (request) => (
                            <Button
                                variant="light"
                                size="xs"
                                disabled={!request.student?.studentId}
                                onClick={() =>
                                    navigate(
                                        `/students/${encodeURIComponent(request.student!.studentId!)}`,
                                    )
                                }
                            >
                                View student
                            </Button>
                        ),
                    },
                ]}
            />
        </Stack>
    );
}
