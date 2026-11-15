import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Center,
    Group,
    Loader,
    Pagination,
    Paper,
    Select,
    SimpleGrid,
    Stack,
    Table,
    Tabs,
    Text,
    TextInput,
} from "@mantine/core";
import { IconEye, IconRefresh, IconSearch } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import { listGraduationPlans, type GraduationPlanListResponse } from "../api/graduationPlans.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";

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

function statusColor(status: string) {
    if (status === "accepted") return "green";
    if (status === "submitted") return "brand";
    return "gray";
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
                          }
                        : { scope, page },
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
        return <Alert color="red">Only Advisors and Coordinators can view graduation plans.</Alert>;
    }

    return (
        <Stack gap={24} className="page-stack">
            <AppHeader
                title={coordinator ? "Graduation plan reviews" : "Graduation plans"}
                subtitle={
                    coordinator
                        ? "Search, filter, and decide submitted graduation plans"
                        : "Continue private drafts and track plans you submitted"
                }
            />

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

            {advisor && (
                <Tabs
                    value={scope}
                    onChange={(value) => updateParam("scope", value ?? "submitted")}
                >
                    <Tabs.List>
                        <Tabs.Tab value="submitted">Submitted plans</Tabs.Tab>
                        <Tabs.Tab value="drafts">My drafts</Tabs.Tab>
                    </Tabs.List>
                </Tabs>
            )}

            {coordinator && (
                <Paper className="filter-panel" p="xl" withBorder>
                    <Stack gap="lg">
                        <TextInput
                            className="filter-search"
                            label="Search submitted plans"
                            description="Student ID, Advisor name, or Advisor GUC email"
                            value={search}
                            onChange={(event) => updateParam("search", event.currentTarget.value)}
                            leftSection={<IconSearch size={17} />}
                            placeholder="e.g. 61-09310 or advisor1@guc.edu.eg"
                        />
                        <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
                            <Select
                                label="Plan status"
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
                        <Group className="filter-footer" justify="space-between">
                            <Text fz={15} fw={600} c="dimmed" role="status">
                                {data
                                    ? `${data.total} matching ${data.total === 1 ? "plan" : "plans"}`
                                    : "Loading results"}
                            </Text>
                            <Button
                                variant="subtle"
                                leftSection={<IconRefresh size={17} />}
                                onClick={resetFilters}
                            >
                                Reset filters
                            </Button>
                        </Group>
                    </Stack>
                </Paper>
            )}

            {error && <Alert color="red">{error}</Alert>}
            {loading && (
                <Center py={60}>
                    <Loader color="brand" />
                </Center>
            )}

            {!loading && data && data.items.length === 0 && (
                <Paper className="empty-state" p={48} withBorder>
                    <Text ta="center" fw={600}>
                        No matching graduation plans
                    </Text>
                    <Text ta="center" c="dimmed" fz={14} mt={4}>
                        {coordinator
                            ? "Try clearing a filter. Private Advisor drafts are never included here."
                            : scope === "drafts"
                              ? "Open an assigned eighth-semester student to start a plan."
                              : "Plans appear here after you submit them."}
                    </Text>
                </Paper>
            )}

            {!loading && data && data.items.length > 0 && (
                <Paper className="data-table-surface" p={0} withBorder>
                    <Table.ScrollContainer minWidth={850}>
                        <Table verticalSpacing="md" highlightOnHover>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Student</Table.Th>
                                    <Table.Th>Advisor</Table.Th>
                                    <Table.Th>Submitted</Table.Th>
                                    <Table.Th>Status</Table.Th>
                                    <Table.Th>Latest decision</Table.Th>
                                    <Table.Th>Action</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {data.items.map((item) => (
                                    <Table.Tr key={item.id}>
                                        <Table.Td>
                                            <Text fw={600}>{item.student.fullName}</Text>
                                            <Text fz={13} c="dimmed">
                                                {item.student.studentId} · {item.student.major}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>
                                            <Text fz={14}>{item.advisor.fullName}</Text>
                                            <Text fz={12} c="dimmed">
                                                {item.advisor.email}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>{formatDate(item.submittedAt)}</Table.Td>
                                        <Table.Td>
                                            <Badge color={statusColor(item.status)} variant="light">
                                                {item.status === "submitted"
                                                    ? "Awaiting decision"
                                                    : item.status}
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
                                        <Table.Td>
                                            <Button
                                                variant="light"
                                                size="sm"
                                                leftSection={<IconEye size={15} />}
                                                onClick={() =>
                                                    openPlan(
                                                        item.id,
                                                        item.status,
                                                        item.student.studentId,
                                                    )
                                                }
                                            >
                                                {item.status === "draft" ? "Continue" : "Open"}
                                            </Button>
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </Table.ScrollContainer>
                </Paper>
            )}

            {data && data.total > data.pageSize && (
                <Group justify="center">
                    <Pagination
                        value={data.page}
                        total={Math.ceil(data.total / data.pageSize)}
                        onChange={(value) => updateParam("page", String(value))}
                    />
                </Group>
            )}
        </Stack>
    );
}
