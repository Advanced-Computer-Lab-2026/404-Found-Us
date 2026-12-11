import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
    Paper,
    ActionIcon,
    Alert,
    Badge,
    Button,
    Group,
    Modal,
    Select,
    Stack,
    Text,
    Textarea,
    Tooltip,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconCheck,
    IconDownload,
    IconExternalLink,
    IconFileText,
    IconLink,
    IconX,
} from "@tabler/icons-react";
import {
    RATING_MAX,
    getSubmissions,
    listRewardTasks,
    reviewSubmission,
    type ReviewSubmission,
    type EarnTaskType,
    type SubmissionStatus,
    type SurveyQuestion,
} from "../../api/rewards.ts";
import { ApiError } from "../../api/client.ts";
import { useDebouncedValue } from "@mantine/hooks";
import { DataTable } from "../ui/DataTable.tsx";
import { FilterBar } from "../ui/FilterBar.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { PersonCell } from "../ui/PersonCell.tsx";
import { errorMessage } from "../../utils/errors.ts";
import { showError, showSuccess } from "../../utils/feedback.ts";
import { formatDate, formatDateTime, formatRelative, formatTime } from "../../utils/format.ts";
import "./rewards.css";

const PAGE_SIZE = 10;

const STATUS_FILTERS: { value: SubmissionStatus; label: string }[] = [
    { value: "pending", label: "Needs review" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
];

const TYPE_FILTERS: { value: EarnTaskType; label: string }[] = [
    { value: "survey", label: "Survey" },
    { value: "ai_log", label: "AI log" },
];

/** Small uppercase label over a part of the record, as in the financial record details. */
function PartLabel({ children, right }: { children: string; right?: ReactNode }) {
    return (
        <Group justify="space-between" mb={6} wrap="nowrap">
            <Text fz="xs" c="dimmed" fw={600} tt="uppercase">
                {children}
            </Text>
            {right}
        </Group>
    );
}

/** "ai-log-64-07784.txt", or without the ID when there is none. */
function logFileName(submission: ReviewSubmission): string {
    const id = submission.student?.studentId;
    return id ? `ai-log-${id}.txt` : "ai-log.txt";
}

function downloadLog(text: string, fileName: string) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
}

/** A file or link the student attached, shown as a row you open. */
function Attachment({
    icon,
    name,
    detail,
    actions,
}: {
    icon: ReactNode;
    name: string;
    detail: string;
    actions: ReactNode;
}) {
    return (
        <div className="reward-attachment">
            <span className="reward-attachment-icon" aria-hidden="true">
                {icon}
            </span>
            <div className="reward-attachment-text">
                <Text fz="sm" fw={600} truncate>
                    {name}
                </Text>
                <Text fz="xs" c="dimmed" truncate>
                    {detail}
                </Text>
            </div>
            <Group gap={6} wrap="nowrap">
                {actions}
            </Group>
        </div>
    );
}

/**
 * One submission in full, with Approve / Reject while it is pending. Laid out
 * like the financial record details: a centred card, a grey header with the
 * task and status, then the person, the facts as tiles and the attachments.
 */
function SubmissionModal({
    submission,
    questions,
    onClose,
    onReviewed,
}: {
    submission: ReviewSubmission;
    /** Survey questions by id, to show each answer under its question. */
    questions: Map<string, SurveyQuestion>;
    onClose: () => void;
    onReviewed: () => void;
}) {
    const [note, setNote] = useState("");
    const [deciding, setDeciding] = useState<"approve" | "reject" | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function decide(decision: "approve" | "reject") {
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

    const isLog = submission.task?.type === "ai_log" || Boolean(submission.logText);

    return (
        <Modal
            opened
            onClose={onClose}
            withCloseButton={false}
            padding={0}
            size={640}
            radius="lg"
            centered
            aria-label="Reward submission"
        >
            <div className="reward-hero">
                <div className="reward-hero-text">
                    <Text fz="xs" c="dimmed">
                        {isLog ? "AI log" : "Survey"} · Sponsor rewards
                    </Text>
                    <Text className="reward-hero-title" lineClamp={2}>
                        {submission.task?.title ?? "Deleted task"}
                    </Text>
                </div>
                <StatusBadge
                    status={submission.status}
                    label={submission.status === "pending" ? "Waiting for review" : undefined}
                />
                <ActionIcon variant="subtle" color="gray" aria-label="Close" onClick={onClose}>
                    <IconX size={18} />
                </ActionIcon>
            </div>

            <Stack gap={20} p={20}>
                <PersonCell
                    name={submission.student?.fullName ?? "Unavailable student"}
                    detail={submission.student?.studentId ?? undefined}
                />

                <dl className="reward-tiles">
                    <div>
                        <dt>Points</dt>
                        <dd>
                            {submission.status === "approved"
                                ? `+${submission.pointsAwarded}`
                                : (submission.task?.points ?? "—")}
                        </dd>
                        <Text fz="xs" c="dimmed">
                            {submission.status === "approved"
                                ? "Awarded"
                                : submission.status === "pending"
                                  ? "If approved"
                                  : "Not awarded"}
                        </Text>
                    </div>
                    <div>
                        <dt>Submitted</dt>
                        <dd>{formatDate(submission.submittedAt)}</dd>
                        <Text fz="xs" c="dimmed">
                            {formatTime(submission.submittedAt)}
                        </Text>
                    </div>
                    {submission.attempt > 1 && (
                        <div>
                            <dt>Attempt</dt>
                            <dd>{submission.attempt}</dd>
                            <Text fz="xs" c="dimmed">
                                Sent again after a rejection
                            </Text>
                        </div>
                    )}
                </dl>

                {isLog ? (
                    <div>
                        <PartLabel>AI log</PartLabel>
                        <Stack gap={8}>
                            {submission.logText && (
                                <Attachment
                                    icon={<IconFileText size={20} stroke={1.6} />}
                                    name={logFileName(submission)}
                                    detail={`Text file · ${submission.logText.length.toLocaleString()} characters`}
                                    actions={
                                        <Tooltip label="Download">
                                            <ActionIcon
                                                variant="subtle"
                                                color="gray"
                                                size="lg"
                                                aria-label="Download log"
                                                onClick={() =>
                                                    downloadLog(
                                                        submission.logText!,
                                                        logFileName(submission),
                                                    )
                                                }
                                            >
                                                <IconDownload size={18} />
                                            </ActionIcon>
                                        </Tooltip>
                                    }
                                />
                            )}
                            {submission.logUrl && (
                                <Attachment
                                    icon={<IconLink size={20} stroke={1.6} />}
                                    name="Shared conversation"
                                    detail={new URL(submission.logUrl).host}
                                    actions={
                                        // The server only accepts http(s) links, so this cannot run script.
                                        <Tooltip label="Open link">
                                            <ActionIcon
                                                variant="subtle"
                                                color="gray"
                                                size="lg"
                                                component="a"
                                                href={submission.logUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                aria-label="Open the shared conversation"
                                            >
                                                <IconExternalLink size={18} />
                                            </ActionIcon>
                                        </Tooltip>
                                    }
                                />
                            )}
                            {!submission.logText && !submission.logUrl && (
                                <Text fz="sm" c="dimmed">
                                    No log was attached.
                                </Text>
                            )}
                        </Stack>
                    </div>
                ) : submission.task?.formId ? (
                    <Button
                        component="a"
                        href={`/forms/${submission.task.formId}/results`}
                        variant="default"
                    >
                        View form responses
                    </Button>
                ) : (
                    <div>
                        <PartLabel>Answers</PartLabel>
                        <dl className="reward-answers">
                            {submission.answers.map((answer, index) => {
                                const question = questions.get(answer.questionId);
                                return (
                                    <div key={answer.questionId}>
                                        <dt>
                                            {index + 1}. {question?.prompt ?? "Question"}
                                        </dt>
                                        <dd>
                                            {question?.kind === "rating"
                                                ? `${answer.value} / ${RATING_MAX}`
                                                : String(answer.value)}
                                        </dd>
                                    </div>
                                );
                            })}
                        </dl>
                    </div>
                )}

                {submission.reviewNote && (
                    <div>
                        <PartLabel>Review note</PartLabel>
                        <Text fz="sm" style={{ whiteSpace: "pre-wrap" }}>
                            {submission.reviewNote}
                        </Text>
                    </div>
                )}

                {submission.status === "pending" && (
                    <Stack gap="sm">
                        <Textarea
                            label="Note to the student"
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
                        {/* No Cancel: the ✕ in the header closes it. */}
                        <Group justify="flex-end">
                            <Button
                                color="red"
                                variant="light"
                                leftSection={<IconX size={16} />}
                                loading={deciding === "reject"}
                                disabled={deciding !== null}
                                onClick={() => void decide("reject")}
                            >
                                Reject
                            </Button>
                            <Button
                                color="green"
                                leftSection={<IconCheck size={16} />}
                                loading={deciding === "approve"}
                                disabled={deciding !== null}
                                onClick={() => void decide("approve")}
                            >
                                Approve
                            </Button>
                        </Group>
                    </Stack>
                )}
            </Stack>
        </Modal>
    );
}

/** Submissions by status; pending (the review queue) first, oldest first. */
export function ReviewTab({ onPendingCount }: { onPendingCount?: (count: number) => void }) {
    // null = every status. The queue opens on what needs review.
    const [status, setStatus] = useState<SubmissionStatus | null>("pending");
    const [type, setType] = useState<EarnTaskType | null>(null);
    const [search, setSearch] = useState("");
    const [debouncedSearch] = useDebouncedValue(search, 250);
    const [page, setPage] = useState(1);
    const [rows, setRows] = useState<ReviewSubmission[] | null>(null);
    const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
    const [questions, setQuestions] = useState<Map<string, SurveyQuestion>>(new Map());
    const [error, setError] = useState<string | null>(null);
    const [selected, setSelected] = useState<ReviewSubmission | null>(null);
    const [modalKey, setModalKey] = useState(0);
    // Bumped after a decision or by Retry to load again.
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let cancelled = false;
        getSubmissions(status ?? "all", page, PAGE_SIZE, {
            type: type ?? undefined,
            search: debouncedSearch,
        })
            .then((result) => {
                if (cancelled) return;
                setRows(result.submissions);
                setPagination(result.pagination);
                setError(null);
                // Only the unfiltered queue gives the tab badge its count.
                if (status === "pending" && !type && !debouncedSearch.trim()) {
                    onPendingCount?.(result.pagination.total);
                }
                // The server may clamp an out-of-range page (after the last row was reviewed).
                if (result.pagination.page !== page) setPage(result.pagination.page);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [status, type, debouncedSearch, page, reload, onPendingCount]);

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
                width: "22%",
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
                width: "32%",
                render: (row: ReviewSubmission) => (
                    <div>
                        <Text fz="sm">{row.task?.title ?? "Deleted task"}</Text>
                        {row.attempt > 1 && (
                            <Text fz="xs" c="dimmed">
                                Attempt {row.attempt}
                            </Text>
                        )}
                    </div>
                ),
            },
            {
                key: "type",
                header: "Type",
                width: "12%",
                render: (row: ReviewSubmission) =>
                    row.task ? (
                        <Badge
                            variant="light"
                            color={row.task.type === "survey" ? "brand" : "grape"}
                        >
                            {row.task.type === "survey" ? "Survey" : "AI log"}
                        </Badge>
                    ) : (
                        "—"
                    ),
            },
            {
                key: "points",
                header: "Points",
                width: "10%",
                nowrap: true,
                render: (row: ReviewSubmission) =>
                    row.status === "approved" ? `+${row.pointsAwarded}` : (row.task?.points ?? "—"),
            },
            {
                key: "submitted",
                header: "Submitted",
                width: "12%",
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
                width: "12%",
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
        <Paper p={20}>
            {/* Same gap between the filters and the table as the other list pages. */}
            <Stack gap="md">
                <FilterBar
                    search={search}
                    onSearch={(value) => {
                        setSearch(value);
                        setPage(1);
                    }}
                    searchPlaceholder="Search by student, ID or task"
                    active={status !== "pending" || type !== null || search !== ""}
                    onClear={() => {
                        setStatus("pending");
                        setType(null);
                        setSearch("");
                        setPage(1);
                        setRows(null);
                    }}
                >
                    <Select
                        label="Status"
                        placeholder="All statuses"
                        clearable
                        value={status}
                        data={STATUS_FILTERS}
                        onChange={(value) => {
                            setStatus(value as SubmissionStatus | null);
                            setPage(1);
                            setRows(null);
                        }}
                    />
                    <Select
                        label="Type"
                        placeholder="All types"
                        clearable
                        value={type}
                        data={TYPE_FILTERS}
                        onChange={(value) => {
                            setType(value as EarnTaskType | null);
                            setPage(1);
                            setRows(null);
                        }}
                    />
                </FilterBar>
                <DataTable<ReviewSubmission>
                    rows={rows}
                    rowKey={(row) => row.id}
                    error={error}
                    onRetry={retry}
                    noun="submission"
                    minWidth={720}
                    onRowClick={(row) => {
                        setModalKey((count) => count + 1);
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
                        status === "pending" && !type && !debouncedSearch.trim()
                            ? {
                                  title: "Nothing to review",
                                  text: "AI logs students send will wait here for your decision.",
                              }
                            : { title: "No submissions match", text: "Try other filters." }
                    }
                    columns={columns}
                />
            </Stack>

            {selected && (
                <SubmissionModal
                    key={modalKey}
                    submission={selected}
                    questions={questions}
                    onClose={() => setSelected(null)}
                    onReviewed={() => setReload((count) => count + 1)}
                />
            )}
        </Paper>
    );
}
