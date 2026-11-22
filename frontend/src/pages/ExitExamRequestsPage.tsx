import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { Alert, Badge, Box, Button, Flex, Group, Loader, Paper, Stack, Text } from "@mantine/core";
import { IconAlertCircle, IconCertificate, IconChevronRight } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import {
    exitExamStatusBadge,
    listExitExamRequests,
    type ExitExamRequest,
    type ExitExamStatus,
} from "../api/exitExams.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { FilterPills } from "../components/FilterPills.tsx";
import { RequestExitExamModal } from "../components/RequestExitExamModal.tsx";
import { SortHeader } from "../components/tableSort.tsx";
import { useTableSort } from "../components/useTableSort.ts";
import { useAuth } from "../context/AuthContext.tsx";

type StatusFilter = ExitExamStatus | "all";

const FILTERS: { value: StatusFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "pending", label: "Awaiting decision" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
];

function formatDate(value: string): string {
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
 * Req 108-109 (pages by Heba, restyled to match the graduation-plan pages):
 * an Advisor's own exit-exam requests, or every request for a Coordinator.
 * The status buttons show their counts, so nothing seems to be missing.
 */
export function ExitExamRequestsPage() {
    const { user } = useAuth();
    const coordinator = user?.role === "Coordinator";
    const advisor = user?.role === "Advisor";
    const navigate = useNavigate();
    const location = useLocation();
    const [params, setParams] = useSearchParams();
    const requested = params.get("status");
    // A Coordinator starts on what awaits them; an Advisor sees everything.
    const filter: StatusFilter =
        requested === "all" || requested === "pending" || requested === "approved" || requested === "rejected"
            ? requested
            : coordinator
              ? "pending"
              : "all";

    const [items, setItems] = useState<ExitExamRequest[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    // Req 108: the Advisor starts a request from here too, not only from a plan.
    const [requesting, setRequesting] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    const load = useCallback(async () => {
        if (!advisor && !coordinator) return;
        try {
            // All of them, filtered here, so every status can show its count.
            setItems((await listExitExamRequests()).items);
            setError(null);
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not load exit-exam requests.");
        }
    }, [advisor, coordinator]);

    useEffect(() => {
        const initial = window.setTimeout(() => void load(), 0);
        // New requests and decisions show up without a reload.
        const interval = window.setInterval(() => void load(), 15000);
        return () => {
            window.clearTimeout(initial);
            window.clearInterval(interval);
        };
    }, [load]);

    const all = items ?? [];
    const shown = filter === "all" ? all : all.filter((item) => item.status === filter);

    // Click a column header to sort; newest requests first by default.
    const { sorted, sortKey, direction, toggle } = useTableSort(
        shown,
        {
            student: (item) => item.student.fullName,
            course: (item) => item.course.courseCode,
            advisor: (item) => item.advisor.fullName,
            requested: (item) => new Date(item.createdAt).getTime(),
            status: (item) => exitExamStatusBadge(item.status).label,
        },
        { key: "requested", direction: "desc" },
    );
    const headers: { label: string; key?: Parameters<typeof toggle>[0] }[] = [
        { label: "Student", key: "student" },
        { label: "Course", key: "course" },
        { label: "Advisor", key: "advisor" },
        { label: "Requested", key: "requested" },
        { label: "Status", key: "status" },
        { label: "" },
    ];

    if (!advisor && !coordinator) {
        return <Alert color="red">Only advisors and coordinators can view exit-exam requests.</Alert>;
    }
    const countOf = (value: StatusFilter) =>
        value === "all" ? all.length : all.filter((item) => item.status === value).length;

    const columns = "minmax(220px, 2fr) minmax(170px, 1.4fr) minmax(170px, 1.3fr) 130px 170px 24px";

    return (
        <Stack gap={24}>
            <AppHeader
                title="Exit-exam requests"
                subtitle={
                    coordinator
                        ? "Exit exams advisors requested for a student's one failed course that cannot be placed"
                        : "Your exit-exam requests and the coordinator's decisions"
                }
            />

            {notice && (
                <Alert color="green" withCloseButton closeButtonLabel="Dismiss" onClose={() => setNotice(null)}>
                    {notice}
                </Alert>
            )}

            <Paper bg="white" radius={24} p="lg" withBorder style={{ borderColor: "var(--mantine-color-gray-1)" }}>
                <Stack gap={18}>
                    <Flex justify="space-between" align="center" gap={12} wrap="wrap">
                        <FilterPills
                            options={FILTERS.map((option) => ({ ...option, count: countOf(option.value) }))}
                            value={filter}
                            onChange={(value) => {
                                const next = new URLSearchParams();
                                next.set("status", value);
                                setParams(next, { replace: true });
                            }}
                        />
                        <Group gap={16}>
                            <Text fz={14} c="dimmed" role="status">
                                {items ? `Showing ${shown.length} of ${all.length}` : ""}
                            </Text>
                            {advisor && (
                                <Button
                                    color="brand"
                                    leftSection={<IconCertificate size={18} />}
                                    onClick={() => setRequesting(true)}
                                >
                                    Request exit exam
                                </Button>
                            )}
                        </Group>
                    </Flex>

                    <Box
                        style={{
                            border: "1px solid var(--mantine-color-gray-2)",
                            borderRadius: 18,
                            overflowX: "auto",
                        }}
                    >
                        {!items && !error && (
                            <Box ta="center" py={50}>
                                <Loader color="brand" />
                            </Box>
                        )}

                        {error && (
                            <Box p="lg">
                                <Alert icon={<IconAlertCircle size={18} />} color="red" title="Unable to load requests">
                                    {error}
                                </Alert>
                            </Box>
                        )}

                        {items && shown.length === 0 && (
                            <Box ta="center" py={50}>
                                <Text c="dimmed">
                                    {all.length === 0
                                        ? coordinator
                                            ? "No exit exams have been requested yet."
                                            : "You have not requested any exit exams. Use Request exit exam above."
                                        : "No requests with this status."}
                                </Text>
                            </Box>
                        )}

                        {shown.length > 0 && (
                            <Box miw={900}>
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

                                {sorted.map((item, index) => {
                                    const badge = exitExamStatusBadge(item.status);
                                    return (
                                        <Box
                                            key={item.id}
                                            px="lg"
                                            py={16}
                                            role="link"
                                            tabIndex={0}
                                            onClick={() =>
                                                navigate(`/exit-exam-requests/${item.id}`, {
                                                    state: { returnTo: `${location.pathname}${location.search}` },
                                                })
                                            }
                                            onKeyDown={(event) => {
                                                if (event.key === "Enter") {
                                                    navigate(`/exit-exam-requests/${item.id}`, {
                                                        state: { returnTo: `${location.pathname}${location.search}` },
                                                    });
                                                }
                                            }}
                                            style={{
                                                borderBottom:
                                                    index === sorted.length - 1
                                                        ? undefined
                                                        : "1px solid var(--mantine-color-gray-2)",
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
                                                        {initialsOf(item.student.fullName)}
                                                    </Text>
                                                </Flex>
                                                <Box miw={0}>
                                                    <Text fw={600} fz={16} truncate>
                                                        {item.student.fullName}
                                                    </Text>
                                                    <Text fz={14} c="dimmed" mt={2}>
                                                        {item.student.studentId}
                                                    </Text>
                                                </Box>
                                            </Flex>
                                            <Box miw={0}>
                                                <Text fz={15} fw={600}>
                                                    {item.course.courseCode}
                                                </Text>
                                                <Text fz={14} c="dimmed" truncate>
                                                    {item.course.courseName}
                                                </Text>
                                            </Box>
                                            <Box miw={0}>
                                                <Text fz={15} truncate>
                                                    {item.advisor.fullName}
                                                </Text>
                                                <Text fz={14} c="dimmed" truncate>
                                                    {item.advisor.email}
                                                </Text>
                                            </Box>
                                            <Text fz={15} c="dimmed" style={{ whiteSpace: "nowrap" }}>
                                                {formatDate(item.createdAt)}
                                            </Text>
                                            <Box>
                                                <Badge
                                                    variant="light"
                                                    radius="xl"
                                                    size="lg"
                                                    color={badge.color}
                                                    tt="none"
                                                    fw={500}
                                                >
                                                    {badge.label}
                                                </Badge>
                                            </Box>
                                            <Flex justify="flex-end">
                                                <IconChevronRight size={18} color="var(--mantine-color-dark-5)" />
                                            </Flex>
                                        </Box>
                                    );
                                })}
                            </Box>
                        )}
                    </Box>
                </Stack>
            </Paper>

            {advisor && requesting && (
                <RequestExitExamModal
                    opened={requesting}
                    onClose={() => setRequesting(false)}
                    onRequested={() => {
                        setNotice("Exit-exam request sent to the coordinator.");
                        void load();
                    }}
                />
            )}
        </Stack>
    );
}
