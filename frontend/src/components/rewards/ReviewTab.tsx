import { useEffect, useMemo, useState } from "react";
import {
    ActionIcon,
    Alert,
    Anchor,
    Badge,
    Button,
    CopyButton,
    Drawer,
    Group,
    Paper,
    ScrollArea,
    SegmentedControl,
    Stack,
    Text,
    Textarea,
    Tooltip,
} from "@mantine/core";
import { IconAlertCircle, IconCheck, IconCopy, IconExternalLink } from "@tabler/icons-react";
import {
    RATING_MAX,
    getSubmissions,
    listRewardTasks,
    reviewSubmission,
    type ReviewSubmission,
    type SubmissionStatus,
    type SurveyQuestion,
} from "../../api/rewards.ts";
import { ApiError } from "../../api/client.ts";
import { DataTable } from "../ui/DataTable.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { Panel } from "../ui/index.tsx";
import { DetailField, DetailGrid } from "../ui/RecordDetails.tsx";
import { errorMessage } from "../../utils/errors.ts";
import { showError, showSuccess } from "../../utils/feedback.ts";
import { formatDateTime, formatRelative } from "../../utils/format.ts";

const PAGE_SIZE = 10;

const STATUS_FILTERS: { value: SubmissionStatus; label: string }[] = [
    { value: "pending", label: "Waiting for review" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
];

/** One submission in full, with Approve / Reject while it is pending. */
function SubmissionDrawer({
    submission,
    questions,
    onClose,
    onReviewed,
}: {
    submission: ReviewSubmission | null;
    /** Survey questions by id, to show each answer under its question. */
    questions: Map<string, SurveyQuestion>;
    onClose: () => void;
    onReviewed: () => void;
}) {
    const [note, setNote] = useState("");
    const [deciding, setDeciding] = useState<"approve" | "reject" | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function decide(decision: "approve" | "reject") {
        if (!submission) return;
        setDeciding(decision);
        setError(null);
        try {
            await reviewSubmission(submission.id, decision, note.trim() || undefined);
            showSuccess(
                decision === "approve" ? "Submission approved" : "Submission rejected",
                decision === "approve"
                    ? `${submission.student?.fullName ?? "The student"} received ${submission.task?.points ?? 0} points.`
                    : "No points were awarded.",
            );
            onReviewed();
            onClose();
        } catch (err) {
            // 409: someone else decided first; refresh so the list is right.
            if (err instanceof ApiError && err.status === 409) {
                showError("Already reviewed", err.message);
                onReviewed();
                onClose();
                return;
            }
            setError(errorMessage(err));
        } finally {
            setDeciding(null);
        }
    }

    const isLog = submission?.task?.type === "ai_log" || Boolean(submission?.logText);

    return (
        <Drawer
            opened={submission !== null}
            onClose={onClose}
            position="right"
            size="xl"
            title={submission?.task?.title ?? "Submission"}
        >
            {submission && (
                <Stack gap="lg">
                    <DetailGrid>
                        <DetailField label="Student">
                            {submission.student?.fullName ?? "Unknown student"}
                            {submission.student?.studentId && (
                                <Text span c="dimmed" fz="sm">
                                    {" "}
                                    · {submission.student.studentId}
                                </Text>
                            )}
                        </DetailField>
                        <DetailField label="Submitted">
                            {formatDateTime(submission.submittedAt)}
                            {submission.attempt > 1 && (
                                <Text span c="dimmed" fz="sm">
                                    {" "}
                                    · attempt {submission.attempt}, sent again after a rejection
                                </Text>
                            )}
                        </DetailField>
                        <DetailField label="Points">
                            {submission.status === "approved"
                                ? `${submission.pointsAwarded} awarded`
                                : `${submission.task?.points ?? "—"} if approved`}
                        </DetailField>
                        <DetailField label="Status">
                            <StatusBadge status={submission.status} />
                        </DetailField>
                    </DetailGrid>

                    {isLog ? (
                        <Stack gap="xs">
                            <Group justify="space-between">
                                <Text fz="sm" fw={600}>
                                    AI log
                                </Text>
                                {submission.logText && (
                                    <CopyButton value={submission.logText}>
                                        {({ copied, copy }) => (
                                            <Tooltip label={copied ? "Copied" : "Copy log"}>
                                                <ActionIcon
                                                    variant="subtle"
                                                    aria-label="Copy log"
                                                    onClick={copy}
                                                >
                                                    {copied ? (
                                                        <IconCheck size={16} />
                                                    ) : (
                                                        <IconCopy size={16} />
                                                    )}
                                                </ActionIcon>
                                            </Tooltip>
                                        )}
                                    </CopyButton>
                                )}
                            </Group>
                            <Paper withBorder radius="md" p={0}>
                                <ScrollArea.Autosize mah={420} p="sm">
                                    <Text
                                        component="pre"
                                        fz={12}
                                        ff="monospace"
                                        m={0}
                                        style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}
                                    >
                                        {submission.logText ?? "No log text."}
                                    </Text>
                                </ScrollArea.Autosize>
                            </Paper>
                            <Text fz="xs" c="dimmed">
                                {(submission.logText?.length ?? 0).toLocaleString()} characters
                            </Text>
                            {submission.logUrl && (
                                // The server only accepts http(s) links, so this cannot run script.
                                <Anchor
                                    href={submission.logUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    fz="sm"
                                >
                                    <Group gap={4} wrap="nowrap" component="span">
                                        Open shared conversation
                                        <IconExternalLink size={14} />
                                    </Group>
                                </Anchor>
                            )}
                        </Stack>
                    ) : (
                        <Stack gap="xs">
                            <Text fz="sm" fw={600}>
                                Answers
                            </Text>
                            {submission.answers.map((answer, index) => {
                                const question = questions.get(answer.questionId);
                                return (
                                    <Paper key={answer.questionId} withBorder radius="md" p="sm">
                                        <Text fz="xs" c="dimmed">
                                            {index + 1}. {question?.prompt ?? "Question"}
                                        </Text>
                                        <Text fz="sm" fw={500} style={{ whiteSpace: "pre-wrap" }}>
                                            {question?.kind === "rating"
                                                ? `${answer.value} / ${RATING_MAX}`
                                                : String(answer.value)}
                                        </Text>
                                    </Paper>
                                );
                            })}
                        </Stack>
                    )}

                    {submission.reviewNote && (
                        <DetailField label="Review note">{submission.reviewNote}</DetailField>
                    )}

                    {submission.status === "pending" && (
                        <Stack gap="sm">
                            <Textarea
                                label="Note to the student (optional)"
                                description="Shown to the student, e.g. why a log was not approved."
                                autosize
                                minRows={2}
                                maxLength={1000}
                                value={note}
                                onChange={(event) => setNote(event.currentTarget.value)}
                            />
                            {error && (
                                <Alert color="red" icon={<IconAlertCircle size={18} />}>
                                    {error}
                                </Alert>
                            )}
                            <Group justify="flex-end">
                                <Button
                                    color="red"
                                    variant="light"
                                    loading={deciding === "reject"}
                                    disabled={deciding !== null}
                                    onClick={() => void decide("reject")}
                                >
                                    Reject
                                </Button>
                                <Button
                                    color="green"
                                    loading={deciding === "approve"}
                                    disabled={deciding !== null}
                                    onClick={() => void decide("approve")}
                                >
                                    Approve · +{submission.task?.points ?? 0} pts
                                </Button>
                            </Group>
                        </Stack>
                    )}
                </Stack>
            )}
        </Drawer>
    );
}

/** Submissions by status; pending (the review queue) first, oldest first. */
export function ReviewTab({ onPendingCount }: { onPendingCount?: (count: number) => void }) {
    const [status, setStatus] = useState<SubmissionStatus>("pending");
    const [page, setPage] = useState(1);
    const [rows, setRows] = useState<ReviewSubmission[] | null>(null);
    const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
    const [questions, setQuestions] = useState<Map<string, SurveyQuestion>>(new Map());
    const [error, setError] = useState<string | null>(null);
    const [selected, setSelected] = useState<ReviewSubmission | null>(null);
    const [drawerKey, setDrawerKey] = useState(0);
    // Bumped after a decision or by Retry to load again.
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let cancelled = false;
        getSubmissions(status, page, PAGE_SIZE)
            .then((result) => {
                if (cancelled) return;
                setRows(result.submissions);
                setPagination(result.pagination);
                setError(null);
                if (status === "pending") onPendingCount?.(result.pagination.total);
                // The server may clamp an out-of-range page (after the last row was reviewed).
                if (result.pagination.page !== page) setPage(result.pagination.page);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [status, page, reload, onPendingCount]);

    // Survey answers only carry question ids; the task list has the prompts.
    useEffect(() => {
        let cancelled = false;
        listRewardTasks()
            .then((tasks) => {
                if (cancelled) return;
                setQuestions(
                    new Map(
                        tasks.flatMap((task) =>
                            task.questions.map((question) => [question.id, question] as const),
                        ),
                    ),
                );
            })
            .catch(() => {
                // Answers still show, just without their question text.
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const columns = useMemo(
        () => [
            {
                key: "student",
                header: "Student",
                align: "left" as const,
                render: (row: ReviewSubmission) => (
                    <div>
                        <Text fz="sm" fw={600}>
                            {row.student?.fullName ?? "Unknown student"}
                        </Text>
                        <Text fz="xs" c="dimmed">
                            {row.student?.studentId ?? "—"}
                        </Text>
                    </div>
                ),
            },
            {
                key: "task",
                header: "Task",
                align: "left" as const,
                render: (row: ReviewSubmission) => (
                    <Group gap={8} wrap="nowrap">
                        <Text fz="sm" lineClamp={1}>
                            {row.task?.title ?? "Deleted task"}
                        </Text>
                        {row.task && (
                            <Badge
                                variant="light"
                                color={row.task.type === "survey" ? "brand" : "grape"}
                                style={{ flexShrink: 0 }}
                            >
                                {row.task.type === "survey" ? "Survey" : "AI log"}
                            </Badge>
                        )}
                        {row.attempt > 1 && (
                            <Badge variant="outline" color="orange" style={{ flexShrink: 0 }}>
                                Attempt {row.attempt}
                            </Badge>
                        )}
                    </Group>
                ),
            },
            {
                key: "points",
                header: "Points",
                width: 90,
                nowrap: true,
                render: (row: ReviewSubmission) =>
                    row.status === "approved" ? `+${row.pointsAwarded}` : (row.task?.points ?? "—"),
            },
            {
                key: "submitted",
                header: "Submitted",
                width: 140,
                nowrap: true,
                render: (row: ReviewSubmission) => (
                    <Tooltip label={formatDateTime(row.submittedAt)}>
                        <Text fz="sm">{formatRelative(row.submittedAt)}</Text>
                    </Tooltip>
                ),
            },
            {
                key: "status",
                header: "Status",
                width: 130,
                render: (row: ReviewSubmission) => <StatusBadge status={row.status} />,
            },
        ],
        [],
    );

    function retry() {
        setError(null);
        setRows(null);
        setReload((count) => count + 1);
    }

    return (
        <Panel
            actions={
                <SegmentedControl
                    size="xs"
                    value={status}
                    data={STATUS_FILTERS}
                    onChange={(value) => {
                        setStatus(value as SubmissionStatus);
                        setPage(1);
                        setRows(null);
                    }}
                />
            }
        >
            <DataTable<ReviewSubmission>
                rows={rows}
                rowKey={(row) => row.id}
                error={error}
                onRetry={retry}
                noun="submission"
                minWidth={720}
                onRowClick={(row) => {
                    setDrawerKey((count) => count + 1);
                    setSelected(row);
                }}
                rowLabel={(row) => `Open ${row.student?.fullName ?? "student"}'s submission`}
                pagination={{
                    page,
                    totalPages: pagination.totalPages,
                    total: pagination.total,
                    onChange: setPage,
                }}
                empty={
                    status === "pending"
                        ? {
                              title: "Nothing to review",
                              text: "AI logs students send will wait here for your decision.",
                          }
                        : { title: `No ${status} submissions yet` }
                }
                columns={columns}
            />

            <SubmissionDrawer
                key={drawerKey}
                submission={selected}
                questions={questions}
                onClose={() => setSelected(null)}
                onReviewed={() => setReload((count) => count + 1)}
            />
        </Panel>
    );
}
