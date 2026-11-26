import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import {
    ActionIcon,
    Alert,
    Avatar,
    Box,
    Button,
    Center,
    Divider,
    Group,
    Loader,
    Modal,
    Paper,
    Stack,
    Text,
    Textarea,
    Timeline,
    Tooltip,
} from "@mantine/core";
import {
    IconAlertTriangle,
    IconArrowBackUp,
    IconCheck,
    IconClock,
    IconFileText,
    IconSend,
    IconX,
} from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import {
    decideExitExamRequest,
    getExitExamRequest,
    withdrawExitExamRequest,
    type ExitExamRequestDetail,
} from "../api/exitExams.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { formatDateTime, formatGpa, initials } from "../utils/format.ts";

/** A label over a value, as in the other detail pages. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <Box h="100%">
            <Text fz="xs" fw={700} c="brand" tt="uppercase" lts={0.4}>
                {label}
            </Text>
            <Box fz="sm" fw={600} mt={4}>
                {children}
            </Box>
        </Box>
    );
}

/**
 * Req 108-109: one exit-exam request. The Coordinator decides it; the Advisor
 * who made it can withdraw it while it waits. Both can open the plan it is for.
 */
export function ExitExamRequestReviewPage() {
    const { requestId = "" } = useParams();
    const { user } = useAuth();
    const coordinator = user?.role === "Coordinator";
    const advisor = user?.role === "Advisor";
    const navigate = useNavigate();
    const location = useLocation();
    const state = location.state as { returnTo?: string } | null;
    const returnTo = state?.returnTo?.startsWith("/exit-exam-requests")
        ? state.returnTo
        : "/exit-exam-requests";
    const [data, setData] = useState<ExitExamRequestDetail | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [decision, setDecision] = useState<"approved" | "rejected" | null>(null);
    const [withdrawing, setWithdrawing] = useState(false);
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
            const decided = await decideExitExamRequest(requestId, decision, note);
            setData((current) => current && { ...current, ...decided, currentCheck: null });
            setDecision(null);
            setNote("");
            showSuccess(decision === "approved" ? "Exit exam approved" : "Exit exam rejected");
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not save the decision.");
            setDecision(null);
        } finally {
            setBusy(false);
        }
    }

    async function withdraw() {
        setBusy(true);
        try {
            const withdrawn = await withdrawExitExamRequest(requestId);
            setData((current) => current && { ...current, ...withdrawn, currentCheck: null });
            showSuccess("Request withdrawn", "The coordinator no longer has to decide it.");
        } catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not withdraw the request.");
        } finally {
            setWithdrawing(false);
            setBusy(false);
        }
    }

    if (loading)
        return (
            <Center py={80}>
                <Loader />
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

    const pending = data.status === "pending";
    // Who has to act, in the reader's own terms.
    const statusLabel = !pending
        ? undefined
        : coordinator
          ? "Your decision needed"
          : "Waiting for the coordinator";
    // A Coordinator may open a plan only once it is submitted: drafts stay
    // private to their Advisor (Req 106).
    const planLink = advisor
        ? `/advising-students/${encodeURIComponent(data.student.studentId)}/graduation-plan`
        : data.plan && data.plan.status !== "draft"
          ? `/graduation-plans/submitted/${encodeURIComponent(data.plan.id)}`
          : null;
    const stale = pending && data.currentCheck && !data.currentCheck.stillNeeded;

    return (
        <Stack gap={20}>
            {/* The layout's own back link above the title leads back to the list. */}
            <AppHeader
                title="Exit-exam request"
                // Whose request it is shows in the card below, as on the graduation plan.
                subtitle={`${data.course.courseCode} · ${data.course.courseName}`}
            />
            {error && (
                <Alert color="red" withCloseButton onClose={() => setError(null)}>
                    {error}
                </Alert>
            )}
            {/* The reason was true when the request was made; offerings change. */}
            {stale && (
                <Alert
                    color="orange"
                    icon={<IconAlertTriangle size={18} />}
                    title="This exit exam may no longer be needed"
                >
                    {data.course.courseCode} can now be placed in a term of the graduation plan.{" "}
                    {advisor
                        ? "Withdraw the request and place the course in the plan instead."
                        : "Consider rejecting it so the advisor places the course instead."}
                </Alert>
            )}

            {/* The same card as the Advisor's graduation plan: whose request it is on
                the left, its status above the actions on the right. */}
            <Paper p={24}>
                <Group justify="space-between" align="center" gap={16} wrap="wrap">
                    <Group gap={12} wrap="nowrap" miw={0}>
                        <Avatar color="brand" radius="xl" size={48} aria-hidden>
                            {initials(data.student.fullName)}
                        </Avatar>
                        <Box miw={0}>
                            <Text fz="lg" fw={700} lh={1.3}>
                                {data.student.fullName}
                            </Text>
                            <Text fz="sm" c="dimmed">
                                {[
                                    data.student.studentId,
                                    data.student.major,
                                    data.student.currentSemester !== null
                                        ? `Semester ${data.student.currentSemester}`
                                        : null,
                                    `GPA ${formatGpa(data.student.gpa)}`,
                                ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </Text>
                        </Box>
                    </Group>

                    <Stack gap={8} align="flex-end">
                        <StatusBadge status={data.status} label={statusLabel} size="md" />
                        <Group gap={10}>
                            {(planLink || coordinator) && (
                                <Tooltip
                                    withArrow
                                    multiline
                                    w={planLink ? undefined : 260}
                                    label={
                                        planLink
                                            ? "Open graduation plan"
                                            : "The advisor has not submitted the plan yet; drafts are private."
                                    }
                                >
                                    {/* A disabled button gets no hover events, so the span carries the tooltip. */}
                                    <span>
                                        <ActionIcon
                                            variant="light"
                                            color="brand"
                                            size={36}
                                            radius="md"
                                            disabled={!planLink}
                                            onClick={() => planLink && navigate(planLink)}
                                            aria-label="Open graduation plan"
                                        >
                                            <IconFileText size={18} />
                                        </ActionIcon>
                                    </span>
                                </Tooltip>
                            )}
                            {advisor && pending && (
                                <Tooltip label="Withdraw request" withArrow>
                                    <ActionIcon
                                        variant="default"
                                        size={36}
                                        radius="md"
                                        onClick={() => setWithdrawing(true)}
                                        aria-label="Withdraw request"
                                    >
                                        <IconArrowBackUp size={18} />
                                    </ActionIcon>
                                </Tooltip>
                            )}
                            {coordinator && pending && (
                                <>
                                    <Tooltip label="Reject" withArrow>
                                        <ActionIcon
                                            variant="light"
                                            color="red"
                                            size={36}
                                            radius="md"
                                            onClick={() => setDecision("rejected")}
                                            aria-label="Reject"
                                        >
                                            <IconX size={18} />
                                        </ActionIcon>
                                    </Tooltip>
                                    <Tooltip label="Approve" withArrow>
                                        <ActionIcon
                                            variant="filled"
                                            color="green"
                                            size={36}
                                            radius="md"
                                            onClick={() => setDecision("approved")}
                                            aria-label="Approve"
                                        >
                                            <IconCheck size={18} />
                                        </ActionIcon>
                                    </Tooltip>
                                </>
                            )}
                        </Group>
                    </Stack>
                </Group>
            </Paper>

            {/* Everything about the request in one card, then what has happened to it. */}
            <Paper p={24} pos="relative" style={{ isolation: "isolate" }}>
                <Divider
                    orientation="vertical"
                    pos="absolute"
                    top={24}
                    bottom="10px"
                    left="50%"
                    style={{ transform: "translateX(-50%)", zIndex: -1, pointerEvents: "none" }}
                />
                <Group align="stretch" gap="xl" wrap="nowrap">
                    <Box style={{ flex: 1, minWidth: 0 }}>
                        <Field label="Failed course">
                            <Text fz="md" fw={600}>
                                {data.course.courseCode}
                            </Text>
                            <Text fz="sm" fw={400}>
                                {data.course.courseName} · {data.course.creditHours} credit hours
                            </Text>
                        </Field>
                    </Box>
                    <Divider orientation="vertical" style={{ visibility: "hidden" }} aria-hidden />
                    <Box style={{ flex: 1, minWidth: 0 }}>
                        <Field label="Advisor's justification">
                            <Text fz="sm" fw={400} style={{ whiteSpace: "pre-wrap" }}>
                                {data.justification}
                            </Text>
                            <Text fz="xs" c="dimmed" mt="md">
                                Advisor: {data.advisor.fullName}
                            </Text>
                        </Field>
                    </Box>
                </Group>

                <Divider my="lg" w="calc(50% - 1.5rem)" />

                <Text fz="md" fw={600} mb="md">
                    History
                </Text>
                <Timeline active={pending ? 0 : 1} bulletSize={26} lineWidth={2}>
                    <Timeline.Item bullet={<IconSend size={14} />} title="Requested">
                        <Text fz="xs" c="dimmed">
                            By {data.advisor.fullName} · {formatDateTime(data.createdAt)}
                        </Text>
                    </Timeline.Item>
                    {data.status === "withdrawn" ? (
                        <Timeline.Item bullet={<IconArrowBackUp size={14} />} title="Withdrawn">
                            <Text fz="xs" c="dimmed">
                                By {data.advisor.fullName} · {formatDateTime(data.withdrawnAt)}
                            </Text>
                        </Timeline.Item>
                    ) : data.status === "approved" || data.status === "rejected" ? (
                        <Timeline.Item
                            color={data.status === "approved" ? "green" : "red"}
                            bullet={data.status === "approved" ? <IconCheck size={14} /> : <IconX size={14} />}
                            title={data.status === "approved" ? "Approved" : "Rejected"}
                        >
                            <Text fz="xs" c="dimmed">
                                By {data.decidedBy?.fullName ?? "the coordinator"} ·{" "}
                                {formatDateTime(data.decidedAt)}
                            </Text>
                            {data.responseNote && (
                                <Text fz="sm" mt={4} style={{ whiteSpace: "pre-wrap" }}>
                                    {data.responseNote}
                                </Text>
                            )}
                        </Timeline.Item>
                    ) : (
                        <Timeline.Item bullet={<IconClock size={14} />} title={statusLabel}>
                            <Text fz="xs" c="dimmed">
                                {coordinator
                                    ? "Approve or reject it with a note for the advisor."
                                    : "You will be notified when the coordinator decides."}
                            </Text>
                        </Timeline.Item>
                    )}
                </Timeline>
            </Paper>

            <Modal
                opened={decision !== null}
                onClose={() => setDecision(null)}
                title={`${decision === "approved" ? "Approve" : "Reject"} this exit-exam request?`}
            >
                <Stack>
                    <Text fz="sm">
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

            <Modal
                opened={withdrawing}
                onClose={() => setWithdrawing(false)}
                title="Withdraw this exit-exam request?"
                size="sm"
            >
                <Stack>
                    <Text fz="sm">
                        The coordinator will no longer have to decide it, and{" "}
                        {data.course.courseCode} goes back to being placed in a term. You can make
                        a new request later if it is needed.
                    </Text>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setWithdrawing(false)}>
                            Keep request
                        </Button>
                        <Button color="red" loading={busy} onClick={() => void withdraw()}>
                            Withdraw request
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
