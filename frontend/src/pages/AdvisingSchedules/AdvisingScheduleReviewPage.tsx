import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Loader,
    Paper,
    Stack,
    Text,
    ThemeIcon,
    Title,
} from "@mantine/core";
import { IconArrowLeft, IconCircleCheck, IconSend, IconAlertTriangle } from "@tabler/icons-react";
import { AdvisingScheduleWorkflowHeader } from "../../components/AdvisingScheduleWorkflowHeader.tsx";
import {
    getAdvisingScheduleDetails,
    markAdvisingScheduleReadyForReview,
    type AdvisingValidationIssue,
    validateAdvisingSchedule,
} from "../../api/advisingSchedules.ts";
import { getActiveTerm, getTerm } from "../../api/terms.ts";
import { getStudentById, type StudentDetails } from "../../api/students.ts";

function issueTitle(issue: AdvisingValidationIssue) {
    if (issue.code === "MISSING_REQUIRED_SLOT") return "Session still needed";
    return issue.code
        .replaceAll("_", " ")
        .toLowerCase()
        .replace(/^./, (letter) => letter.toUpperCase());
}

export function AdvisingScheduleReviewPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const requestedTermId = params.get("termId");
    const [termId, setTermId] = useState<string | null>(null);
    const [issues, setIssues] = useState<AdvisingValidationIssue[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [markingReady, setMarkingReady] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [workflowContext, setWorkflowContext] = useState<{
        student: StudentDetails;
        termName: string;
    } | null>(null);

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            try {
                if (!studentId) throw new Error("Student ID is missing.");
                const term = requestedTermId
                    ? await getTerm(requestedTermId)
                    : await getActiveTerm();
                if (!term) throw new Error("No active academic term is configured.");
                const [details, student] = await Promise.all([
                    getAdvisingScheduleDetails(studentId, term._id),
                    getStudentById(studentId),
                ]);
                if (!details)
                    throw new Error("No advising draft exists for this student and term.");
                const result = await validateAdvisingSchedule(studentId, term._id);
                if (!cancelled) {
                    setTermId(term._id);
                    setIssues(result.issues);
                    setWorkflowContext({ student, termName: term.name });
                }
            } catch (reason) {
                if (!cancelled)
                    setError(
                        reason instanceof Error ? reason.message : "Unable to validate the draft.",
                    );
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [requestedTermId, studentId]);

    const resolvedTermId = termId ?? requestedTermId;
    const slotsPath = `/advising-students/${encodeURIComponent(studentId ?? "")}/advising-schedule/slots${resolvedTermId ? `?termId=${encodeURIComponent(resolvedTermId)}` : ""}`;
    const studentPath = `/advising-students/${encodeURIComponent(studentId ?? "")}`;
    const blockingIssueCount = issues?.filter((issue) => issue.severity === "blocking").length ?? 0;
    const canSend = issues !== null && blockingIssueCount === 0;
    async function markReadyForStudentReview() {
        if (!studentId || !resolvedTermId || !canSend || markingReady) return;
        setMarkingReady(true);
        setActionError(null);
        try {
            await markAdvisingScheduleReadyForReview(studentId, resolvedTermId);
            navigate(studentPath);
        } catch (reason) {
            setActionError(
                reason instanceof Error
                    ? reason.message
                    : "Unable to mark the schedule ready for student review.",
            );
        } finally {
            setMarkingReady(false);
        }
    }
    return (
        <Stack gap="lg">
            <AdvisingScheduleWorkflowHeader
                studentId={studentId ?? ""}
                studentName={workflowContext?.student.fullName}
                major={workflowContext?.student.major}
                semester={workflowContext?.student.currentSemester}
                termName={workflowContext?.termName}
                step={3}
                backTo={slotsPath}
            />
            {error ? (
                <Alert color="red">{error}</Alert>
            ) : issues === null ? (
                <Group justify="center" py={60}>
                    <Loader />
                </Group>
            ) : (
                <Paper withBorder p="xl" radius="lg">
                    <Stack gap="lg">
                        <Group justify="space-between" align="flex-start">
                            <Group gap="sm" align="center">
                                <ThemeIcon
                                    size={44}
                                    radius="xl"
                                    variant="light"
                                    color={canSend ? "green" : "red"}
                                >
                                    {canSend ? (
                                        <IconCircleCheck size={24} />
                                    ) : (
                                        <IconAlertTriangle size={24} />
                                    )}
                                </ThemeIcon>
                                <Box>
                                    <Title order={3}>
                                        {canSend ? "Schedule ready to send" : "Finish the schedule"}
                                    </Title>
                                    <Text size="sm" c="dimmed" mt={2}>
                                        {canSend
                                            ? "All required sessions have been assigned."
                                            : `${blockingIssueCount} ${blockingIssueCount === 1 ? "required session still needs" : "required sessions still need"} attention.`}
                                    </Text>
                                </Box>
                            </Group>
                            <Badge
                                size="lg"
                                radius="xl"
                                variant="light"
                                color={canSend ? "green" : "red"}
                            >
                                {canSend ? "Ready" : `${blockingIssueCount} to resolve`}
                            </Badge>
                        </Group>

                        {issues.length > 0 && (
                            <Stack gap="sm">
                                {issues.map((issue, index) => {
                                    const color = issue.severity === "blocking" ? "red" : "orange";
                                    return (
                                        <Paper
                                            key={`${issue.code}-${index}`}
                                            withBorder
                                            p="sm"
                                            radius="md"
                                            style={{
                                                borderColor: `var(--mantine-color-${color}-3)`,
                                                background: `var(--mantine-color-${color}-0)`,
                                            }}
                                        >
                                            <Group gap="sm" align="flex-start" wrap="nowrap">
                                                <ThemeIcon
                                                    size={30}
                                                    radius="xl"
                                                    color={color}
                                                    variant="light"
                                                >
                                                    <IconAlertTriangle size={16} />
                                                </ThemeIcon>
                                                <Box style={{ flex: 1, minWidth: 0 }}>
                                                    <Text size="sm" fw={700}>
                                                        {issueTitle(issue)}
                                                    </Text>
                                                    <Text size="sm" mt={2}>
                                                        {issue.message}
                                                    </Text>
                                                </Box>
                                                <Badge color={color} variant="light" size="sm">
                                                    {issue.severity === "blocking"
                                                        ? "Required"
                                                        : "Warning"}
                                                </Badge>
                                            </Group>
                                        </Paper>
                                    );
                                })}
                            </Stack>
                        )}

                        {actionError && <Alert color="red">{actionError}</Alert>}

                        <Group justify="flex-end" mt="xs">
                            {!canSend && (
                                <Button
                                    variant="default"
                                    leftSection={<IconArrowLeft size={16} />}
                                    onClick={() => navigate(slotsPath)}
                                >
                                    Return to slots
                                </Button>
                            )}
                            <Button
                                color="brand"
                                size="md"
                                leftSection={<IconSend size={17} />}
                                disabled={!canSend}
                                loading={markingReady}
                                onClick={() => void markReadyForStudentReview()}
                            >
                                Mark ready for student review
                            </Button>
                        </Group>
                    </Stack>
                </Paper>
            )}
        </Stack>
    );
}
