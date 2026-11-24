import { useEffect, useState, type CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Flex,
    Group,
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
import { DateFilter } from "../components/DateFilter.tsx";
import { FilterPills } from "../components/FilterPills.tsx";
import { SortHeader } from "../components/tableSort.tsx";
import { useTableSort } from "../components/useTableSort.ts";
import { ApiError } from "../api/client.ts";
import { getAdvisors, type Advisor } from "../api/advisors.ts";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getSubmittedGraduationPlans,
    planStatusBadge,
    type SubmittedPlanSummary,
} from "../api/graduationPlans.ts";

/** Req 111: the statuses a submitted plan can have; drafts are private. */
type StatusFilter = "all" | "submitted" | "accepted";
const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "submitted", label: "Awaiting decision" },
    { value: "accepted", label: "Accepted" },
];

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

    // Req 111-112: the Coordinator's search and filters (applied on the server)
    // and the status buttons (applied here, so every button can show its count).
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState<StatusFilter>("all");
    const [advisor, setAdvisor] = useState<string | null>(null);
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [advisors, setAdvisors] = useState<Advisor[]>([]);
    const hasFilters =
        search.trim() !== "" || status !== "all" || advisor !== null || from !== "" || to !== "";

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
        const filtered = search.trim() !== "" || advisor !== null || from !== "" || to !== "";
        // Typing in the search box waits a moment before asking the server.
        const timeout = window.setTimeout(() => {
            getSubmittedGraduationPlans({
                search: search.trim() || undefined,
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
    }, [allowed, search, advisor, from, to]);

    function clearFilters() {
        setSearch("");
        setStatus("all");
        setAdvisor(null);
        setFrom("");
        setTo("");
    }

    // The Advisor column only matters when the plans come from several advisors.
    const columns = isCoordinator
        ? "minmax(220px, 2fr) 110px minmax(160px, 1.3fr) 130px 130px 170px 24px"
        : "minmax(220px, 2fr) 110px 130px 130px 170px 24px";
    const loaded = plans ?? [];
    const shown = status === "all" ? loaded : loaded.filter((plan) => plan.status === status);
    const statusOptions = STATUS_FILTERS.map((option) => ({
        ...option,
        count:
            option.value === "all"
                ? loaded.length
                : loaded.filter((plan) => plan.status === option.value).length,
    }));

    // Click a column header to sort; newest submissions first by default.
    const { sorted, sortKey, direction, toggle } = useTableSort(
        shown,
        {
            student: (plan) => plan.student?.fullName,
            id: (plan) => plan.student?.studentId,
            advisor: (plan) => plan.advisor?.fullName,
            failed: (plan) => plan.failedCourses,
            submitted: (plan) => (plan.submittedAt ? new Date(plan.submittedAt).getTime() : null),
            status: (plan) => planStatusBadge(plan).label,
        },
        { key: "submitted", direction: "desc" },
    );
    const headers: { label: string; key?: Parameters<typeof toggle>[0] }[] = [
        { label: "Student", key: "student" },
        { label: "ID", key: "id" },
        ...(isCoordinator ? [{ label: "Advisor", key: "advisor" as const }] : []),
        { label: "Courses to place", key: "failed" },
        { label: "Submitted", key: "submitted" },
        { label: "Status", key: "status" },
        { label: "" },
    ];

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
                            // The same slim search as on the advisor page.
                            <TextInput
                                placeholder="Search by student ID, or advisor name or GUC email"
                                leftSection={<IconSearch size={18} />}
                                value={search}
                                onChange={(event) => setSearch(event.currentTarget.value)}
                                radius={14}
                                styles={{
                                    input: {
                                        height: 44,
                                        borderColor: "var(--mantine-color-gray-3)",
                                    },
                                }}
                            />
                        )}

                        {/* One row of rounded controls, like the advisor tabs and the exit-exam page. */}
                        <Flex justify="space-between" align="center" gap={12} wrap="wrap">
                            {isCoordinator ? (
                                <Group gap={10}>
                                    <FilterPills options={statusOptions} value={status} onChange={setStatus} />
                                    <Select
                                        size="sm"
                                        radius="md"
                                        w={200}
                                        placeholder="All advisors"
                                        aria-label="Advisor"
                                        data={advisors.map((a) => ({ value: a.id, label: a.fullName }))}
                                        value={advisor}
                                        onChange={setAdvisor}
                                        searchable
                                        clearable
                                        // Set directly so it keeps the 12px corners and the buttons' height
                                        // (coordinator.css squares inputs at 10px and makes them 40px).
                                        styles={{
                                            input: {
                                                borderRadius: "var(--mantine-radius-md)",
                                                borderColor: "var(--mantine-color-gray-3)",
                                                height: 36,
                                                minHeight: 36,
                                                paddingLeft: 16,
                                                "--input-placeholder-color": "var(--mantine-color-dark-8)",
                                            } as CSSProperties,
                                        }}
                                    />
                                    <DateFilter label="From" value={from} max={to || undefined} onChange={setFrom} />
                                    <DateFilter label="To" value={to} min={from || undefined} onChange={setTo} />
                                </Group>
                            ) : (
                                <GraduationPlanTabs active="/graduation-plans/submitted" />
                            )}
                            <Group gap={16}>
                                {isCoordinator && hasFilters && (
                                    <Button
                                        variant="subtle"
                                        color="gray"
                                        radius="md"
                                        leftSection={<IconAdjustmentsHorizontal size={18} />}
                                        onClick={clearFilters}
                                        styles={{ root: { fontWeight: 400, borderRadius: "var(--mantine-radius-md)" } }}
                                    >
                                        Clear filters
                                    </Button>
                                )}
                                <Text fz={14} c="dimmed">
                                    {plans ? `Showing ${shown.length} of ${total ?? loaded.length}` : ""}
                                </Text>
                            </Group>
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

                            {plans && shown.length === 0 && (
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

                            {shown.length > 0 && (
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
                                        {headers.map((header, index) => (
                                            <SortHeader
                                                key={index}
                                                label={header.label}
                                                active={header.key === sortKey}
                                                direction={direction}
                                                onSort={header.key ? () => toggle(header.key!) : undefined}
                                            />
                                        ))}
                                    </Box>

                                    {sorted.map((plan, index) => (
                                        <PlanRow
                                            key={plan.id}
                                            plan={plan}
                                            columns={columns}
                                            showAdvisor={isCoordinator}
                                            last={index === sorted.length - 1}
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
