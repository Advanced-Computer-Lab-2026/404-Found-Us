import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Center,
    Group,
    Loader,
    Paper,
    Select,
    Stack,
    Table,
    Text,
} from "@mantine/core";
import { IconEye } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import {
    listExitExamRequests,
    type ExitExamRequest,
    type ExitExamStatus,
} from "../api/exitExams.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";

function color(status: ExitExamStatus) {
    return status === "approved" ? "green" : status === "rejected" ? "red" : "orange";
}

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
            <Alert color="red">Only Advisors and Coordinators can view exit-exam requests.</Alert>
        );

    return (
        <Stack gap={20}>
            <AppHeader
                title="Exit-exam requests"
                subtitle={
                    coordinator
                        ? "Review eligible exceptions requested by Advisors"
                        : "Track exit-exam requests for your students"
                }
            />
            <Paper radius="xl" p="lg" withBorder>
                <Group justify="space-between" align="flex-end">
                    <Select
                        label="Request status"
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
                    <Text fz={14} c="dimmed" role="status">
                        {items.length} matching requests
                    </Text>
                </Group>
            </Paper>
            {error && <Alert color="red">{error}</Alert>}
            {loading ? (
                <Center py={60}>
                    <Loader color="brand" />
                </Center>
            ) : items.length === 0 ? (
                <Paper radius="xl" p={40} withBorder>
                    <Text fw={600} ta="center">
                        No matching exit-exam requests
                    </Text>
                    <Text fz={14} c="dimmed" ta="center" mt={4}>
                        {coordinator
                            ? "New Advisor requests will appear here automatically."
                            : "Eligible requests can be started from a student's graduation plan."}
                    </Text>
                </Paper>
            ) : (
                <Paper radius="xl" p="md" withBorder>
                    <Table.ScrollContainer minWidth={850}>
                        <Table verticalSpacing="md" highlightOnHover>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Student</Table.Th>
                                    <Table.Th>Course</Table.Th>
                                    <Table.Th>Advisor</Table.Th>
                                    <Table.Th>Requested</Table.Th>
                                    <Table.Th>Status</Table.Th>
                                    <Table.Th>Action</Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {items.map((item) => (
                                    <Table.Tr key={item.id}>
                                        <Table.Td>
                                            <Text fw={600}>{item.student.fullName}</Text>
                                            <Text fz={13} c="dimmed">
                                                {item.student.studentId}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>
                                            <Text fw={600}>{item.course.courseCode}</Text>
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
                                        <Table.Td>
                                            {new Date(item.createdAt).toLocaleString()}
                                        </Table.Td>
                                        <Table.Td>
                                            <Badge color={color(item.status)}>{item.status}</Badge>
                                        </Table.Td>
                                        <Table.Td>
                                            <Button
                                                variant="light"
                                                size="xs"
                                                leftSection={<IconEye size={15} />}
                                                onClick={() =>
                                                    navigate(`/exit-exam-requests/${item.id}`, {
                                                        state: {
                                                            returnTo: `${location.pathname}${location.search}`,
                                                        },
                                                    })
                                                }
                                            >
                                                Review
                                            </Button>
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </Table.ScrollContainer>
                </Paper>
            )}
        </Stack>
    );
}
