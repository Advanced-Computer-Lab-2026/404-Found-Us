import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Alert, Badge, Box, Flex, Loader, Paper, Stack, Text } from "@mantine/core";
import { IconAlertCircle, IconChevronRight } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { GraduationPlanTabs } from "../components/GraduationPlanTabs.tsx";
import { ApiError } from "../api/client.ts";
import { useAuth } from "../context/AuthContext.tsx";
import {
    getSubmittedGraduationPlans,
    planStatusBadge,
    type SubmittedPlanSummary,
} from "../api/graduationPlans.ts";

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
    const { user } = useAuth();
    const isCoordinator = user?.role === "Coordinator";
    const allowed = isCoordinator || user?.role === "Advisor";

    const [plans, setPlans] = useState<SubmittedPlanSummary[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!allowed) return;
        let cancelled = false;
        getSubmittedGraduationPlans()
            .then((data) => {
                if (!cancelled) setPlans(data);
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof ApiError ? err.message : "Failed to load graduation plans.");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [allowed]);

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
                title={isCoordinator ? "Graduation plans" : "Submitted plans"}
                subtitle={
                    isCoordinator
                        ? "Every graduation plan submitted by an advisor, with its status"
                        : "The graduation plans you submitted, with their status"
                }
            />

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
                        <Flex justify="space-between" align="center" gap={12} wrap="wrap">
                            {isCoordinator ? <Box /> : <GraduationPlanTabs active="/graduation-plans/submitted" />}
                            <Text fz={14} c="dimmed">
                                {plans ? `Showing ${plans.length} of ${plans.length}` : ""}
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
                                        {isCoordinator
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
    const status = planStatusBadge(plan.status);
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
