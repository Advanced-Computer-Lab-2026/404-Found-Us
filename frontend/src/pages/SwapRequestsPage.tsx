import { HoverCard, Select, Stack, Text } from "@mantine/core";
import { useNavigate } from "react-router";
import "./swapRequests.css";
import { AppHeader } from "../components/AppHeader.tsx";
import { getSwapRequests, type StaffSwapRequest } from "../api/swaps.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { NoAccess } from "../components/ui/PageStates.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { PersonCell } from "../components/ui/PersonCell.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDate } from "../utils/format.ts";

const DEFAULT_FILTERS = { search: "", status: "" };
const STATUSES = ["Open", "Completed", "Withdrawn", "Expired"];

/** Every column but the student has this width, so the table reads evenly. */
const COLUMN_WIDTH = 150;

/** The groups the student asked for, or the single one older requests have. */
function desiredOf(request: StaffSwapRequest): string {
    return (
        (request.desiredGroups?.length ? request.desiredGroups : [request.toGroup])
            .filter(Boolean)
            .join(", ") || "Not set"
    );
}

/**
 * Req 122: the Coordinator follows normal students' whole-schedule swaps (Req 35-39), open
 * and completed. Students complete swaps between themselves, so this list only reads.
 */
export function SwapRequestsPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const allowed = user?.role === "Coordinator";
    const { filters, setFilters, clear, active, filterCount } = useFilterParams(DEFAULT_FILTERS);
    const { data, error, reload } = useLoad(() => getSwapRequests("all"), "", {
        enabled: allowed,
    });

    const words = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const visible = data?.requests.filter((request) => {
        if (filters.status && request.status !== filters.status) return false;
        const text = [
            request.student?.fullName,
            request.student?.studentId,
            request.fromGroup,
            desiredOf(request),
            ...request.courseCodes,
        ]
            .join(" ")
            .toLowerCase();
        return words.every((word) => text.includes(word));
    });

    if (!allowed) {
        return <NoAccess text="Only coordinators can view swap requests." />;
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader
                title="Swap requests"
                subtitle="Normal students moving into another standard group"
            />
            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Student, group or course"
                filterCount={filterCount}
                active={active}
                onClear={clear}
            >
                <Select
                    label="Status"
                    placeholder="All statuses"
                    data={STATUSES}
                    value={filters.status || null}
                    onChange={(status) => setFilters({ status })}
                    clearable
                />
            </FilterBar>
            <DataTable<StaffSwapRequest>
                rows={visible}
                rowKey={(request) => request.id}
                error={error}
                onRetry={reload}
                noun="request"
                pageSize={10}
                minWidth={940}
                verticalSpacing="xs"
                resetKey={`${filters.search}|${filters.status}`}
                // The row opens the student's details, where their swaps are listed too.
                onRowClick={(request) => {
                    if (request.student?.studentId)
                        navigate(`/students/${encodeURIComponent(request.student.studentId)}`);
                }}
                rowLabel={(request) => `Open ${request.student?.fullName ?? "the student"}'s details`}
                empty={
                    active
                        ? {
                              title: "No requests match these filters",
                              text: "Try another student, group, course or status.",
                          }
                        : {
                              title: "No swap requests yet",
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
                    // The current group and the groups asked for, each in its own column
                    {
                        key: "from",
                        header: "Current group",
                        width: COLUMN_WIDTH,
                        render: (request) => (
                            <Text fz="sm" fw={600}>
                                {request.fromGroup || "Not set"}
                            </Text>
                        ),
                    },
                    {
                        key: "to",
                        header: "Requested groups",
                        width: COLUMN_WIDTH,
                        render: (request) => (
                            <Text fz="sm" fw={600}>
                                {desiredOf(request)}
                            </Text>
                        ),
                    },
                    // The registered courses, as a count; the codes on hover
                    {
                        key: "courses",
                        header: "Courses",
                        width: COLUMN_WIDTH,
                        render: (request) =>
                            request.courseCodes.length ? (
                                // The codes in a small grid on hover, one per cell
                                <HoverCard width={260} shadow="md" withArrow openDelay={150}>
                                    <HoverCard.Target>
                                        <Text fz="sm" className="swap-course-count">
                                            {request.courseCodes.length}{" "}
                                            {request.courseCodes.length === 1 ? "course" : "courses"}
                                        </Text>
                                    </HoverCard.Target>
                                    <HoverCard.Dropdown>
                                        <Text fz="xs" c="dimmed" fw={600} mb={8}>
                                            Registered courses
                                        </Text>
                                        <ul className="swap-course-grid">
                                            {request.courseCodes.map((code, index) => (
                                                <li key={`${code}-${index}`}>{code}</li>
                                            ))}
                                        </ul>
                                    </HoverCard.Dropdown>
                                </HoverCard>
                            ) : (
                                <Text fz="sm" c="dimmed">
                                    —
                                </Text>
                            ),
                    },
                    // Req 38's statuses; who completed a completed swap underneath
                    {
                        key: "status",
                        header: "Status",
                        width: COLUMN_WIDTH,
                        render: (request) => (
                            <>
                                <StatusBadge status={request.status} />
                                {request.status === "Completed" && request.completedBy && (
                                    <Text fz="xs" c="dimmed" mt={4} truncate>
                                        with {request.completedBy.fullName}
                                    </Text>
                                )}
                            </>
                        ),
                    },
                    {
                        key: "submitted",
                        header: "Submitted",
                        width: COLUMN_WIDTH,
                        nowrap: true,
                        render: (request) => (
                            <Text fz="sm" c="dimmed">
                                {formatDate(request.createdAt)}
                            </Text>
                        ),
                    },
                ]}
            />
        </Stack>
    );
}
