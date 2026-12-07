import { useState, type ReactNode } from "react";
import {
    ActionIcon,
    Alert,
    Button,
    FileButton,
    Group,
    Input,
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
    type StudentRewardTask,
    type SurveyAnswer,
} from "../../api/rewards.ts";
import { errorMessage } from "../../utils/errors.ts";
import { showSuccess } from "../../utils/feedback.ts";
import { formatDate } from "../../utils/format.ts";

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

/** A numbered survey question: its prompt (with a red asterisk until answered) and its input. */
function QuestionRow({
    number,
    prompt,
    answered,
    children,
}: {
    number: number;
    prompt: string;
    answered: boolean;
    children: ReactNode;
}) {
    return (
        <div className="reward-answer-row">
            <Text fz="sm" fw={600} c="dimmed" className="reward-answer-number">
                {number}
            </Text>
            <Stack gap={8} style={{ flex: 1, minWidth: 0 }}>
                <Text fz="sm" fw={600}>
                    {prompt}
                    {!answered && (
                        <Text span c="red" fw={700} ml={4} aria-hidden="true">
                            *
                        </Text>
                    )}
                </Text>
                {children}
            </Stack>
        </div>
    );
}

/**
 * A student answering a survey or sending an AI log, on its own page
 * (RewardsTaskPage). The page mounts it once per task, so answers start empty.
 */
export function TaskSubmitForm({
    task,
    onCancel,
    onDone,
}: {
    task: StudentRewardTask;
    onCancel: () => void;
    onDone: () => void;
}) {
    const [answers, setAnswers] = useState<Record<string, string | number>>({});
    // The .txt file is read in the browser; its text is what gets sent.
    const [logFile, setLogFile] = useState<{ name: string; text: string } | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);
    const [logUrl, setLogUrl] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const isSurvey = task.type === "survey";
    const resending = task.mySubmission?.status === "rejected";

    const isAnswered = (id: string) => {
        const value = answers[id];
        return value !== undefined && !(typeof value === "string" && value.trim() === "");
    };
    const trimmedUrl = logUrl.trim();
    const urlError = trimmedUrl && !isHttpUrl(trimmedUrl) ? "Use a full http(s) link" : null;
    // Submit stays disabled until this is true; the asterisks show what is missing.
    const ready = isSurvey
        ? task.questions.every((question) => isAnswered(question.id))
        : (logFile !== null || trimmedUrl !== "") && !urlError;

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
            const { submission } = await submitRewardTask(task.id, body);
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
            onDone();
        } catch (err) {
            setError(errorMessage(err));
            setSubmitting(false);
        }
    }

    return (
        <Stack gap="md">
            {/* The task's facts in a tinted band across the top, apart from the questions. */}
            <div className="reward-task-head">
                <dl className="reward-facts reward-facts-row">
                    <div>
                        <dt>Sponsor</dt>
                        <dd>{task.sponsor?.name ?? "Sponsor"}</dd>
                    </div>
                    <div>
                        <dt>Points</dt>
                        <dd>
                            +{task.points}
                            {!isSurvey && (
                                <Text span fz="xs" c="dimmed" fw={400} ml={6}>
                                    after review
                                </Text>
                            )}
                        </dd>
                    </div>
                    {task.endsAt && (
                        <div>
                            <dt>Closes</dt>
                            <dd>{formatDate(task.endsAt)}</dd>
                        </div>
                    )}
                </dl>
                {task.description && (
                    <Text fz="sm" c="dimmed" mt="sm" style={{ whiteSpace: "pre-wrap" }}>
                        {task.description}
                    </Text>
                )}
                {resending && (
                    // Why the last log was sent back: one plain line, no box.
                    <Text fz="sm" mt="sm">
                        <Text span fw={700} c="red.7">
                            Not approved:{" "}
                        </Text>
                        {task.mySubmission?.reviewNote ??
                            "send an improved log and it will be reviewed again."}
                    </Text>
                )}
            </div>

            {isSurvey ? (
                <div>
                    {task.questions.map((question, index) => {
                        const value = answers[question.id];
                        const set = (next: string | number) =>
                            setAnswers((current) => ({ ...current, [question.id]: next }));
                        return (
                            <QuestionRow
                                key={question.id}
                                number={index + 1}
                                prompt={question.prompt}
                                answered={isAnswered(question.id)}
                            >
                                {question.kind === "rating" && (
                                    <Group gap="sm">
                                        <Rating
                                            count={RATING_MAX}
                                            size="lg"
                                            value={typeof value === "number" ? value : 0}
                                            onChange={set}
                                            aria-label={question.prompt}
                                        />
                                        {typeof value === "number" && (
                                            <Text fz="xs" c="dimmed">
                                                {value} of {RATING_MAX}
                                            </Text>
                                        )}
                                    </Group>
                                )}
                                {question.kind === "choice" && (
                                    <Radio.Group
                                        aria-label={question.prompt}
                                        value={typeof value === "string" ? value : null}
                                        onChange={set}
                                    >
                                        <Group gap="lg">
                                            {question.options.map((option) => (
                                                <Radio key={option} value={option} label={option} />
                                            ))}
                                        </Group>
                                    </Radio.Group>
                                )}
                                {question.kind === "text" && (
                                    <Textarea
                                        aria-label={question.prompt}
                                        autosize
                                        minRows={2}
                                        maxLength={MAX_ANSWER_CHARS}
                                        value={typeof value === "string" ? value : ""}
                                        onChange={(event) => set(event.currentTarget.value)}
                                    />
                                )}
                            </QuestionRow>
                        );
                    })}
                </div>
            ) : (
                <Stack gap="sm">
                    <Input.Wrapper label="AI log file">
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
                                        {logFile.text.length.toLocaleString()} characters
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
                            <div>
                                <FileButton
                                    onChange={(file) => void loadFile(file)}
                                    accept=".txt,text/plain"
                                >
                                    {(props) => (
                                        <Button
                                            {...props}
                                            variant="default"
                                            leftSection={<IconUpload size={16} />}
                                        >
                                            Choose .txt file
                                        </Button>
                                    )}
                                </FileButton>
                            </div>
                        )}
                    </Input.Wrapper>
                    {fileError && (
                        <Text fz="xs" c="red.7">
                            {fileError}
                        </Text>
                    )}
                    <Text fz="xs" c="dimmed" fw={600}>
                        OR
                    </Text>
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

            <div className="reward-form-footer">
                {error && (
                    <Alert color="red" icon={<IconAlertCircle size={18} />} mb="sm">
                        {error}
                    </Alert>
                )}
                <Group justify="flex-end" gap="sm">
                    <Button variant="default" onClick={onCancel}>
                        Cancel
                    </Button>
                    <Button loading={submitting} disabled={!ready} onClick={() => void submit()}>
                        {isSurvey ? "Submit answers" : resending ? "Send again" : "Send for review"}
                    </Button>
                </Group>
            </div>
        </Stack>
    );
}
