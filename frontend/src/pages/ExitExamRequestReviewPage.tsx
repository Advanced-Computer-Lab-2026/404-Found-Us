import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router";
import {
    Alert,
    Badge,
    Button,
    Group,
    Modal,
    SimpleGrid,
    Stack,
    Text,
    Textarea,
} from "@mantine/core";
import { IconCheck, IconX } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import {
    decideExitExamRequest,
    getExitExamRequest,
    type ExitExamRequest,
} from "../api/exitExams.ts";
import {
    ErrorState,
    Field,
    LoadingState,
    PageBack,
    PageStack,
    Panel,
} from "../components/ui/index.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { statusColor, statusLabel } from "../components/ui/status.ts";

export function ExitExamRequestReviewPage() {
    const { requestId = "" } = useParams();
    const { user } = useAuth();
    const coordinator = user?.role === "Coordinator";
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
            <PageStack>
                <LoadingState label="Loading request…" />
            </PageStack>
        );
    if (!data)
        return (
            <PageStack>
                <PageBack to={returnTo} label="Back" />
                <ErrorState message={error ?? "Request not found."} />
            </PageStack>
        );

    return (
        <PageStack>
            <PageBack to={returnTo} label="Back" />

            {error && (
                <Alert color="red" withCloseButton onClose={() => setError(null)}>
                    {error}
                </Alert>
            )}

            <Panel
                title={`${data.student.fullName} · exit-exam request`}
                description={`${data.student.studentId} · ${data.course.courseCode} · requested by ${data.advisor.fullName}`}
            >
                <SimpleGrid cols={{ base: 2, md: 4 }} spacing="lg">
                    <Field label="Status">
                        <Badge variant="light" color={statusColor(data.status)}>
                            {statusLabel(data.status)}
                        </Badge>
                    </Field>
                    <Field label="Major / semester">
                        {data.student.major} · {data.student.currentSemester}
                    </Field>
                    <Field label="GPA">{data.student.gpa ?? "Not recorded"}</Field>
                    <Field label="Requested">{new Date(data.createdAt).toLocaleString()}</Field>
                </SimpleGrid>
            </Panel>

            <SimpleGrid cols={{ base: 1, md: 2 }}>
                <Panel title="Failed course">
                    <Stack gap={4}>
                        <Text fz={20} fw={700}>
                            {data.course.courseCode}
                        </Text>
                        <Text>
                            {data.course.courseName} · {data.course.creditHours} credit hours
                        </Text>
                        <Text fz={13} c="dimmed" mt="md">
                            Server-verified placement constraint
                        </Text>
                        <Text>{data.eligibilityReason}</Text>
                    </Stack>
                </Panel>
                <Panel title="Advisor justification">
                    <Text>{data.justification}</Text>
                    {data.responseNote && (
                        <Alert
                            mt="md"
                            color={data.status === "approved" ? "green" : "red"}
                            title="Coordinator response"
                        >
                            {data.responseNote}
                        </Alert>
                    )}
                </Panel>
            </SimpleGrid>

            {coordinator && data.status === "pending" && (
                <Panel title="Decision">
                    <Group justify="flex-end">
                        <Button
                            color="red"
                            variant="light"
                            leftSection={<IconX size={17} />}
                            onClick={() => setDecision("rejected")}
                        >
                            Reject
                        </Button>
                        <Button
                            color="brand"
                            leftSection={<IconCheck size={17} />}
                            onClick={() => setDecision("approved")}
                        >
                            Approve
                        </Button>
                    </Group>
                </Panel>
            )}

            <Modal
                opened={decision !== null}
                onClose={() => setDecision(null)}
                title={`${decision === "approved" ? "Approve" : "Reject"} this exit-exam request?`}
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
                            color={decision === "approved" ? "brand" : "red"}
                            loading={busy}
                            disabled={note.trim().length < 5}
                            onClick={() => void submitDecision()}
                        >
                            Confirm decision
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </PageStack>
    );
}
