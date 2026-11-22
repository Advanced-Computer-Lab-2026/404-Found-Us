import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Modal,
    Paper,
    SimpleGrid,
    Stack,
    Text,
    Textarea,
} from "@mantine/core";
import { IconCheck, IconChevronLeft, IconX } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import {
    decideExitExamRequest,
    exitExamStatusBadge,
    getExitExamRequest,
    type ExitExamRequest,
} from "../api/exitExams.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";

export function ExitExamRequestReviewPage() {
    const { requestId = "" } = useParams();
    const { user } = useAuth();
    const coordinator = user?.role === "Coordinator";
    const navigate = useNavigate();
    const location = useLocation();
    const state = location.state as { returnTo?: string } | null;
    const returnTo = state?.returnTo?.startsWith("/exit-exam-requests")
        ? state.returnTo
        : "/exit-exam-requests";
    const [data, setData] = useState<ExitExamRequest | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [decision, setDecision] = useState<"approved" | "rejected" | null>(null);
    const [note, setNote] = useState("");

    useEffect(() => {
        getExitExamRequest(requestId)
            .then(setData)
            .catch((err: unknown) =>
                setError(err instanceof ApiError ? err.message : "Could not load this request."),
            )
            .finally(() => setLoading(false));
    }, [requestId]);

    async function submitDecision() {
        if (!decision) return;
        setBusy(true);
        try {
            setData(await decideExitExamRequest(requestId, decision, note));
            setDecision(null);
            setNote("");
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not save the decision.");
            setDecision(null);
        } finally {
            setBusy(false);
        }
    }

    if (loading)
        return (
            <Center py={80}>
                <Loader color="brand" />
            </Center>
        );
    if (!data)
        return (
            <Stack>
                <Button variant="subtle" onClick={() => navigate(returnTo)}>
                    Back
                </Button>
                <Alert color="red">{error ?? "Request not found."}</Alert>
            </Stack>
        );

    return (
        <Stack gap={20}>
            <Box>
                <Button
                    variant="subtle"
                    color="brand"
                    size="compact-md"
                    leftSection={<IconChevronLeft size={18} />}
                    onClick={() => navigate(returnTo)}
                    styles={{ root: { paddingLeft: 0 } }}
                >
                    Exit-exam requests
                </Button>
            </Box>
            <AppHeader
                title="Exit-exam request"
                subtitle={`${data.student.fullName} · ${data.student.studentId} · ${data.course.courseCode} · Advisor: ${data.advisor.fullName}`}
            />
            {error && (
                <Alert color="red" withCloseButton onClose={() => setError(null)}>
                    {error}
                </Alert>
            )}
            <Paper bg="white" radius={24} p="lg" withBorder style={{ borderColor: "var(--mantine-color-gray-1)" }}>
                <Group justify="space-between" align="flex-start" wrap="wrap">
                    <SimpleGrid cols={{ base: 2, md: 4 }} spacing="xl">
                        <Box>
                            <Text fz={14} c="dimmed">
                                Status
                            </Text>
                            <Badge
                                color={exitExamStatusBadge(data.status).color}
                                variant="light"
                                radius="xl"
                                size="lg"
                                tt="none"
                                fw={500}
                                mt={4}
                            >
                                {exitExamStatusBadge(data.status).label}
                            </Badge>
                        </Box>
                        <Box>
                            <Text fz={14} c="dimmed">
                                Major / semester
                            </Text>
                            <Text fw={600}>
                                {data.student.major} · {data.student.currentSemester}
                            </Text>
                        </Box>
                        <Box>
                            <Text fz={14} c="dimmed">
                                GPA
                            </Text>
                            <Text fw={600}>{data.student.gpa ?? "Not recorded"}</Text>
                        </Box>
                        <Box>
                            <Text fz={14} c="dimmed">
                                Requested
                            </Text>
                            <Text fw={600}>{new Date(data.createdAt).toLocaleString()}</Text>
                        </Box>
                    </SimpleGrid>
                    {coordinator && data.status === "pending" && (
                        <Group>
                            <Button
                                color="red"
                                variant="light"
                                leftSection={<IconX size={17} />}
                                onClick={() => setDecision("rejected")}
                            >
                                Reject
                            </Button>
                            <Button
                                color="green"
                                leftSection={<IconCheck size={17} />}
                                onClick={() => setDecision("approved")}
                            >
                                Approve
                            </Button>
                        </Group>
                    )}
                </Group>
            </Paper>
            <SimpleGrid cols={{ base: 1, md: 2 }}>
                <Paper bg="white" radius={24} p="lg" withBorder style={{ borderColor: "var(--mantine-color-gray-1)" }}>
                    <Text fz={14} c="dimmed">
                        Failed course
                    </Text>
                    <Text fz={18} fw={600}>
                        {data.course.courseCode}
                    </Text>
                    <Text>
                        {data.course.courseName} · {data.course.creditHours} credit hours
                    </Text>
                    <Text fz={14} c="dimmed" mt="md">
                        Why it cannot be placed
                    </Text>
                    <Text>{data.eligibilityReason}</Text>
                </Paper>
                <Paper bg="white" radius={24} p="lg" withBorder style={{ borderColor: "var(--mantine-color-gray-1)" }}>
                    <Text fz={14} c="dimmed">
                        Advisor justification
                    </Text>
                    <Text mt={4}>{data.justification}</Text>
                    {data.responseNote && (
                        <Alert
                            mt="md"
                            color={data.status === "approved" ? "green" : "red"}
                            title="Coordinator response"
                        >
                            {data.responseNote}
                        </Alert>
                    )}
                </Paper>
            </SimpleGrid>
            <Modal
                opened={decision !== null}
                onClose={() => setDecision(null)}
                title={`${decision === "approved" ? "Approve" : "Reject"} this exit-exam request?`}
                centered
                radius="lg"
            >
                <Stack>
                    <Text fz={14}>
                        {decision === "approved"
                            ? "Approval lets this course appear as an exit exam in the associated graduation plan."
                            : "Rejection means the course must be placed in a valid term before plan submission."}
                    </Text>
                    <Textarea
                        label="Response note"
                        description="Shown to the advisor with the decision. At least 5 characters."
                        value={note}
                        onChange={(event) => setNote(event.currentTarget.value)}
                        minRows={4}
                        maxLength={2000}
                        required
                    />
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setDecision(null)}>
                            Cancel
                        </Button>
                        <Button
                            color={decision === "approved" ? "green" : "red"}
                            loading={busy}
                            disabled={note.trim().length < 5}
                            onClick={() => void submitDecision()}
                        >
                            Confirm decision
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
