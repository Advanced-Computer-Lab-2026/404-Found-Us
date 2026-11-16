import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Group,
    Pagination,
    Select,
    SimpleGrid,
    Table,
    Tabs,
    Text,
    TextInput,
    VisuallyHidden,
} from "@mantine/core";
import { IconEye, IconSearch } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import { listGraduationPlans, type GraduationPlanListResponse } from "../api/graduationPlans.ts";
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
import { StudentProfileLink } from "../components/StudentProfileLink.tsx";

function errorMessage(error: unknown) {
    return error instanceof ApiError ? error.message : "Could not load graduation plans.";
}

function formatDate(value: string | null) {
    return value
        ? new Date(value).toLocaleString(undefined, {
              day: "numeric",
              month: "short",
              year: "numeric",
              hour: "numeric",
              minute: "2-digit",
          })
        : "Not submitted";
}

export function GraduationPlansPage() {
    const { user } = useAuth();
    const coordinator = user?.role === "Coordinator";
    const advisor = user?.role === "Advisor";
    const navigate = useNavigate();
    const location = useLocation();
    const routeNotice = (location.state as { notice?: string } | null)?.notice;
    const [params, setParams] = useSearchParams();
    const [data, setData] = useState<GraduationPlanListResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const scope = params.get("scope") === "drafts" ? "drafts" : "submitted";
    const search = params.get("search") ?? "";
    const status = params.get("status") ?? "";
    const advisorId = params.get("advisor") ?? "";
    const submittedFrom = params.get("submittedFrom") ?? "";
    const submittedTo = params.get("submittedTo") ?? "";
    const page = Math.max(1, Number(params.get("page") ?? "1") || 1);

    const updateParam = useCallback(
        (key: string, value: string) => {
            const next = new URLSearchParams(params);
            if (value) next.set(key, value);
            else next.delete(key);
            if (key !== "page") next.delete("page");
            setParams(next, { replace: true });
        },
        [params, setParams],
    );

    const load = useCallback(
        async (showLoader = true) => {
            if (!advisor && !coordinator) return;
            if (showLoader) setLoading(true);
            try {
                const response = await listGraduationPlans(
                    coordinator
                        ? {
                              status:
                                  status === "submitted" || status === "accepted"
                                      ? status
                                      : undefined,
                              advisor: advisorId || undefined,
                              submittedFrom: submittedFrom || undefined,
                              submittedTo: submittedTo || undefined,
                              search: search.trim() || undefined,
                              page,
                              pageSize: 10,
                          }
                        : { scope, page, pageSize: 10 },
                );
                setData(response);
                setError(null);
            } catch (err) {
                setError(errorMessage(err));
            } finally {
                if (showLoader) setLoading(false);
            }
        },
        [advisor, advisorId, coordinator, page, scope, search, status, submittedFrom, submittedTo],
    );

    useEffect(() => {
        const timeout = window.setTimeout(() => void load(), 250);
        const interval = window.setInterval(() => void load(false), 15000);
        return () => {
            window.clearTimeout(timeout);
            window.clearInterval(interval);
        };
    }, [load]);

    function resetFilters() {
        setParams({}, { replace: true });
    }

    function openPlan(id: string, planStatus: string, studentId: string) {
        if (advisor && planStatus === "draft") {
            navigate(`/advising-students/${encodeURIComponent(studentId)}/graduation-plan`);
            return;
        }
        navigate(`/graduation-plans/${encodeURIComponent(id)}`, {
            state: { returnTo: `${location.pathname}${location.search}` },
        });
    }

    if (!advisor && !coordinator) {
        return (
            <PageStack>
                <ErrorState message="Only Advisors and Coordinators can view graduation plans." />
            </PageStack>
        );
    }

    const hasFilters = Boolean(search || status || advisorId || submittedFrom || submittedTo);
    const resultsTitle = coordinator
        ? "Matching plans"
        : scope === "drafts"
          ? "My drafts"
          : "Submitted plans";

    return (
        <PageStack>
            {routeNotice && (
                <Alert
                    color="green"
                    withCloseButton
                    onClose={() =>
                        navigate(`${location.pathname}${location.search}`, { replace: true })
                    }
                >
                    {routeNotice}
                </Alert>
            )}

            {coordinator && (
                <FilterPanel active={hasFilters} onClear={resetFilters} clearLabel="Reset filters">
                    <TextInput
                        aria-label="Search submitted plans"
                        value={search}
                        onChange={(event) => updateParam("search", event.currentTarget.value)}
                        leftSection={<IconSearch size={16} />}
                        placeholder="Search by student ID, Advisor name or Advisor GUC email"
                    />
                    <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing={12}>
                        <Select
                            label="Plan status"
                            placeholder="All statuses"
                            clearable
                            value={status || null}
                            onChange={(value) => updateParam("status", value ?? "")}
                            data={[
                                { value: "submitted", label: "Awaiting decision" },
                                { value: "accepted", label: "Accepted" },
                            ]}
                        />
                        <Select
                            label="Creating Advisor"
                            placeholder="All advisors"
                            searchable
                            clearable
                            value={advisorId || null}
                            onChange={(value) => updateParam("advisor", value ?? "")}
                            data={(data?.advisorOptions ?? []).map((item) => ({
                                value: item.id,
                                label: item.fullName,
                            }))}
                        />
                        <TextInput
                            type="date"
                            label="Submitted from"
                            value={submittedFrom}
                            onChange={(event) =>
                                updateParam("submittedFrom", event.currentTarget.value)
                            }
                        />
                        <TextInput
                            type="date"
                            label="Submitted through"
                            value={submittedTo}
                            onChange={(event) =>
                                updateParam("submittedTo", event.currentTarget.value)
                            }
                        />
                    </SimpleGrid>
                </FilterPanel>
            )}

            <Panel
                flush
                title={resultsTitle}
                description={
                    data
                        ? `${data.total} ${coordinator ? "matching " : ""}${data.total === 1 ? "plan" : "plans"}`
                        : undefined
                }
            >
                {advisor && (
                    <Tabs
                        value={scope}
                        color="brand"
                        onChange={(value) => updateParam("scope", value ?? "submitted")}
                    >
                        <Tabs.List px={20} style={{ borderBottom: 0 }}>
                            <Tabs.Tab value="submitted">Submitted plans</Tabs.Tab>
                            <Tabs.Tab value="drafts">My drafts</Tabs.Tab>
                        </Tabs.List>
                    </Tabs>
                )}

                {error && <ErrorState message={error} />}
                {loading && <LoadingState label="Loading graduation plans…" />}

                {!loading && data && data.items.length === 0 && (
                    <EmptyState
                        title="No matching graduation plans"
                        description={
                            coordinator
                                ? "Try clearing a filter. Private Advisor drafts are never included here."
                                : scope === "drafts"
                                  ? "Open an assigned eighth-semester student to start a plan."
                                  : "Plans appear here after you submit them."
                        }
                    />
                )}

                {!loading && data && data.items.length > 0 && (
                    <TableFrame>
                        <Table highlightOnHover miw={820}>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th pl={20}>Student</Table.Th>
                                    <Table.Th>Advisor</Table.Th>
                                    <Table.Th>Submitted</Table.Th>
                                    <Table.Th>Status</Table.Th>
                                    <Table.Th>Latest decision</Table.Th>
                                    <Table.Th className="ui-actions-cell" pr={20}>
                                        <VisuallyHidden>Action</VisuallyHidden>
                                    </Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {data.items.map((item) => (
                                    <Table.Tr key={item.id}>
                                        <Table.Td pl={20}>
                                            <StudentProfileLink studentId={item.student.studentId}>
                                            <Text fw={600} fz={14}>
                                                {item.student.fullName}
                                            </Text>
                                            <Text fz={13} c="dimmed" className="ui-nowrap">
                                                {item.student.studentId} · {item.student.major}
                                            </Text>
                                            </StudentProfileLink>
                                        </Table.Td>
                                        <Table.Td>
                                            <Text fz={14}>{item.advisor.fullName}</Text>
                                            <Text fz={12} c="dimmed">
                                                {item.advisor.email}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td className="ui-nowrap">
                                            {formatDate(item.submittedAt)}
                                        </Table.Td>
                                        <Table.Td>
                                            <Badge color={statusColor(item.status)} variant="light">
                                                {item.status === "submitted"
                                                    ? "Awaiting decision"
                                                    : statusLabel(item.status)}
                                            </Badge>
                                        </Table.Td>
                                        <Table.Td>
                                            {item.lastReview ? (
                                                <Text fz={13} lineClamp={2}>
                                                    {item.lastReview.decision}:{" "}
                                                    {item.lastReview.responseNote}
                                                </Text>
                                            ) : (
                                                <Text fz={13} c="dimmed">
                                                    None
                                                </Text>
                                            )}
                                        </Table.Td>
                                        <Table.Td className="ui-actions-cell" pr={20}>
                                            <RowAction
                                                leftSection={<IconEye size={14} />}
                                                onClick={() =>
                                                    openPlan(
                                                        item.id,
                                                        item.status,
                                                        item.student.studentId,
                                                    )
                                                }
                                            >
                                                {item.status === "draft" ? "Continue" : "Open"}
                                            </RowAction>
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </TableFrame>
                )}

                {data && data.total > data.pageSize && (
                    <Group justify="flex-end" px={20} py={12}>
                        <Pagination
                            value={data.page}
                            total={Math.ceil(data.total / data.pageSize)}
                            onChange={(value) => updateParam("page", String(value))}
                        />
                    </Group>
                )}
            </Panel>
        </PageStack>
    );
}
