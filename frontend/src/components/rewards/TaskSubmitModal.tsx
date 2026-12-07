import { useState } from "react";
import {
    Alert,
    Avatar,
    Badge,
    Button,
    ActionIcon,
    FileButton,
    Group,
    Modal,
    Radio,
    Rating,
    Stack,
    Text,
    TextInput,
    Textarea,
    Tooltip,
} from "@mantine/core";
import { IconAlertCircle, IconFileText, IconLink, IconUpload, IconX } from "@tabler/icons-react";
import "./rewards.css";
import {
    RATING_MAX,
    submitRewardTask,
    type MySubmission,
    type StudentRewardTask,
    type SurveyAnswer,
} from "../../api/rewards.ts";
import { errorMessage } from "../../utils/errors.ts";
import { showSuccess } from "../../utils/feedback.ts";

// Limits from the backend's zod schema for a submission.
const MAX_LOG_CHARS = 100_000;
const MAX_ANSWER_CHARS = 2000;

function isHttpUrl(value: string): boolean {
    try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
    } catch {
        return false;
    }
}

/**
 * A student answering a survey or sending an AI log. The parent mounts it with
 * a new key for each task, so the answers always start empty.
 */
export function TaskSubmitModal({
    task,
    onClose,
    onSubmitted,
}: {
    task: StudentRewardTask | null;
    onClose: () => void;
    onSubmitted: (taskId: string, submission: MySubmission, balance: number) => void;
}) {
    const [answers, setAnswers] = useState<Record<string, string | number>>({});
    // The .txt file is read in the browser; its text is what gets sent.
    const [logFile, setLogFile] = useState<{ name: string; text: string } | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);
    const [logUrl, setLogUrl] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!task) return null;
    const isSurvey = task.type === "survey";
    const resending = task.mySubmission?.status === "rejected";

    const unanswered = task.questions.filter((question) => {
        const value = answers[question.id];
        return value === undefined || (typeof value === "string" && value.trim() === "");
    }).length;
    const trimmedUrl = logUrl.trim();
    const urlError = trimmedUrl && !isHttpUrl(trimmedUrl) ? "Use a full http(s) link" : null;

    const blocker = isSurvey
        ? unanswered > 0
            ? `${unanswered} question${unanswered === 1 ? "" : "s"} left to answer`
            : null
        : !logFile && !trimmedUrl
          ? "Attach a .txt file or add a link"
          : urlError;

    async function loadFile(file: File | null) {
        if (!file) return;
        setFileError(null);
        const text = await file.text();
        if (!text.trim()) {
            setFileError(`${file.name} is empty.`);
            return;
        }
        if (text.length > MAX_LOG_CHARS) {
            setFileError(
                `${file.name} is too long (${text.length.toLocaleString()} characters; the limit is ${MAX_LOG_CHARS.toLocaleString()}).`,
            );
            return;
        }
        setLogFile({ name: file.name, text });
    }

    async function submit() {
        if (!task) return;
        setSubmitting(true);
        setError(null);
        try {
            const body = isSurvey
                ? {
                      answers: task.questions.map((question): SurveyAnswer => ({
                          questionId: question.id,
                          value: answers[question.id]!,
                      })),
                  }
                : {
                      ...(logFile ? { logText: logFile.text } : {}),
                      ...(trimmedUrl ? { logUrl: trimmedUrl } : {}),
                  };
            const { submission, balance } = await submitRewardTask(task.id, body);
            showSuccess(
                isSurvey
                    ? `+${submission.pointsAwarded} points`
                    : resending
                      ? "AI log sent again for review"
                      : "AI log sent for review",
                isSurvey
                    ? `Thanks for completing "${task.title}".`
                    : "You'll get the points once an administrator approves it.",
            );
            onSubmitted(task.id, submission, balance);
            onClose();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <Modal opened onClose={onClose} size="lg" title={task.title}>
            <Stack gap="md">
                <Group gap="sm" wrap="nowrap">
                    <Avatar src={task.sponsor?.logoUrl} radius="md" size={36}>
                        {task.sponsor?.name.slice(0, 2).toUpperCase()}
                    </Avatar>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <Text fz="sm" fw={600}>
                            {task.sponsor?.name ?? "Sponsor"}
                        </Text>
                        <Text fz="xs" c="dimmed">
                            {isSurvey
                                ? "Points are added as soon as you submit."
                                : "An administrator reviews your log before points are added."}
                        </Text>
                    </div>
                    <Badge size="lg" variant="light" color="green">
                        +{task.points} pts
                    </Badge>
                </Group>

                {resending && (
                    <Alert
                        color="orange"
                        icon={<IconAlertCircle size={18} />}
                        title="Your last log wasn't approved"
                    >
                        {task.mySubmission?.reviewNote
                            ? `Reviewer's note: ${task.mySubmission.reviewNote}`
                            : "Send an improved log and it will be reviewed again."}
                    </Alert>
                )}

                {task.description && (
                    <Text fz="sm" style={{ whiteSpace: "pre-wrap" }}>
                        {task.description}
                    </Text>
                )}

                {isSurvey ? (
                    <Stack gap="lg">
                        {task.questions.map((question, index) => {
                            const label = `${index + 1}. ${question.prompt}`;
                            const value = answers[question.id];
                            const set = (next: string | number) =>
                                setAnswers((current) => ({ ...current, [question.id]: next }));

                            if (question.kind === "rating") {
                                return (
                                    <Stack key={question.id} gap={6}>
                                        <Text fz="sm" fw={500}>
                                            {label}
                                        </Text>
                                        <Group gap="sm">
                                            <Rating
                                                count={RATING_MAX}
                                                size="lg"
                                                value={typeof value === "number" ? value : 0}
                                                onChange={set}
                                                aria-label={question.prompt}
                                            />
                                            <Text fz="xs" c="dimmed">
                                                {typeof value === "number"
                                                    ? `${value} of ${RATING_MAX}`
                                                    : "Not rated yet"}
                                            </Text>
                                        </Group>
                                    </Stack>
                                );
                            }
                            if (question.kind === "choice") {
                                return (
                                    <Radio.Group
                                        key={question.id}
                                        label={label}
                                        value={typeof value === "string" ? value : null}
                                        onChange={set}
                                    >
                                        <Stack gap={8} mt={8}>
                                            {question.options.map((option) => (
                                                <Radio key={option} value={option} label={option} />
                                            ))}
                                        </Stack>
                                    </Radio.Group>
                                );
                            }
                            return (
                                <Textarea
                                    key={question.id}
                                    label={label}
                                    autosize
                                    minRows={2}
                                    maxLength={MAX_ANSWER_CHARS}
                                    value={typeof value === "string" ? value : ""}
                                    onChange={(event) => set(event.currentTarget.value)}
                                />
                            );
                        })}
                    </Stack>
                ) : (
                    <Stack gap="sm">
                        <div>
                            <Text fz="sm" fw={500}>
                                Your AI log
                            </Text>
                            <Text fz="xs" c="dimmed">
                                Attach it as a .txt file, add a link to the conversation, or both.
                            </Text>
                        </div>
                        {logFile ? (
                            <div className="reward-attachment">
                                <span className="reward-attachment-icon" aria-hidden="true">
                                    <IconFileText size={20} stroke={1.6} />
                                </span>
                                <div className="reward-attachment-text">
                                    <Text fz="sm" fw={600} truncate>
                                        {logFile.name}
                                    </Text>
                                    <Text fz="xs" c="dimmed">
                                        Text file · {logFile.text.length.toLocaleString()}{" "}
                                        characters
                                    </Text>
                                </div>
                                <Tooltip label="Remove file">
                                    <ActionIcon
                                        variant="subtle"
                                        color="gray"
                                        aria-label="Remove file"
                                        onClick={() => setLogFile(null)}
                                    >
                                        <IconX size={16} />
                                    </ActionIcon>
                                </Tooltip>
                            </div>
                        ) : (
                            <FileButton
                                onChange={(file) => void loadFile(file)}
                                accept=".txt,text/plain"
                            >
                                {(props) => (
                                    <Button
                                        {...props}
                                        variant="default"
                                        leftSection={<IconUpload size={16} />}
                                        style={{ alignSelf: "flex-start" }}
                                    >
                                        Choose .txt file
                                    </Button>
                                )}
                            </FileButton>
                        )}
                        {fileError && (
                            <Text fz="xs" c="red.7">
                                {fileError}
                            </Text>
                        )}
                        <TextInput
                            label="Link to the conversation"
                            placeholder="https://…"
                            leftSection={<IconLink size={16} />}
                            value={logUrl}
                            onChange={(event) => setLogUrl(event.currentTarget.value)}
                            error={urlError}
                        />
                    </Stack>
                )}

                {error && (
                    <Alert color="red" icon={<IconAlertCircle size={18} />}>
                        {error}
                    </Alert>
                )}

                <Group justify="flex-end" gap="sm">
                    {blocker && (
                        <Text fz="xs" c="dimmed" mr="auto">
                            {blocker}
                        </Text>
                    )}
                    <Button variant="default" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        loading={submitting}
                        disabled={Boolean(blocker)}
                        onClick={() => void submit()}
                    >
                        {isSurvey ? "Submit answers" : resending ? "Send again" : "Send for review"}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
