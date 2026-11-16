import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { Badge, Select, SimpleGrid, Table, Text, VisuallyHidden } from "@mantine/core";
import { IconEye } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import { listExitExamRequests, type ExitExamRequest } from "../api/exitExams.ts";
import {
    EmptyState,
    ErrorState,
    FilterPanel,
    LoadingState,
    PageStack,
    Panel,
    RowAction,
    TableFrame,
} from "../components/ui/index.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { statusColor, statusLabel } from "../components/ui/status.ts";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";
import { StudentProfileLink } from "../components/StudentProfileLink.tsx";

export function ExitExamRequestsPage() {
    const { user } = useAuth();
    const coordinator = user?.role === "Coordinator";
    const advisor = user?.role === "Advisor";
    const navigate = useNavigate();
    const location = useLocation();
    const [params, setParams] = useSearchParams();
    const requestedStatus = params.get("status");
    const status =
        requestedStatus === "pending" ||
        requestedStatus === "approved" ||
        requestedStatus === "rejected"
            ? requestedStatus
            : coordinator
              ? "pending"
              : undefined;
    const [items, setItems] = useState<ExitExamRequest[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const pagination = useListPagination(items, status ?? "");

    const load = useCallback(
        async (showLoader = true) => {
            if (!advisor && !coordinator) return;
            if (showLoader) setLoading(true);
            try {
                setItems((await listExitExamRequests(status)).items);
                setError(null);
            } catch (err) {
                setError(
                    err instanceof ApiError ? err.message : "Could not load exit-exam requests.",
                );
            } finally {
                if (showLoader) setLoading(false);
            }
        },
        [advisor, coordinator, status],
    );

    useEffect(() => {
        const initial = window.setTimeout(() => void load(), 0);
        const interval = window.setInterval(() => void load(false), 15000);
        return () => {
            window.clearTimeout(initial);
            window.clearInterval(interval);
        };
    }, [load]);

    if (!advisor && !coordinator)
        return (
            <PageStack>
                <ErrorState message="Only Advisors and Coordinators can view exit-exam requests." />
            </PageStack>
        );

    return (
        <PageStack>
            <FilterPanel
                active={!coordinator && Boolean(status)}
                onClear={() => setParams(new URLSearchParams(), { replace: true })}
            >
                <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing={12}>
                    <Select
                        label="Request status"
                        placeholder="All statuses"
                        value={status ?? null}
                        clearable={!coordinator}
                        data={[
                            { value: "pending", label: "Pending review" },
                            { value: "approved", label: "Approved" },
                            { value: "rejected", label: "Rejected" },
                        ]}
                        onChange={(value) => {
                            const next = new URLSearchParams();
                            if (value) next.set("status", value);
                            setParams(next, { replace: true });
                        }}
                    />
                </SimpleGrid>
            </FilterPanel>

            <Panel
                flush
                title="Requests"
                description={
                    loading
                        ? undefined
                        : `${items.length} matching ${items.length === 1 ? "request" : "requests"}`
                }
            >
                {error && <ErrorState message={error} />}

                {loading ? (
                    <LoadingState label="Loading requests…" />
                ) : items.length === 0 ? (
                    <EmptyState
                        title="No matching exit-exam requests"
                        description={
                            coordinator
                                ? "New Advisor requests will appear here automatically."
                                : "Eligible requests can be started from a student's graduation plan."
                        }
                    />
                ) : (
                    <>
                    <TableFrame>
                        <Table highlightOnHover miw={820}>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th pl={20}>Student</Table.Th>
                                    <Table.Th>Course</Table.Th>
                                    <Table.Th>Advisor</Table.Th>
                                    <Table.Th>Requested</Table.Th>
                                    <Table.Th>Status</Table.Th>
                                    <Table.Th className="ui-actions-cell" pr={20}>
                                        <VisuallyHidden>Action</VisuallyHidden>
                                    </Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {pagination.items.map((item) => (
                                    <Table.Tr key={item.id}>
                                        <Table.Td pl={20}>
                                            <StudentProfileLink studentId={item.student.studentId}>
                                            <Text fw={600} fz={14}>
                                                {item.student.fullName}
                                            </Text>
                                            <Text fz={13} c="dimmed" className="ui-nowrap">
                                                {item.student.studentId}
                                            </Text>
                                            </StudentProfileLink>
                                        </Table.Td>
                                        <Table.Td>
                                            <Text fw={600} fz={14} className="ui-nowrap">
                                                {item.course.courseCode}
                                            </Text>
                                            <Text fz={13} c="dimmed">
                                                {item.course.courseName}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>
                                            <Text fz={14}>{item.advisor.fullName}</Text>
                                            <Text fz={12} c="dimmed">
                                                {item.advisor.email}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td className="ui-nowrap">
                                            {new Date(item.createdAt).toLocaleString()}
                                        </Table.Td>
                                        <Table.Td>
                                            <Badge color={statusColor(item.status)} variant="light">
                                                {statusLabel(item.status)}
                                            </Badge>
                                        </Table.Td>
                                        <Table.Td className="ui-actions-cell" pr={20}>
                                            <RowAction
                                                leftSection={<IconEye size={14} />}
                                                onClick={() =>
                                                    navigate(`/exit-exam-requests/${item.id}`, {
                                                        state: {
                                                            returnTo: `${location.pathname}${location.search}`,
                                                        },
                                                    })
                                                }
                                            >
                                                Review
                                            </RowAction>
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </TableFrame>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                    </>
                )}
            </Panel>
        </PageStack>
    );
}
