import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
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
    decideGraduationPlan,
    getGraduationPlanDetail,
    type GraduationPlanDetail,
} from "../api/graduationPlans.ts";
import {
    ErrorState,
    Field,
    LoadingState,
    PageBack,
    PageStack,
    Panel,
    RecordRow,
} from "../components/ui/index.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { statusColor, statusLabel } from "../components/ui/status.ts";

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
            <PageStack>
                <LoadingState label="Loading graduation plan…" />
            </PageStack>
        );
    }
    if (error && !data) {
        return (
            <PageStack>
                <PageBack to={returnTo} label="Back" />
                <ErrorState message={error} />
            </PageStack>
        );
    }
    if (!data) return null;

    return (
        <PageStack>
            <PageBack to={returnTo} label="Back" />

            {error && (
                <Alert color="red" withCloseButton onClose={() => setError(null)}>
                    {error}
                </Alert>
            )}

            <Panel
                title={`${data.student.fullName}'s graduation plan`}
                description={`${data.student.studentId} · ${data.student.major} · submitted by ${data.advisor.fullName}`}
            >
                <SimpleGrid cols={{ base: 2, md: 4 }} spacing="lg">
                    <Field label="Status">
                        <Badge color={statusColor(data.status)} variant="light">
                            {data.status === "submitted"
                                ? "Awaiting decision"
                                : statusLabel(data.status)}
                        </Badge>
                    </Field>
                    <Field label="Submission">#{data.submissionCount}</Field>
                    <Field label="Submitted">{formatDate(data.submittedAt)}</Field>
                    <Field label="Advisor email">{data.advisor.email}</Field>
                </SimpleGrid>
            </Panel>

            <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
                {[...data.plan.terms]
                    .sort((a, b) => SEASON_ORDER[a.season] - SEASON_ORDER[b.season])
                    .map((term) => (
                        <Panel
                            key={term.key}
                            title={term.season}
                            description={`${term.academicYear} · Semester ${term.season === "Summer" ? 11 : term.semester}`}
                            actions={
                                <Badge variant="light">
                                    {term.totalCredits}/{term.creditLimit} h
                                </Badge>
                            }
                        >
                            <Stack gap={8}>
                                {term.courses.length === 0 && (
                                    <Text c="dimmed" fz={14}>
                                        No courses
                                    </Text>
                                )}
                                {term.courses.map((course) => (
                                    <RecordRow key={course.courseCode}>
                                        <Group justify="space-between" wrap="nowrap">
                                            <Text fw={600}>{course.courseCode}</Text>
                                            <Badge
                                                size="xs"
                                                variant="light"
                                                color={course.fixed ? "gray" : "red"}
                                            >
                                                {course.fixed ? "Regular" : "Repeated"}
                                            </Badge>
                                        </Group>
                                        <Text fz={13} c="dimmed">
                                            {course.courseName} · {course.creditHours} h
                                        </Text>
                                    </RecordRow>
                                ))}
                            </Stack>
                        </Panel>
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
                <Panel title="Review history">
                    <Stack gap="sm">
                        {[...data.reviewHistory].reverse().map((review, index) => (
                            <RecordRow key={`${review.decidedAt}-${index}`}>
                                <Group justify="space-between">
                                    <Badge
                                        variant="light"
                                        color={review.decision === "accepted" ? "green" : "red"}
                                    >
                                        {review.decision} · submission #{review.submissionNumber}
                                    </Badge>
                                    <Text fz={12} c="dimmed">
                                        {formatDate(review.decidedAt)}
                                    </Text>
                                </Group>
                                <Text fz={14} mt={6}>
                                    {review.responseNote}
                                </Text>
                            </RecordRow>
                        ))}
                    </Stack>
                </Panel>
            )}

            {coordinator && data.status === "submitted" && (
                <Panel title="Decision">
                    <Group justify="flex-end">
                        <Button
                            color="red"
                            variant="light"
                            leftSection={<IconX size={17} />}
                            onClick={() => setDecision("rejected")}
                        >
                            Reject plan
                        </Button>
                        <Button
                            color="brand"
                            leftSection={<IconCheck size={17} />}
                            onClick={() => setDecision("accepted")}
                        >
                            Accept plan
                        </Button>
                    </Group>
                </Panel>
            )}

            <Modal
                opened={decision !== null}
                onClose={() => setDecision(null)}
                title={
                    decision === "accepted"
                        ? "Accept this graduation plan?"
                        : "Return this plan for correction?"
                }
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
                            color={decision === "accepted" ? "brand" : "red"}
                            loading={busy}
                            disabled={note.trim().length < 5}
                            onClick={() => void submitDecision()}
                        >
                            Confirm {decision === "accepted" ? "acceptance" : "rejection"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </PageStack>
    );
}
