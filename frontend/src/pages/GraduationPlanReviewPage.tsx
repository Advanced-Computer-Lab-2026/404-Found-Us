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
import { IconArrowLeft, IconCheck, IconX } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import {
    decideGraduationPlan,
    getGraduationPlanDetail,
    type GraduationPlanDetail,
} from "../api/graduationPlans.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";

function errorMessage(error: unknown) {
    return error instanceof ApiError ? error.message : "Could not load this graduation plan.";
}

function formatDate(value: string | null) {
    return value ? new Date(value).toLocaleString() : "Not submitted";
}

const SEASON_ORDER = { Winter: 0, Spring: 1, Summer: 2 } as const;

export function GraduationPlanReviewPage() {
    const { planId = "" } = useParams();
    const { user } = useAuth();
    const coordinator = user?.role === "Coordinator";
    const navigate = useNavigate();
    const location = useLocation();
    const state = location.state as { returnTo?: string } | null;
    const returnTo = state?.returnTo?.startsWith("/graduation-plans")
        ? state.returnTo
        : "/graduation-plans";

    const [data, setData] = useState<GraduationPlanDetail | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [decision, setDecision] = useState<"accepted" | "rejected" | null>(null);
    const [note, setNote] = useState("");

    useEffect(() => {
        let cancelled = false;
        getGraduationPlanDetail(planId)
            .then((response) => {
                if (!cancelled) setData(response);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [planId]);

    async function submitDecision() {
        if (!decision) return;
        setBusy(true);
        setError(null);
        try {
            await decideGraduationPlan(planId, decision, note);
            navigate(returnTo, {
                replace: true,
                state: {
                    notice:
                        decision === "accepted"
                            ? "Graduation plan accepted."
                            : "Plan returned to its Advisor as a private draft.",
                },
            });
        } catch (err) {
            setError(errorMessage(err));
            setDecision(null);
        } finally {
            setBusy(false);
        }
    }

    if (loading) {
        return (
            <Center py={80}>
                <Loader color="brand" />
            </Center>
        );
    }
    if (error && !data) {
        return (
            <Stack>
                <Button
                    variant="subtle"
                    leftSection={<IconArrowLeft size={17} />}
                    onClick={() => navigate(returnTo)}
                >
                    Back to graduation plans
                </Button>
                <Alert color="red">{error}</Alert>
            </Stack>
        );
    }
    if (!data) return null;

    return (
        <Stack gap={20}>
            <Box>
                <Button
                    variant="subtle"
                    leftSection={<IconArrowLeft size={17} />}
                    onClick={() => navigate(returnTo)}
                    styles={{ root: { paddingLeft: 0 } }}
                >
                    Back to graduation plans
                </Button>
            </Box>
            <AppHeader
                title={`${data.student.fullName}'s graduation plan`}
                subtitle={`${data.student.studentId} · ${data.student.major} · submitted by ${data.advisor.fullName}`}
            />
            {error && (
                <Alert color="red" withCloseButton onClose={() => setError(null)}>
                    {error}
                </Alert>
            )}

            <Paper radius="xl" p="lg" withBorder>
                <Group justify="space-between" align="flex-start" wrap="wrap">
                    <SimpleGrid cols={{ base: 2, md: 4 }} spacing="xl">
                        <Box>
                            <Text fz={12} c="dimmed">
                                Status
                            </Text>
                            <Badge mt={4} color={data.status === "accepted" ? "green" : "blue"}>
                                {data.status === "submitted" ? "Awaiting decision" : data.status}
                            </Badge>
                        </Box>
                        <Box>
                            <Text fz={12} c="dimmed">
                                Submission
                            </Text>
                            <Text fw={600}>#{data.submissionCount}</Text>
                        </Box>
                        <Box>
                            <Text fz={12} c="dimmed">
                                Submitted
                            </Text>
                            <Text fw={600}>{formatDate(data.submittedAt)}</Text>
                        </Box>
                        <Box>
                            <Text fz={12} c="dimmed">
                                Advisor email
                            </Text>
                            <Text fw={600}>{data.advisor.email}</Text>
                        </Box>
                    </SimpleGrid>
                    {coordinator && data.status === "submitted" && (
                        <Group>
                            <Button
                                color="red"
                                variant="light"
                                leftSection={<IconX size={17} />}
                                onClick={() => setDecision("rejected")}
                            >
                                Reject plan
                            </Button>
                            <Button
                                color="green"
                                leftSection={<IconCheck size={17} />}
                                onClick={() => setDecision("accepted")}
                            >
                                Accept plan
                            </Button>
                        </Group>
                    )}
                </Group>
            </Paper>

            <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
                {[...data.plan.terms]
                    .sort((a, b) => SEASON_ORDER[a.season] - SEASON_ORDER[b.season])
                    .map((term) => (
                        <Paper key={term.key} radius="xl" p="lg" withBorder>
                            <Group justify="space-between" align="flex-start">
                                <Box>
                                    <Text fw={700} fz={18}>
                                        {term.season}
                                    </Text>
                                    <Text fz={13} c="dimmed">
                                        {term.academicYear} · Semester{" "}
                                        {term.season === "Summer" ? 11 : term.semester}
                                    </Text>
                                </Box>
                                <Badge variant="light">
                                    {term.totalCredits}/{term.creditLimit} h
                                </Badge>
                            </Group>
                            <Stack gap={8} mt="md">
                                {term.courses.length === 0 && (
                                    <Text c="dimmed" fz={14}>
                                        No courses
                                    </Text>
                                )}
                                {term.courses.map((course) => (
                                    <Box
                                        key={course.courseCode}
                                        p="sm"
                                        bg="gray.0"
                                        style={{ borderRadius: 10 }}
                                    >
                                        <Group justify="space-between" wrap="nowrap">
                                            <Text fw={600}>{course.courseCode}</Text>
                                            <Badge size="xs" color={course.fixed ? "gray" : "red"}>
                                                {course.fixed ? "Regular" : "Repeated"}
                                            </Badge>
                                        </Group>
                                        <Text fz={13} c="dimmed">
                                            {course.courseName} · {course.creditHours} h
                                        </Text>
                                    </Box>
                                ))}
                            </Stack>
                        </Paper>
                    ))}
            </SimpleGrid>

            {data.plan.exitExam && (
                <Alert color="green" title="Approved exit-exam representation">
                    <Text fw={600}>
                        {data.plan.exitExam.course.courseCode} ·{" "}
                        {data.plan.exitExam.course.courseName}
                    </Text>
                    <Text fz={14}>Coordinator note: {data.plan.exitExam.responseNote}</Text>
                </Alert>
            )}

            {data.reviewHistory.length > 0 && (
                <Paper radius="xl" p="lg" withBorder>
                    <Text fw={700} fz={18} mb="md">
                        Review history
                    </Text>
                    <Stack gap="sm">
                        {[...data.reviewHistory].reverse().map((review, index) => (
                            <Box
                                key={`${review.decidedAt}-${index}`}
                                p="sm"
                                bg="gray.0"
                                style={{ borderRadius: 10 }}
                            >
                                <Group justify="space-between">
                                    <Badge color={review.decision === "accepted" ? "green" : "red"}>
                                        {review.decision} · submission #{review.submissionNumber}
                                    </Badge>
                                    <Text fz={12} c="dimmed">
                                        {formatDate(review.decidedAt)}
                                    </Text>
                                </Group>
                                <Text fz={14} mt={6}>
                                    {review.responseNote}
                                </Text>
                            </Box>
                        ))}
                    </Stack>
                </Paper>
            )}

            <Modal
                opened={decision !== null}
                onClose={() => setDecision(null)}
                title={
                    decision === "accepted"
                        ? "Accept this graduation plan?"
                        : "Return this plan for correction?"
                }
                centered
                radius="lg"
            >
                <Stack>
                    <Text fz={14}>
                        {decision === "accepted"
                            ? "Acceptance confirms the student can complete the remaining requirements within one year."
                            : "Rejection makes the plan a private, editable draft visible only to its creating Advisor."}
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
                            color={decision === "accepted" ? "green" : "red"}
                            loading={busy}
                            disabled={note.trim().length < 5}
                            onClick={() => void submitDecision()}
                        >
                            Confirm {decision === "accepted" ? "acceptance" : "rejection"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
