import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Modal,
    Paper,
    SimpleGrid,
    Stack,
    Text,
    Textarea,
} from "@mantine/core";
import { IconArrowLeft, IconCheck, IconX } from "@tabler/icons-react";
import {
    decideExitExamRequest,
    getExitExamRequest,
    type ExitExamRequest,
} from "../api/exitExams.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { errorMessage } from "../utils/errors.ts";
import { formatDateTime } from "../utils/format.ts";
import { LoadingState } from "../components/ui/PageStates.tsx";
import { showSuccess } from "../utils/feedback.ts";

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
                setError(errorMessage(err, "Could not load this request.")),
            )
            .finally(() => setLoading(false));
    }, [requestId]);

    async function submitDecision() {
        if (!decision) return;
        setBusy(true);
        try {
            setData(await decideExitExamRequest(requestId, decision, note));
            showSuccess(
                decision === "approved" ? "Exit exam approved" : "Exit exam rejected",
                "The advisor can see your decision.",
            );
            setDecision(null);
            setNote("");
        } catch (err) {
            setError(errorMessage(err, "Could not save the decision."));
            setDecision(null);
        } finally {
            setBusy(false);
        }
    }

    if (loading)
        return (
            <LoadingState />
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
                    leftSection={<IconArrowLeft size={17} />}
                    onClick={() => navigate(returnTo)}
                    styles={{ root: { paddingLeft: 0 } }}
                >
                    Back to exit-exam requests
                </Button>
            </Box>
            <AppHeader
                title={`${data.student.fullName} · exit-exam request`}
                subtitle={`${data.student.studentId} · ${data.course.courseCode} · requested by ${data.advisor.fullName}`}
            />
            {error && (
                <Alert color="red" withCloseButton onClose={() => setError(null)}>
                    {error}
                </Alert>
            )}
            <Paper p="lg" withBorder>
                <Group justify="space-between" align="flex-start" wrap="wrap">
                    <SimpleGrid cols={{ base: 2, md: 4 }} spacing="xl">
                        <Box>
                            <Text fz={12} c="dimmed">
                                Status
                            </Text>
                            <Badge
                                color={
                                    data.status === "approved"
                                        ? "green"
                                        : data.status === "rejected"
                                          ? "red"
                                          : "orange"
                                }
                            >
                                {data.status}
                            </Badge>
                        </Box>
                        <Box>
                            <Text fz={12} c="dimmed">
                                Major / semester
                            </Text>
                            <Text fw={600}>
                                {data.student.major} · {data.student.currentSemester}
                            </Text>
                        </Box>
                        <Box>
                            <Text fz={12} c="dimmed">
                                GPA
                            </Text>
                            <Text fw={600}>{data.student.gpa ?? "Not recorded"}</Text>
                        </Box>
                        <Box>
                            <Text fz={12} c="dimmed">
                                Requested
                            </Text>
                            <Text fw={600}>{formatDateTime(data.createdAt)}</Text>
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
                <Paper p="lg" withBorder>
                    <Text fz={13} c="dimmed">
                        Failed course
                    </Text>
                    <Text fz={18} fw={700}>
                        {data.course.courseCode}
                    </Text>
                    <Text>
                        {data.course.courseName} · {data.course.creditHours} credit hours
                    </Text>
                    <Text fz={13} c="dimmed" mt="md">
                        Server-verified placement constraint
                    </Text>
                    <Text>{data.eligibilityReason}</Text>
                </Paper>
                <Paper p="lg" withBorder>
                    <Text fz={13} c="dimmed">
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
                        label="Coordinator response note"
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
