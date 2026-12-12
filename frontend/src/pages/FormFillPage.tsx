import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
    IconArrowLeft,
    IconCheck,
    IconChevronDown,
    IconChevronUp,
    IconClock,
    IconGift,
    IconUser,
} from "@tabler/icons-react";
import {
    Alert,
    Anchor,
    Badge,
    Box,
    Button,
    Collapse,
    Group,
    Paper,
    Progress,
    Stack,
    Text,
    ThemeIcon,
    Title,
} from "@mantine/core";
import { MAX_FILE_BYTES, answerErrors, type AnswerValue } from "@404-found-us/shared";
import { ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import {
    fileUrl,
    getRespondForm,
    replyToInvitation,
    submitResponse,
    uploadFile,
    type RespondForm,
} from "../api/forms.ts";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { FormsBrand } from "../components/forms/FormsBrand.tsx";
import { QuestionField } from "../components/forms/QuestionField.tsx";
import { ApiError } from "../api/client.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDateTime } from "../utils/format.ts";
import { showError } from "../utils/feedback.ts";
import { onFormsHost } from "../utils/formLinks.ts";

function isAnswered(value: AnswerValue | undefined): boolean {
    if (value === undefined || value === null || value === "") return false;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "number") return !Number.isNaN(value) && value !== 0;
    return true;
}

function readDraft(key: string): Record<string, AnswerValue> {
    try {
        const raw = sessionStorage.getItem(key);
        if (!raw) return {};
        const parsed = JSON.parse(raw) as unknown;
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? (parsed as Record<string, AnswerValue>)
            : {};
    } catch {
        return {};
    }
}

/** The page behind a shared link. It stands alone, without the portal's navigation. */
export function FormFillPage() {
    const { publicId = "" } = useParams();
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const { data, error, loading, reload } = useLoad(() => getRespondForm(publicId), publicId, {
        fallback: "This form could not be opened.",
    });

    // Only when an earlier page of this app exists: a shared link opened directly has none.
    const canGoBack = ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;

    return (
        <Box component="main" className="form-response-page">
            <div className="form-response-container">
                <header className="form-response-header">
                    <Group gap={8}>
                        {canGoBack && (
                            <Button
                                size="compact-sm"
                                variant="subtle"
                                color="gray"
                                leftSection={<IconArrowLeft size={16} />}
                                onClick={() => void navigate(-1)}
                            >
                                Back
                            </Button>
                        )}
                        <FormsBrand />
                    </Group>
                    <Group gap={12} className="form-account">
                        <Text size="xs" c="dimmed">
                            {user?.fullName}
                        </Text>
                        <Button
                            size="compact-xs"
                            variant="subtle"
                            onClick={() => void logout().then(() => navigate("/login"))}
                        >
                            Log out
                        </Button>
                    </Group>
                </header>
                {error && <ErrorState message={error} onRetry={reload} />}
                {loading && <LoadingState />}
                {!loading && data && (
                    <Answering
                        key={publicId}
                        publicId={publicId}
                        userId={user?.id ?? "anon"}
                        data={data}
                        onSent={reload}
                    />
                )}
                <footer className="form-response-copyright">© German University in Cairo</footer>
            </div>
        </Box>
    );
}

function Answering({
    publicId,
    userId,
    data,
    onSent,
}: {
    publicId: string;
    userId: string;
    data: RespondForm;
    onSent: () => void;
}) {
    const { form, respondent, response, preview, team } = data;
    const draftKey = `guc-form-draft:${publicId}:${userId}`;
    // "done" shows what happens after having answered; the others show the questions.
    const [mode, setMode] = useState<"new" | "edit" | "done">(response ? "done" : "new");
    const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() =>
        response || preview ? {} : readDraft(draftKey),
    );
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [sending, setSending] = useState(false);
    const [fileNames, setFileNames] = useState(data.files);
    const [uploading, setUploading] = useState<string | null>(null);
    const [showSummary, setShowSummary] = useState(false);
    const questionRefs = useRef<Record<string, HTMLDivElement | null>>({});

    const hasDraftAnswers = mode !== "done" && !preview && Object.keys(answers).length > 0;

    // Persist in-progress answers in sessionStorage for new responses so accidental reloads don't lose work.
    useEffect(() => {
        if (preview || mode !== "new") return;
        try {
            if (Object.keys(answers).length > 0) {
                sessionStorage.setItem(draftKey, JSON.stringify(answers));
            } else {
                sessionStorage.removeItem(draftKey);
            }
        } catch {
            // Ignore storage quota / privacy mode errors.
        }
    }, [answers, draftKey, mode, preview]);

    useEffect(() => {
        if (!hasDraftAnswers || sending) return;
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }, [hasDraftAnswers, sending]);

    async function upload(questionId: string, file: File) {
        if (file.size > MAX_FILE_BYTES) {
            setErrors((current) => ({ ...current, [questionId]: "Files can be up to 5 MB" }));
            return;
        }
        setUploading(questionId);
        try {
            const saved = await uploadFile(publicId, questionId, file);
            setFileNames((current) => ({ ...current, [saved.id]: saved.name }));
            answer(questionId, saved.id);
        } catch (err) {
            setErrors((current) => ({ ...current, [questionId]: errorMessage(err) }));
        } finally {
            setUploading(null);
        }
    }

    async function reply(id: string, accept: boolean) {
        try {
            await replyToInvitation(publicId, id, accept);
            onSent();
        } catch (err) {
            showError("Could not answer the invitation", errorMessage(err));
        }
    }

    function answer(id: string, value: AnswerValue) {
        setAnswers((current) => {
            const next = { ...current, [id]: value };
            // A cleared field is an unanswered one.
            if (value === "" || (Array.isArray(value) && value.length === 0)) delete next[id];
            return next;
        });
        setErrors((current) => {
            if (!current[id]) return current;
            const next = { ...current };
            delete next[id];
            return next;
        });
    }

    function scrollToFirstError(found: Record<string, string>) {
        const firstQuestion = form.questions.find((q) => found[q.id]);
        if (!firstQuestion) return;
        const container = questionRefs.current[firstQuestion.id];
        if (!container) return;
        container.scrollIntoView({ behavior: "smooth", block: "center" });
        const focusable = container.querySelector<HTMLElement>(
            "input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])",
        );
        focusable?.focus({ preventScroll: true });
    }

    async function send() {
        const found = answerErrors(form.questions, answers);
        setErrors(found);
        const errorCount = Object.keys(found).length;
        if (errorCount) {
            showError(
                "Check your answers",
                `${errorCount} ${errorCount === 1 ? "question needs" : "questions need"} your attention.`,
            );
            scrollToFirstError(found);
            return;
        }
        setSending(true);
        try {
            await submitResponse(
                publicId,
                answers,
                mode === "edit" ? response?.id : undefined,
                form.structureVersion,
            );
            try {
                sessionStorage.removeItem(draftKey);
            } catch {
                // Ignore storage errors.
            }
            onSent();
        } catch (err) {
            if (err instanceof ApiError && err.issues) {
                const nextErrors = Object.fromEntries(err.issues.map((i) => [i.path, i.message]));
                setErrors(nextErrors);
                scrollToFirstError(nextErrors);
            }
            showError("Could not send your response", errorMessage(err));
            setSending(false);
        }
    }

    const identityParts = [
        respondent.studentId,
        respondent.major,
        respondent.semester !== undefined ? `Semester ${respondent.semester}` : undefined,
        respondent.email,
    ].filter(Boolean);

    const requiredQuestions = form.questions.filter((q) => q.required);
    const trackingQuestions = requiredQuestions.length > 0 ? requiredQuestions : form.questions;
    const answeredCount = trackingQuestions.filter((q) => isAnswered(answers[q.id])).length;
    const progressPercent =
        trackingQuestions.length > 0
            ? Math.round((answeredCount / trackingQuestions.length) * 100)
            : 0;
    const showingQuestions = !team.joined && mode !== "done" && !form.closed;

    return (
        <Paper className="form-response-document">
            <header className="form-response-intro">
                <Stack gap={10}>
                    <Title order={1} className="form-response-title">
                        {form.title}
                    </Title>
                    {form.description && (
                        <Text size="sm" c="dimmed" className="form-response-description">
                            {form.description}
                        </Text>
                    )}
                    <Group gap={8} wrap="wrap">
                        {form.closesAt && !form.closed && (
                            <Badge
                                variant="light"
                                color="gray"
                                size="md"
                                leftSection={<IconClock size={13} />}
                            >
                                Closes {formatDateTime(form.closesAt)}
                            </Badge>
                        )}
                        {(form.rewardPoints ?? 0) > 0 && (
                            <Badge
                                variant="light"
                                color="brand"
                                size="md"
                                leftSection={<IconGift size={13} />}
                            >
                                {data.rewards?.awardedPoints
                                    ? `Earned ${data.rewards.awardedPoints} pts`
                                    : `${form.rewardPoints} reward pts`}
                            </Badge>
                        )}
                    </Group>
                    {(form.rewardPoints ?? 0) > 0 &&
                        form.questions.some((question) => question.type === "team") && (
                            <Text size="xs" c="dimmed">
                                Only the student submitting the team response earns points.
                            </Text>
                        )}
                </Stack>

                <div className="form-respondent-bar" aria-label="Your details">
                    <IconUser size={15} className="form-respondent-bar-icon" aria-hidden />
                    <Text size="xs" className="form-respondent-bar-text">
                        <strong>{respondent.fullName}</strong>
                        {identityParts.length > 0 && (
                            <span className="form-respondent-bar-meta">
                                {" · "}
                                {identityParts.join(" · ")}
                            </span>
                        )}
                    </Text>
                </div>
            </header>

            {preview && (
                <Alert color="brand" className="form-preview-notice">
                    Preview only. You aren't in this form's audience, so responses are disabled.
                </Alert>
            )}

            {!form.closed &&
                team.invitations.map((invitation) => (
                    <Alert key={invitation.id} color="blue" title="Team invitation">
                        <Stack gap={8} align="flex-start">
                            <Text size="sm">
                                {invitation.leaderName} invited you to their team. If you accept,
                                they submit this form for the team.
                            </Text>
                            <Group gap={8}>
                                <Button size="xs" onClick={() => void reply(invitation.id, true)}>
                                    Accept
                                </Button>
                                <Button
                                    size="xs"
                                    variant="default"
                                    onClick={() => void reply(invitation.id, false)}
                                >
                                    Decline
                                </Button>
                            </Group>
                        </Stack>
                    </Alert>
                ))}

            {team.members.length > 0 && (
                <section className="form-response-section">
                    <Stack gap={8}>
                        <Text fw={600}>Your team</Text>
                        {team.members.map((member) => (
                            <Group key={member.studentId} justify="space-between">
                                <Text size="sm">
                                    {member.fullName} ({member.studentId})
                                </Text>
                                <StatusBadge status={member.status} />
                            </Group>
                        ))}
                    </Stack>
                </section>
            )}

            {team.joined ? (
                <section className="form-response-section">
                    <Stack gap={12} align="flex-start">
                        <Text fw={600}>You are in {team.joined.leaderName}'s team.</Text>
                        <Text size="sm" c="dimmed">
                            They submit this form for the team, so there is nothing else to do.
                        </Text>
                        {!form.closed && (
                            <Button
                                variant="default"
                                color="red"
                                onClick={() => void reply(team.joined!.id, false)}
                            >
                                Leave team
                            </Button>
                        )}
                    </Stack>
                </section>
            ) : mode === "done" ? (
                <section className="form-response-section form-response-done" aria-live="polite">
                    <Stack gap={14} align="flex-start">
                        <Group gap={12} wrap="nowrap">
                            <ThemeIcon size={40} radius="xl" variant="light" color="green">
                                <IconCheck size={22} />
                            </ThemeIcon>
                            <div>
                                <Text fw={700} size="md">
                                    Your response has been recorded
                                </Text>
                                <Text size="xs" c="dimmed">
                                    Thank you for completing this form.
                                </Text>
                            </div>
                        </Group>
                        {(data.rewards?.awardedPoints ?? 0) > 0 && (
                            <Stack gap={8} align="flex-start">
                                <Text size="sm">
                                    You earned <strong>{data.rewards?.awardedPoints} points</strong>
                                    , available to spend on sponsor vouchers in Rewards.
                                </Text>
                                {!onFormsHost && (
                                    <Button component={Link} to="/rewards/vouchers" variant="light">
                                        Browse vouchers
                                    </Button>
                                )}
                            </Stack>
                        )}
                        {form.closed ? (
                            <Text size="sm" c="dimmed">
                                This form is now closed.
                            </Text>
                        ) : (
                            <Group gap={8}>
                                {form.allowEdit && (
                                    <Button
                                        variant="default"
                                        onClick={() => {
                                            setAnswers(response?.answers ?? {});
                                            setMode("edit");
                                        }}
                                    >
                                        Edit response
                                    </Button>
                                )}
                                {form.allowMultiple && (
                                    <Button
                                        onClick={() => {
                                            setAnswers({});
                                            setMode("new");
                                        }}
                                    >
                                        Submit another response
                                    </Button>
                                )}
                            </Group>
                        )}

                        {response && form.questions.length > 0 && (
                            <div className="form-submitted-summary">
                                <Button
                                    variant="subtle"
                                    color="gray"
                                    size="compact-sm"
                                    px={0}
                                    rightSection={
                                        showSummary ? (
                                            <IconChevronUp size={15} />
                                        ) : (
                                            <IconChevronDown size={15} />
                                        )
                                    }
                                    onClick={() => setShowSummary((open) => !open)}
                                >
                                    {showSummary
                                        ? "Hide your submitted answers"
                                        : "View your submitted answers"}
                                </Button>
                                <Collapse expanded={showSummary}>
                                    <Stack gap={12} mt={12} className="form-submitted-summary-list">
                                        {form.questions.map((question, index) => {
                                            const val = response.answers[question.id];
                                            const display = Array.isArray(val)
                                                ? val.join(", ")
                                                : String(val ?? "");
                                            return (
                                                <div key={question.id}>
                                                    <Text size="xs" c="dimmed">
                                                        {index + 1}. {question.label}
                                                    </Text>
                                                    {question.type === "file" && display ? (
                                                        <Anchor
                                                            size="sm"
                                                            href={fileUrl(publicId, display)}
                                                        >
                                                            {fileNames[display] ?? "Uploaded file"}
                                                        </Anchor>
                                                    ) : (
                                                        <Text
                                                            size="sm"
                                                            style={{ whiteSpace: "pre-wrap" }}
                                                        >
                                                            {display || "—"}
                                                        </Text>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </Stack>
                                </Collapse>
                            </div>
                        )}
                    </Stack>
                </section>
            ) : form.closed ? (
                <Alert color="gray">This form is closed and no longer takes responses.</Alert>
            ) : (
                <>
                    {showingQuestions && form.questions.length > 1 && (
                        <div className="form-response-progress" aria-label="Form progress">
                            <Group justify="space-between" mb={6}>
                                <Text size="xs" c="dimmed" fw={500}>
                                    {requiredQuestions.length > 0
                                        ? `${answeredCount} of ${requiredQuestions.length} required ${requiredQuestions.length === 1 ? "question" : "questions"} answered`
                                        : `${answeredCount} of ${form.questions.length} questions answered`}
                                </Text>
                                <Text size="xs" c="dimmed" fw={600}>
                                    {progressPercent}%
                                </Text>
                            </Group>
                            <Progress value={progressPercent} size={5} radius="xl" />
                        </div>
                    )}
                    <fieldset
                        className="form-response-fields"
                        aria-label="Your answers"
                        disabled={preview || sending}
                    >
                        {form.questions.map((question, index) => (
                            <div
                                key={question.id}
                                ref={(el) => {
                                    questionRefs.current[question.id] = el;
                                }}
                                className={`form-response-question${errors[question.id] ? " has-error" : ""}`}
                            >
                                <QuestionField
                                    question={question}
                                    index={index}
                                    value={answers[question.id]}
                                    error={errors[question.id] || undefined}
                                    onChange={(value) => answer(question.id, value)}
                                    publicId={publicId}
                                    fileNames={fileNames}
                                    uploading={uploading === question.id}
                                    onUpload={(file) => void upload(question.id, file)}
                                />
                            </div>
                        ))}
                    </fieldset>
                    <Group justify="space-between" align="center" className="form-response-actions">
                        <Text size="xs" c="dimmed">
                            {requiredQuestions.length > 0
                                ? "* Required question"
                                : "All questions are optional"}
                        </Text>
                        <Group gap={8}>
                            {mode === "edit" && (
                                <Button
                                    variant="default"
                                    disabled={sending}
                                    onClick={() => setMode("done")}
                                >
                                    Cancel
                                </Button>
                            )}
                            <Button
                                loading={sending}
                                disabled={preview || uploading !== null}
                                onClick={() => void send()}
                            >
                                {mode === "edit" ? "Save changes" : "Submit"}
                            </Button>
                        </Group>
                    </Group>
                </>
            )}
        </Paper>
    );
}
