import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Flex,
    Loader,
    Paper,
    Select,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import {
    IconAdjustmentsHorizontal,
    IconAlertCircle,
    IconChevronRight,
    IconSearch,
} from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { GraduationPlanTabs } from "../components/GraduationPlanTabs.tsx";
import { ApiError } from "../api/client.ts";
import { getAdvisors, type Advisor } from "../api/advisors.ts";
import { useAuth } from "../context/AuthContext.tsx";
import {
    SUBMITTED_PLAN_STATUS_OPTIONS,
    getSubmittedGraduationPlans,
    planStatusBadge,
    type SubmittedPlanSummary,
} from "../api/graduationPlans.ts";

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

const FILTER_INPUT_STYLES = {
    input: { height: 26, minHeight: 26, fontWeight: 500 },
};

/** Label on top, control below, in one bordered box (as on Advising Students). */
function FilterBox({ label, children }: { label: string; children: ReactNode }) {
    return (
        <Box
            flex="1 1 170px"
            px={16}
            py={9}
            bg="white"
            style={{ border: "1px solid var(--mantine-color-gray-3)", borderRadius: 14 }}
        >
            <Text fz={12} c="dimmed" lh={1.3}>
                {label}
            </Text>
            {children}
        </Box>
    );
}

function formatDate(value: string | null): string {
    if (!value) return "—";
    return new Date(value).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

function initialsOf(fullName: string): string {
    return fullName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");
}

/**
 * Req 110: submitted graduation plans and their statuses. An Advisor sees the
 * plans they submitted, a Coordinator sees every submitted plan. Drafts never
 * appear here; they stay private to their Advisor.
 */
export function SubmittedGraduationPlansPage() {
    const navigate = useNavigate();
    const location = useLocation();
    // Set by the plan page after a rejection (the plan has left this list).
    const [notice, setNotice] = useState<string | null>(
        (location.state as { notice?: string } | null)?.notice ?? null,
    );
    const { user } = useAuth();
    const isCoordinator = user?.role === "Coordinator";
    const allowed = isCoordinator || user?.role === "Advisor";

    const [plans, setPlans] = useState<SubmittedPlanSummary[] | null>(null);
    // Every plan this user can see, unfiltered, for "Showing X of Y".
    const [total, setTotal] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Req 111-112: the Coordinator's filters and search, applied on the server.
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState<string | null>(null);
    const [advisor, setAdvisor] = useState<string | null>(null);
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [advisors, setAdvisors] = useState<Advisor[]>([]);
    const hasFilters = search.trim() !== "" || status !== null || advisor !== null || from !== "" || to !== "";

    useEffect(() => {
        if (!isCoordinator) return;
        getAdvisors()
            .then(setAdvisors)
            .catch(() => setAdvisors([]));
    }, [isCoordinator]);

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        // An unfiltered answer is also the total for "Showing X of Y".
        const filtered = search.trim() !== "" || status !== null || advisor !== null || from !== "" || to !== "";
        // Typing in the search box waits a moment before asking the server.
        const timeout = window.setTimeout(() => {
            getSubmittedGraduationPlans({
                search: search.trim() || undefined,
                status: status ?? undefined,
                advisor: advisor ?? undefined,
                from: startOfDay(from),
                to: endOfDay(to),
            })
                .then((data) => {
                    if (cancelled) return;
                    setPlans(data);
                    if (!filtered) setTotal(data.length);
                    setError(null);
                })
                .catch((err: unknown) => {
                    if (!cancelled) {
                        setError(err instanceof ApiError ? err.message : "Failed to load graduation plans.");
                    }
                });
        }, 250);
        return () => {
            cancelled = true;
            window.clearTimeout(timeout);
        };
    }, [allowed, search, status, advisor, from, to]);

    function clearFilters() {
        setSearch("");
        setStatus(null);
        setAdvisor(null);
        setFrom("");
        setTo("");
    }

    // The Advisor column only matters when the plans come from several advisors.
    const columns = isCoordinator
        ? "minmax(220px, 2fr) 110px minmax(160px, 1.3fr) 130px 130px 170px 24px"
        : "minmax(220px, 2fr) 110px 130px 130px 170px 24px";
    const headers = isCoordinator
        ? ["Student", "ID", "Advisor", "Failed courses", "Submitted", "Status", ""]
        : ["Student", "ID", "Failed courses", "Submitted", "Status", ""];

    return (
        <Stack gap={24}>
            <AppHeader
                title="Graduation plans"
                subtitle={
                    isCoordinator
                        ? "Every graduation plan submitted by an advisor, with its status"
                        : "The plans you submitted, with their status"
                }
            />

            {notice && (
                <Alert color="green" withCloseButton closeButtonLabel="Dismiss" onClose={() => setNotice(null)}>
                    {notice}
                </Alert>
            )}

            {!allowed && (
                <Alert color="red">Only advisors and coordinators can view submitted graduation plans.</Alert>
            )}

            {allowed && (
                <Paper
                    bg="white"
                    radius={24}
                    p="lg"
                    withBorder
                    style={{ borderColor: "var(--mantine-color-gray-1)" }}
                >
                    <Stack gap={18}>
                        {isCoordinator && (
                            <Flex gap={12} wrap="wrap" align="stretch">
                                <Box flex="1.6 1 260px">
                                    <TextInput
                                        placeholder="Search by student ID, or advisor name or GUC email"
                                        leftSection={<IconSearch size={18} />}
                                        value={search}
                                        onChange={(event) => setSearch(event.currentTarget.value)}
                                        radius={14}
                                        styles={{
                                            input: {
                                                height: 62,
                                                borderColor: "var(--mantine-color-gray-3)",
                                            },
                                        }}
                                    />
                                </Box>
                                <FilterBox label="Status">
                                    <Select
                                        variant="unstyled"
                                        size="sm"
                                        placeholder="All statuses"
                                        data={SUBMITTED_PLAN_STATUS_OPTIONS}
                                        value={status}
                                        onChange={setStatus}
                                        clearable
                                        styles={FILTER_INPUT_STYLES}
                                    />
                                </FilterBox>
                                <FilterBox label="Advisor">
                                    <Select
                                        variant="unstyled"
                                        size="sm"
                                        placeholder="All advisors"
                                        data={advisors.map((a) => ({ value: a.id, label: a.fullName }))}
                                        value={advisor}
                                        onChange={setAdvisor}
                                        searchable
                                        clearable
                                        styles={FILTER_INPUT_STYLES}
                                    />
                                </FilterBox>
                                <FilterBox label="Submitted from">
                                    <TextInput
                                        type="date"
                                        variant="unstyled"
                                        size="sm"
                                        value={from}
                                        max={to || undefined}
                                        onChange={(event) => setFrom(event.currentTarget.value)}
                                        styles={FILTER_INPUT_STYLES}
                                    />
                                </FilterBox>
                                <FilterBox label="Submitted to">
                                    <TextInput
                                        type="date"
                                        variant="unstyled"
                                        size="sm"
                                        value={to}
                                        min={from || undefined}
                                        onChange={(event) => setTo(event.currentTarget.value)}
                                        styles={FILTER_INPUT_STYLES}
                                    />
                                </FilterBox>
                            </Flex>
                        )}

                        <Flex justify="space-between" align="center" gap={12} wrap="wrap">
                            {isCoordinator ? (
                                hasFilters ? (
                                    <Button
                                        variant="default"
                                        radius="md"
                                        leftSection={<IconAdjustmentsHorizontal size={18} />}
                                        onClick={clearFilters}
                                        styles={{
                                            root: {
                                                fontWeight: 400,
                                                borderColor: "var(--mantine-color-gray-3)",
                                            },
                                        }}
                                    >
                                        Clear filters
                                    </Button>
                                ) : (
                                    <Box />
                                )
                            ) : (
                                <GraduationPlanTabs active="/graduation-plans/submitted" />
                            )}
                            <Text fz={14} c="dimmed">
                                {plans ? `Showing ${plans.length} of ${total ?? plans.length}` : ""}
                            </Text>
                        </Flex>

                        <Box
                            style={{
                                border: "1px solid var(--mantine-color-gray-2)",
                                borderRadius: 18,
                                overflowX: "auto",
                            }}
                        >
                            {!plans && !error && (
                                <Box ta="center" py={50}>
                                    <Loader color="brand" />
                                </Box>
                            )}

                            {error && (
                                <Box p="lg">
                                    <Alert
                                        icon={<IconAlertCircle size={18} />}
                                        color="red"
                                        title="Unable to load graduation plans"
                                    >
                                        {error}
                                    </Alert>
                                </Box>
                            )}

                            {plans && plans.length === 0 && (
                                <Box ta="center" py={50}>
                                    <Text c="dimmed">
                                        {hasFilters
                                            ? "No submitted plans match your search and filters."
                                            : isCoordinator
                                            ? "No graduation plans have been submitted yet."
                                            : "You have not submitted any graduation plans yet."}
                                    </Text>
                                </Box>
                            )}

                            {plans && plans.length > 0 && (
                                <Box miw={isCoordinator ? 960 : 800}>
                                    <Box
                                        px="lg"
                                        h={48}
                                        bg="gray.0"
                                        style={{
                                            borderBottom: "1px solid var(--mantine-color-gray-2)",
                                            display: "grid",
                                            gridTemplateColumns: columns,
                                            alignItems: "center",
                                            columnGap: 12,
                                        }}
                                    >
                                        {headers.map((label, index) => (
                                            <Text key={index} fz={13} fw={600} c="dimmed" tt="uppercase" lts={0.5}>
                                                {label}
                                            </Text>
                                        ))}
                                    </Box>

                                    {plans.map((plan, index) => (
                                        <PlanRow
                                            key={plan.id}
                                            plan={plan}
                                            columns={columns}
                                            showAdvisor={isCoordinator}
                                            last={index === plans.length - 1}
                                            onOpen={() =>
                                                navigate(`/graduation-plans/submitted/${encodeURIComponent(plan.id)}`)
                                            }
                                        />
                                    ))}
                                </Box>
                            )}
                        </Box>
                    </Stack>
                </Paper>
            )}
        </Stack>
    );
}

function PlanRow({
    plan,
    columns,
    showAdvisor,
    last,
    onOpen,
}: {
    plan: SubmittedPlanSummary;
    columns: string;
    showAdvisor: boolean;
    last: boolean;
    onOpen: () => void;
}) {
    const status = planStatusBadge(plan);
    const name = plan.student?.fullName ?? "Unknown student";

    return (
        <Box
            px="lg"
            py={16}
            onClick={onOpen}
            style={{
                borderBottom: last ? undefined : "1px solid var(--mantine-color-gray-2)",
                cursor: "pointer",
                display: "grid",
                gridTemplateColumns: columns,
                alignItems: "center",
                columnGap: 12,
            }}
        >
            <Flex align="center" gap={12} style={{ minWidth: 0 }}>
                <Flex
                    w={44}
                    h={44}
                    align="center"
                    justify="center"
                    style={{
                        borderRadius: "50%",
                        background: "var(--mantine-color-brand-0)",
                        flexShrink: 0,
                    }}
                >
                    <Text fw={600} fz={15} c="brand">
                        {initialsOf(name)}
                    </Text>
                </Flex>
                <Box miw={0}>
                    <Text fw={600} fz={16} truncate>
                        {name}
                    </Text>
                    <Text fz={14} c="dimmed" mt={2} truncate>
                        {plan.student ? `${plan.student.major} · Sem ${plan.student.currentSemester}` : "—"}
                    </Text>
                </Box>
            </Flex>

            <Text fz={15} fw={500}>
                {plan.student?.studentId ?? "—"}
            </Text>

            {showAdvisor && (
                <Box miw={0}>
                    <Text fz={15} truncate>
                        {plan.advisor?.fullName ?? "—"}
                    </Text>
                    <Text fz={13} c="dimmed" truncate>
                        {plan.advisor?.email ?? ""}
                    </Text>
                </Box>
            )}

            <Text fz={15} c="dimmed" style={{ whiteSpace: "nowrap" }}>
                {plan.failedCourses === null
                    ? "—"
                    : `${plan.failedCourses} · ${plan.failedCredits ?? 0} h`}
            </Text>

            <Text fz={15} c="dimmed" style={{ whiteSpace: "nowrap" }}>
                {formatDate(plan.submittedAt)}
            </Text>

            <Box>
                <Badge variant="light" radius="xl" size="lg" color={status.color} tt="none" fw={500}>
                    {status.label}
                </Badge>
            </Box>

            <Flex justify="flex-end">
                <IconChevronRight size={18} color="var(--mantine-color-dark-5)" />
            </Flex>
        </Box>
    );
}
