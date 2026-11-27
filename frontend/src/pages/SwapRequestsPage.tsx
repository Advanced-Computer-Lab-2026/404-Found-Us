import { useState } from "react";
import { IconArrowRight, IconArrowUpRight, IconChevronDown } from "@tabler/icons-react";
import "./swapRequests.css";
import { Button, Popover, Stack, Text } from "@mantine/core";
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

function SwapCourses({ codes, studentName }: { codes: string[]; studentName?: string }) {
    const [opened, setOpened] = useState(false);
    if (codes.length === 0)
        return (
            <Text size="xs" c="dimmed">
                No courses listed
            </Text>
        );
    const remaining = codes.slice(3);
    return (
        <div className="swap-course-preview">
            {codes.slice(0, 3).map((code, index) => (
                <Text
                    component="span"
                    size="xs"
                    c="dimmed"
                    className="swap-course-preview-code"
                    key={`${code}-${index}`}
                >
                    {code}
                    {index < Math.min(codes.length, 3) - 1 ? "," : ""}
                </Text>
            ))}
            {remaining.length > 0 && (
                <Popover
                    opened={opened}
                    onChange={setOpened}
                    position="bottom-start"
                    width={280}
                    shadow="md"
                    withinPortal
                    trapFocus
                    returnFocus
                >
                    <Popover.Target>
                        <Button
                            size="compact-xs"
                            variant="subtle"
                            rightSection={<IconChevronDown size={12} />}
                            aria-expanded={opened}
                            aria-label={`Show ${remaining.length} more ${remaining.length === 1 ? "course" : "courses"}${studentName ? ` for ${studentName}` : ""}`}
                            onClick={() => setOpened((value) => !value)}
                        >
                            +{remaining.length} more
                        </Button>
                    </Popover.Target>
                    <Popover.Dropdown>
                        <Text size="sm" fw={600} mb={10}>
                            Remaining courses
                        </Text>
                        <ul className="swap-course-list" aria-label="Remaining courses">
                            {remaining.map((code, index) => (
                                <li key={`${code}-${index}`}>{code}</li>
                            ))}
                        </ul>
                    </Popover.Dropdown>
                </Popover>
            )}
        </div>
    );
}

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
                minWidth={850}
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
                        align: "left",
                        width: "32%",
                        render: (request) => (
                            <PersonCell
                                name={request.student?.fullName ?? "Student"}
                                detail={request.student?.studentId ?? request.student?.email}
                            />
                        ),
                    },
                    {
                        key: "groups",
                        header: "Group change",
                        align: "left",
                        width: "36%",
                        render: (request) => (
                            <div className="swap-group-change">
                                <div>
                                    <Text size="xs" c="dimmed">
                                        Current
                                    </Text>
                                    <Text size="sm" fw={500}>
                                        {request.fromGroup || "Not set"}
                                    </Text>
                                </div>
                                <IconArrowRight
                                    size={16}
                                    className="swap-group-arrow"
                                    aria-hidden="true"
                                />
                                <div>
                                    <Text size="xs" c="dimmed">
                                        Requested
                                    </Text>
                                    <Text size="sm" fw={500}>
                                        {(request.desiredGroups?.length
                                            ? request.desiredGroups
                                            : [request.toGroup]
                                        )
                                            .filter(Boolean)
                                            .join(", ") || "Not set"}
                                    </Text>
                                </div>
                            </div>
                        ),
                    },
                    {
                        key: "courses",
                        header: "Courses",
                        align: "left",
                        width: "20%",
                        render: (request) => (
                            <SwapCourses
                                key={request.id}
                                codes={request.courseCodes}
                                studentName={request.student?.fullName}
                            />
                        ),
                    },
                    {
                        key: "actions",
                        header: "Action",
                        width: "12%",
                        render: (request) => (
                            <Button
                                variant="subtle"
                                size="xs"
                                rightSection={<IconArrowUpRight size={14} />}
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
