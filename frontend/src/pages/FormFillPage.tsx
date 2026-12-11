import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
    Alert,
    Anchor,
    Box,
    Button,
    Checkbox,
    FileInput,
    Group,
    Input,
    NumberInput,
    Paper,
    Radio,
    Rating,
    Select,
    Stack,
    TagsInput,
    Text,
    TextInput,
    Textarea,
    Title,
} from "@mantine/core";
import {
    FILE_EXTENSIONS,
    MAX_FILE_BYTES,
    answerErrors,
    type AnswerValue,
    type FormQuestion,
} from "@404-found-us/shared";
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
import { ApiError } from "../api/client.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDateTime } from "../utils/format.ts";
import { showError } from "../utils/feedback.ts";
import { onFormsHost } from "../utils/formLinks.ts";

/** The page behind a shared link. It stands alone, without the portal's navigation. */
export function FormFillPage() {
    const { publicId = "" } = useParams();
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const { data, error, loading, reload } = useLoad(() => getRespondForm(publicId), publicId, {
        fallback: "This form could not be opened.",
    });

    return (
        <Box component="main" className="form-response-page">
            <div className="form-response-container">
                <header className="form-response-header">
                    <FormsBrand />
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
                    <Answering key={publicId} publicId={publicId} data={data} onSent={reload} />
                )}
                <footer className="form-response-copyright">© German University in Cairo</footer>
            </div>
        </Box>
    );
}

function Answering({
    publicId,
    data,
    onSent,
}: {
    publicId: string;
    data: RespondForm;
    onSent: () => void;
}) {
    const { form, respondent, response, preview, team } = data;
    // "done" shows what happens after having answered; the others show the questions.
    const [mode, setMode] = useState<"new" | "edit" | "done">(response ? "done" : "new");
    const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [sending, setSending] = useState(false);
    const [fileNames, setFileNames] = useState(data.files);
    const [uploading, setUploading] = useState<string | null>(null);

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
        setErrors((current) => ({ ...current, [id]: "" }));
    }

    async function send() {
        const found = answerErrors(form.questions, answers);
        setErrors(found);
        if (Object.keys(found).length) {
            showError("Check your answers");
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
            onSent();
        } catch (err) {
            if (err instanceof ApiError && err.issues) {
                setErrors(Object.fromEntries(err.issues.map((i) => [i.path, i.message])));
            }
            showError("Could not send your response", errorMessage(err));
            setSending(false);
        }
    }

    const details = [
        ["Name", respondent.fullName],
        ["Email", respondent.email],
        ["Student ID", respondent.studentId],
        ["Major", respondent.major],
        ["Semester", respondent.semester],
    ].filter(([, value]) => value !== undefined);

    return (
        <Paper className="form-response-document">
            <header className="form-response-intro">
                <Stack gap={6}>
                    <Title order={1} className="form-response-title">
                        {form.title}
                    </Title>
                    {form.description && (
                        <Text size="sm" c="dimmed" className="form-response-description">
                            {form.description}
                        </Text>
                    )}
                    {form.closesAt && !form.closed && (
                        <Text size="xs" c="dimmed">
                            Closes {formatDateTime(form.closesAt)}
                        </Text>
                    )}
                    {(form.rewardPoints ?? 0) > 0 && (
                        <Text size="sm" fw={600} c="brand.8">
                            {data.rewards?.awardedPoints
                                ? `You earned ${data.rewards.awardedPoints} reward points from this form.`
                                : `Students earn ${form.rewardPoints} reward points for their first valid submission.`}
                        </Text>
                    )}
                    {(form.rewardPoints ?? 0) > 0 &&
                        form.questions.some((question) => question.type === "team") && (
                            <Text size="xs" c="dimmed">
                                Only the student submitting the team response earns points.
                            </Text>
                        )}
                </Stack>
                <dl className="form-respondent-details">
                    {details.map(([label, value]) => (
                        <div key={label}>
                            <dt>{label}</dt>
                            <dd>{value}</dd>
                        </div>
                    ))}
                </dl>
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
                <section className="form-response-section" aria-live="polite">
                    <Stack gap={12} align="flex-start">
                        <Text fw={600}>Your response has been recorded.</Text>
                        {(data.rewards?.awardedPoints ?? 0) > 0 && (
                            <>
                                <Text size="sm">
                                    Your points are available to spend on sponsor vouchers in
                                    Rewards.
                                </Text>
                                {!onFormsHost && (
                                    <Button component={Link} to="/rewards/vouchers" variant="light">
                                        Browse vouchers
                                    </Button>
                                )}
                            </>
                        )}
                        {form.closed ? (
                            <Text size="sm" c="dimmed">
                                This form is now closed.
                            </Text>
                        ) : (
                            <Group>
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
                    </Stack>
                </section>
            ) : form.closed ? (
                <Alert color="gray">This form is closed and no longer takes responses.</Alert>
            ) : (
                <>
                    <fieldset
                        className="form-response-fields"
                        aria-label="Your answers"
                        disabled={preview || sending}
                    >
                        {form.questions.map((question) => (
                            <div key={question.id} className="form-response-question">
                                <QuestionField
                                    question={question}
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
                    <Group justify="flex-end" className="form-response-actions">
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
                </>
            )}
        </Paper>
    );
}

function QuestionField({
    question,
    value,
    error,
    onChange,
    publicId,
    fileNames,
    uploading,
    onUpload,
}: {
    question: FormQuestion;
    value: AnswerValue | undefined;
    error?: string;
    onChange: (value: AnswerValue) => void;
    publicId: string;
    fileNames: Record<string, string>;
    uploading: boolean;
    onUpload: (file: File) => void;
}) {
    const common = { label: question.label, withAsterisk: question.required, error };
    const text = typeof value === "string" ? value : "";

    switch (question.type) {
        case "short_text":
        case "date":
            return (
                <TextInput
                    {...common}
                    type={question.type === "date" ? "date" : "text"}
                    value={text}
                    onChange={(event) => onChange(event.currentTarget.value)}
                />
            );
        case "long_text":
            return (
                <Textarea
                    {...common}
                    autosize
                    minRows={3}
                    value={text}
                    onChange={(event) => onChange(event.currentTarget.value)}
                />
            );
        case "number":
            return (
                <NumberInput
                    {...common}
                    value={typeof value === "number" ? value : ""}
                    onChange={(next) => onChange(next)}
                />
            );
        case "dropdown":
            return (
                <Select
                    {...common}
                    data={question.options}
                    value={text || null}
                    onChange={(next) => onChange(next ?? "")}
                />
            );
        case "single_choice":
            return (
                <Radio.Group {...common} value={text} onChange={onChange}>
                    <Stack gap={8} mt={8}>
                        {question.options.map((option) => (
                            <Radio key={option} value={option} label={option} />
                        ))}
                    </Stack>
                </Radio.Group>
            );
        case "multiple_choice":
            return (
                <Checkbox.Group
                    {...common}
                    value={Array.isArray(value) ? value : []}
                    onChange={onChange}
                >
                    <Stack gap={8} mt={8}>
                        {question.options.map((option) => (
                            <Checkbox key={option} value={option} label={option} />
                        ))}
                    </Stack>
                </Checkbox.Group>
            );
        case "file":
            return (
                <Stack gap={6}>
                    <FileInput
                        {...common}
                        placeholder={text ? "Choose a different file" : "Choose a file"}
                        description="Up to 5 MB"
                        accept={FILE_EXTENSIONS.map((extension) => `.${extension}`).join(",")}
                        value={null}
                        disabled={uploading}
                        onChange={(file) => file && onUpload(file)}
                    />
                    {uploading && <Text size="xs">Uploading…</Text>}
                    {text && (
                        <Group gap={8}>
                            <Anchor size="sm" href={fileUrl(publicId, text)}>
                                {fileNames[text] ?? "Uploaded file"}
                            </Anchor>
                            <Button size="compact-xs" variant="subtle" onClick={() => onChange("")}>
                                Remove
                            </Button>
                        </Group>
                    )}
                </Stack>
            );
        case "team":
            return (
                <TagsInput
                    {...common}
                    description={`Type each teammate's student ID and press Enter. A team has ${question.teamSize?.min} to ${question.teamSize?.max} people, including you. Each one has to accept.`}
                    placeholder="64-12345"
                    splitChars={[",", " "]}
                    acceptValueOnBlur
                    value={Array.isArray(value) ? value : []}
                    onChange={onChange}
                />
            );
        case "rating":
            return (
                <Input.Wrapper {...common}>
                    <Rating
                        mt={8}
                        size="lg"
                        value={typeof value === "number" ? value : 0}
                        onChange={onChange}
                    />
                </Input.Wrapper>
            );
    }
}
