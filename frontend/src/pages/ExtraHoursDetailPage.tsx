import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Alert, Badge, Box, Button, Center, Group, Loader, Paper, Stack, Text } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { ApiError } from "../api/client.ts";
import {
    extraHoursStatusColor,
    formatDate,
    formatMoney,
    getMyExtraHours,
    type MyExtraHoursRequest,
} from "../api/myExtraHours.ts";

const COLUMNS = "minmax(180px, 2fr) 110px 100px 130px 130px";

function HeaderCell({ label }: { label: string }) {
    return (
        <Text fz={11} fw={500} c="dimmed" tt="uppercase" lts={0.6}>
            {label}
        </Text>
    );
}

// Req 88: the approved request with its courses, credit hours, price per hour,
// subtotals and total cost.
export function ExtraHoursDetailPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const { id } = useParams<{ id: string }>();
    const allowed = user?.role === "Advising Student";
    const [request, setRequest] = useState<MyExtraHoursRequest | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!allowed || !id) return;
        let cancelled = false;
        getMyExtraHours(id)
            .then((result) => {
                if (!cancelled) setRequest(result);
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof ApiError ? err.message : "Something went wrong");
                }
            });
        return () => {
            cancelled = true;
        };
    }, [allowed, id]);

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            <AppHeader title="Extra hours request" subtitle="Courses, hours and the cost to settle" />

            <Group>
                <Button
                    variant="subtle"
                    color="gray"
                    leftSection={<IconArrowLeft size={16} />}
                    onClick={() => navigate("/extra-hours")}
                >
                    Back to extra hours
                </Button>
            </Group>

            {error && <Alert color="red">{error}</Alert>}

            {!allowed && (
                <Paper radius="xl" p={32}>
                    <Text fw={600}>Extra hours are for advising students</Text>
                </Paper>
            )}

            {allowed && !error && !request && (
                <Center py={40}>
                    <Loader color="brand" />
                </Center>
            )}

            {allowed && request && (
                <Stack gap={24}>
                    <Paper radius="xl" p={24}>
                        <Group justify="space-between" align="flex-start" wrap="wrap" gap={16}>
                            <Box>
                                <Group gap={10} mb={6}>
                                    <Text fz={18} fw={600}>
                                        Request summary
                                    </Text>
                                    <Badge color={extraHoursStatusColor(request.status)} variant="light">
                                        {request.status}
                                    </Badge>
                                </Group>
                                <Text fz={13} c="dimmed">
                                    Submitted {formatDate(request.submittedAt)}
                                    {request.advisorName ? ` by ${request.advisorName}` : ""}
                                </Text>
                                {request.decidedAt && (
                                    <Text fz={13} c="dimmed">
                                        Decided {formatDate(request.decidedAt)}
                                    </Text>
                                )}
                            </Box>
                            <Box ta="right">
                                <Text fz={13} c="dimmed">
                                    Total cost
                                </Text>
                                <Text fz={28} fw={700} lh={1.2}>
                                    {formatMoney(request.totalCost, request.currency)}
                                </Text>
                                <Text fz={13} c="dimmed">
                                    {request.totalHours} {request.totalHours === 1 ? "hour" : "hours"}
                                </Text>
                            </Box>
                        </Group>
                        {request.responseNote && (
                            <Alert mt={16} color="gray" variant="light" title="Coordinator response">
                                {request.responseNote}
                            </Alert>
                        )}
                    </Paper>

                    <Paper radius="xl" p={24}>
                        <Stack gap={16}>
                            <Text fz={16} fw={600}>
                                Itemized cost
                            </Text>
                            <Box
                                style={{
                                    border: "1px solid var(--mantine-color-gray-2)",
                                    borderRadius: 18,
                                    overflow: "hidden",
                                }}
                            >
                                <Box
                                    px="lg"
                                    py={14}
                                    bg="gray.0"
                                    style={{
                                        borderBottom: "1px solid var(--mantine-color-gray-2)",
                                        display: "grid",
                                        gridTemplateColumns: COLUMNS,
                                        columnGap: 12,
                                    }}
                                >
                                    <HeaderCell label="Course" />
                                    <HeaderCell label="Type" />
                                    <HeaderCell label="Credit hours" />
                                    <HeaderCell label="Price per hour" />
                                    <HeaderCell label="Subtotal" />
                                </Box>
                                {request.courses.map((line, index) => (
                                    <Box
                                        key={`${line.courseCode}-${index}`}
                                        px="lg"
                                        py={16}
                                        style={{
                                            display: "grid",
                                            gridTemplateColumns: COLUMNS,
                                            alignItems: "center",
                                            columnGap: 12,
                                            borderBottom:
                                                index === request.courses.length - 1
                                                    ? undefined
                                                    : "1px solid var(--mantine-color-gray-2)",
                                        }}
                                    >
                                        <Box>
                                            <Text fz={14} fw={500}>
                                                {line.courseCode}
                                            </Text>
                                            <Text fz={12} c="dimmed">
                                                {line.courseName}
                                            </Text>
                                        </Box>
                                        <Text fz={14}>{line.isRepeated ? "Repeated" : "New"}</Text>
                                        <Text fz={14}>{line.hours}</Text>
                                        <Text fz={14}>{formatMoney(line.pricePerHour, request.currency)}</Text>
                                        <Text fz={14} fw={600}>
                                            {formatMoney(line.subtotal, request.currency)}
                                        </Text>
                                    </Box>
                                ))}
                                <Box
                                    px="lg"
                                    py={16}
                                    bg="gray.0"
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns: COLUMNS,
                                        alignItems: "center",
                                        columnGap: 12,
                                        borderTop: "1px solid var(--mantine-color-gray-2)",
                                    }}
                                >
                                    <Text fz={14} fw={600}>
                                        Total
                                    </Text>
                                    <Box />
                                    <Text fz={14} fw={600}>
                                        {request.totalHours}
                                    </Text>
                                    <Box />
                                    <Text fz={14} fw={700}>
                                        {formatMoney(request.totalCost, request.currency)}
                                    </Text>
                                </Box>
                            </Box>
                        </Stack>
                    </Paper>
                </Stack>
            )}
        </Stack>
    );
}
