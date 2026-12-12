import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import {
    Accordion,
    ActionIcon,
    Alert,
    Badge,
    Button,
    Checkbox,
    Group,
    Menu,
    Modal,
    NumberInput,
    Select,
    Stack,
    Switch,
    Text,
    TextInput,
    Textarea,
    Tooltip,
} from "@mantine/core";
import {
    IconArrowDown,
    IconArrowUp,
    IconCalendar,
    IconClock,
    IconCopy,
    IconDots,
    IconEye,
    IconGift,
    IconHash,
    IconPlus,
    IconSend,
    IconStar,
    IconTemplate,
    IconTrash,
    IconX,
} from "@tabler/icons-react";
import {
    CHOICE_QUESTION_TYPES,
    FORM_CREATOR_ROLES,
    formInputSchema,
    type AnswerValue,
    type FormAudience,
    type FormQuestion,
    type QuestionType,
} from "@404-found-us/shared";
import { AppHeader } from "../components/AppHeader.tsx";
import { ErrorState, LoadingState, NoAccess } from "../components/ui/PageStates.tsx";
import {
    closeForm,
    createForm,
    deleteForm,
    getAudienceSummary,
    getForm,
    publishForm,
    saveTemplate,
    updateForm,
    type Form,
    type FormTemplate,
} from "../api/forms.ts";
import { FormAudienceFields } from "../components/forms/FormAudienceFields.tsx";
import { FormShareCard } from "../components/forms/FormShareCard.tsx";
import { FormsBrand } from "../components/forms/FormsBrand.tsx";
import { QuestionField } from "../components/forms/QuestionField.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDateTime } from "../utils/format.ts";
import { showError, showSuccess } from "../utils/feedback.ts";
import { ApiError } from "../api/client.ts";

const TYPE_LABELS: Record<QuestionType, string> = {
    short_text: "Short text",
    long_text: "Long text",
    number: "Number",
    single_choice: "Single choice",
    multiple_choice: "Multiple choice",
    dropdown: "Dropdown",
    date: "Date",
    rating: "Rating (1 to 5)",
    file: "File upload",
    team: "Team members",
};
const TYPE_OPTIONS = Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }));

const newQuestion = (): FormQuestion => ({
    id: crypto.randomUUID(),
    type: "short_text",
    label: "",
    required: false,
    options: [],
});

/** An ISO instant as the local "YYYY-MM-DDTHH:mm" a datetime-local input expects. */
function toLocalInput(iso: string | null): string {
    if (!iso) return "";
    const date = new Date(iso);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function FormEditorPage() {
    const { id } = useParams();
    const { user } = useAuth();
    const allowed = FORM_CREATOR_ROLES.some((role) => role === user?.role);
    const { data, error, loading, reload } = useLoad<{ form: Form | null }>(
        () => (id ? getForm(id) : Promise.resolve({ form: null })),
        id ?? "new",
        { enabled: allowed, fallback: "Failed to load the form." },
    );

    if (!allowed) {
        return <NoAccess text="Only administrators, coordinators and advisors can manage forms." />;
    }

    return (
        <Stack gap={16}>
            <AppHeader title={id ? "Edit form" : "New form"} />
            <Stack gap={16} w="100%">
                {error && <ErrorState message={error} onRetry={reload} />}
                {loading && <LoadingState />}
                {!loading && data && (
                    <Editor
                        key={id ?? "new"}
                        form={data.form}
                        ownerRole={data.form?.ownerRole ?? user!.role}
                        onChanged={reload}
                    />
                )}
            </Stack>
        </Stack>
    );
}

function QuestionTypeStub({ type }: { type: QuestionType }) {
    switch (type) {
        case "short_text":
            return <div className="form-editor-stub">Short answer text</div>;
        case "long_text":
            return <div className="form-editor-stub is-long">Long answer text</div>;
        case "number":
            return (
                <div className="form-editor-stub">
                    <IconHash size={13} /> Numeric answer
                </div>
            );
        case "date":
            return (
                <div className="form-editor-stub">
                    <IconCalendar size={13} /> Date picker
                </div>
            );
        case "rating":
            return (
                <div className="form-editor-stub-rating" aria-hidden>
                    {Array.from({ length: 5 }, (_, i) => (
                        <IconStar key={i} size={18} />
                    ))}
                    <span>1 to 5 stars</span>
                </div>
            );
        default:
            return null;
    }
}

function Editor({
    form,
    ownerRole,
    onChanged,
}: {
    form: Form | null;
    ownerRole: string;
    onChanged: () => void;
}) {
    const navigate = useNavigate();
    const { user } = useAuth();
    const maySetRewards = user?.role === "Administrator";
    // A new form may start from a template, passed along by the "New form" dialog.
    const location = useLocation();
    const rewardSurvey =
        !form &&
        maySetRewards &&
        (location.state as { rewardSurvey?: boolean } | null)?.rewardSurvey;
    const template = form
        ? undefined
        : (location.state as { template?: Omit<FormTemplate, "id"> } | null)?.template;
    const start = form ?? template;
    const [title, setTitle] = useState(start?.title ?? "");
    const [description, setDescription] = useState(start?.description ?? "");
    const [questions, setQuestions] = useState<FormQuestion[]>(start?.questions ?? []);
    const [audience, setAudience] = useState<FormAudience | null>(form?.audience ?? null);
    const [draftId, setDraftId] = useState(form?.id ?? null);
    // Set while the publish confirmation is open.
    const [recipients, setRecipients] = useState<number | null>(null);
    const [checkingAudience, setCheckingAudience] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [sendNotification, setSendNotification] = useState(false);
    const [sendEmail, setSendEmail] = useState(false);
    const [closing, setClosing] = useState(false);
    const [closesAt, setClosesAt] = useState(toLocalInput(form?.closesAt ?? null));
    const [allowEdit, setAllowEdit] = useState(start?.allowEdit ?? false);
    const [allowMultiple, setAllowMultiple] = useState(start?.allowMultiple ?? false);
    const [rewardsEnabled, setRewardsEnabled] = useState(
        Boolean(form?.rewardPoints || rewardSurvey),
    );
    const [rewardPoints, setRewardPoints] = useState<number | string>(form?.rewardPoints || "");
    // Keyed by the schema's issue path, for example "questions.0.label".
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);
    const [savingTemplate, setSavingTemplate] = useState(false);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [responseCount, setResponseCount] = useState(form?.responseCount ?? 0);
    const [dirty, setDirty] = useState(Boolean(template || rewardSurvey));
    const [savedJustNow, setSavedJustNow] = useState(false);
    const [previewing, setPreviewing] = useState(false);
    const [previewAnswers, setPreviewAnswers] = useState<Record<string, AnswerValue>>({});

    const questionRefs = useRef<Record<string, HTMLElement | null>>({});
    const titleRef = useRef<HTMLInputElement | null>(null);
    const audienceRef = useRef<HTMLElement | null>(null);
    const optionInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

    const isDraft = !form || form.status === "Draft";
    const metadataReadOnly = form?.status === "Closed";
    const structureLocked = metadataReadOnly || (!isDraft && responseCount > 0);
    const busy = saving || savingTemplate || checkingAudience || publishing || deleting;
    // Team forms need editing (to replace a teammate) and one response per team.
    const hasTeam = questions.some((question) => question.type === "team");

    useEffect(() => {
        if (!dirty || saving || deleting || publishing) return;
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", onBeforeUnload);
        return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }, [dirty, saving, deleting, publishing]);

    function markDirty() {
        setDirty(true);
        setSavedJustNow(false);
    }

    function clearError(prefix: string) {
        setErrors((current) => {
            const keys = Object.keys(current).filter(
                (key) => key === prefix || key.startsWith(`${prefix}.`),
            );
            if (keys.length === 0) return current;
            const next = { ...current };
            for (const key of keys) delete next[key];
            return next;
        });
    }

    function changeQuestion(index: number, change: Partial<FormQuestion>) {
        setQuestions((current) =>
            current.map((question, i) => (i === index ? { ...question, ...change } : question)),
        );
        clearError(`questions.${index}`);
        markDirty();
    }

    function moveQuestion(index: number, step: -1 | 1) {
        setQuestions((current) => {
            const next = [...current];
            [next[index], next[index + step]] = [next[index + step], next[index]];
            return next;
        });
        setErrors({});
        markDirty();
    }

    function duplicateQuestion(index: number) {
        if (questions.length >= 50) return;
        const source = questions[index];
        const copy: FormQuestion = {
            ...source,
            id: crypto.randomUUID(),
            options: [...source.options],
            teamSize: source.teamSize ? { ...source.teamSize } : undefined,
        };
        setQuestions((current) => [
            ...current.slice(0, index + 1),
            copy,
            ...current.slice(index + 1),
        ]);
        markDirty();
    }

    function addQuestion() {
        const created = newQuestion();
        setQuestions((current) => [...current, created]);
        clearError("questions");
        markDirty();
        requestAnimationFrame(() => {
            const el = questionRefs.current[created.id];
            el?.scrollIntoView({ behavior: "smooth", block: "center" });
            el?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
        });
    }

    function addOptionAndFocus(questionIndex: number, questionId: string, insertAt: number) {
        const question = questions[questionIndex];
        const nextOptions = [
            ...question.options.slice(0, insertAt + 1),
            "",
            ...question.options.slice(insertAt + 1),
        ];
        changeQuestion(questionIndex, { options: nextOptions });
        requestAnimationFrame(() => {
            optionInputRefs.current[`${questionId}:${insertAt + 1}`]?.focus();
        });
    }

    function scrollToFirstError(nextErrors: Record<string, string>) {
        const firstKey = Object.keys(nextErrors)[0];
        if (!firstKey) return;
        if (firstKey === "title") {
            titleRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            titleRef.current?.focus({ preventScroll: true });
            return;
        }
        if (firstKey.startsWith("audience")) {
            audienceRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            return;
        }
        const match = /^questions\.(\d+)/.exec(firstKey);
        if (match) {
            const q = questions[Number(match[1])];
            const el = q ? questionRefs.current[q.id] : null;
            el?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
    }

    /** The form as on screen, or null after showing what needs fixing. */
    function readInput() {
        if (
            rewardsEnabled &&
            (typeof rewardPoints !== "number" ||
                !Number.isSafeInteger(rewardPoints) ||
                rewardPoints <= 0)
        ) {
            const nextErrors = { rewardPoints: "Enter a positive whole number of points." };
            setErrors(nextErrors);
            showError("Set the reward points");
            return null;
        }
        const parsed = formInputSchema.safeParse({
            title,
            description,
            // Options left over from a choice type are not kept on other types.
            questions: questions.map((question) => ({
                ...question,
                options: CHOICE_QUESTION_TYPES.includes(question.type) ? question.options : [],
                teamSize: question.type === "team" ? question.teamSize : undefined,
            })),
            audience,
            closesAt: closesAt ? new Date(closesAt).toISOString() : null,
            allowEdit: hasTeam || allowEdit,
            allowMultiple: !hasTeam && allowMultiple,
            rewardPoints: rewardsEnabled ? rewardPoints : 0,
        });
        if (!parsed.success) {
            const nextErrors = Object.fromEntries(
                parsed.error.issues.map((issue) => [issue.path.join("."), issue.message]),
            );
            setErrors(nextErrors);
            showError("Check the highlighted fields", parsed.error.issues[0]?.message);
            scrollToFirstError(nextErrors);
            return null;
        }
        setErrors({});
        return parsed.data;
    }

    async function keepAsTemplate() {
        const input = readInput();
        if (!input) return;
        setSavingTemplate(true);
        try {
            await saveTemplate(input);
            showSuccess("Template saved", "Find it under New form.");
        } catch (err) {
            showError("Could not save the template", errorMessage(err));
        } finally {
            setSavingTemplate(false);
        }
    }

    /** Saves the current form in-place; returns its id, or null when it could not be saved. */
    async function save(notify = true): Promise<string | null> {
        const input = readInput();
        if (!input) return null;
        setSaving(true);
        try {
            const isNew = !draftId;
            const saved = draftId ? await updateForm(draftId, input) : await createForm(input);
            setDraftId(saved.form.id);
            setDirty(false);
            setSavedJustNow(true);
            if (notify) {
                showSuccess(
                    isDraft ? "Draft saved" : "Changes saved",
                    isDraft
                        ? "You can continue editing or publish when ready."
                        : "Your published form is up to date.",
                );
            }
            if (isNew && notify) {
                navigate(`/forms/${saved.form.id}/edit`, { replace: true });
            }
            return saved.form.id;
        } catch (err) {
            if (err instanceof ApiError && err.code === "FORM_STRUCTURE_LOCKED" && draftId) {
                try {
                    const { form: latest } = await getForm(draftId);
                    setResponseCount(latest.responseCount ?? 1);
                    setQuestions(latest.questions);
                    setAudience(latest.audience);
                    setAllowEdit(latest.allowEdit);
                    setAllowMultiple(latest.allowMultiple);
                    setRewardsEnabled((latest.rewardPoints ?? 0) > 0);
                    setRewardPoints(latest.rewardPoints || "");
                    showError(
                        "A response arrived while you were editing",
                        "Questions, audience and response rules were restored to their saved version. Your title, description and closing date edits are still here; save them again.",
                    );
                } catch {
                    showError("Reload this form before saving", errorMessage(err));
                }
                return null;
            }
            showError("Could not save the form", errorMessage(err));
            return null;
        } finally {
            setSaving(false);
        }
    }

    // Publishing sends what is on screen, so it saves first.
    async function askToPublish() {
        if (questions.length === 0) {
            const nextErrors = { questions: "Add at least one question before publishing." };
            setErrors(nextErrors);
            showError("Add at least one question first");
            return;
        }
        if (!audience) {
            const nextErrors = { audience: "Choose who can answer before publishing." };
            setErrors(nextErrors);
            showError("Choose who can answer first");
            scrollToFirstError(nextErrors);
            return;
        }
        setCheckingAudience(true);
        try {
            const id = await save(false);
            if (!id) return;
            const { count, problem } = await getAudienceSummary(id);
            if (problem) showError("Not ready to publish", problem);
            else setRecipients(count);
        } catch (err) {
            showError("Could not check the audience", errorMessage(err));
        } finally {
            setCheckingAudience(false);
        }
    }

    async function publish() {
        if (!draftId) return;
        setPublishing(true);
        try {
            await publishForm(draftId, { notify: sendNotification, email: sendEmail });
            setDirty(false);
            showSuccess("Form published", "Copy the link to share it.");
            setRecipients(null);
            if (form) onChanged();
            else navigate(`/forms/${draftId}/edit`, { replace: true });
        } catch (err) {
            showError("Could not publish the form", errorMessage(err));
        } finally {
            setPublishing(false);
        }
    }

    async function close() {
        if (!form) return;
        try {
            await closeForm(form.id);
            showSuccess("Form closed");
            onChanged();
        } catch (err) {
            showError("Could not close the form", errorMessage(err));
        }
    }

    async function remove() {
        if (!draftId) return;
        setDeleting(true);
        try {
            await deleteForm(draftId);
            setDirty(false);
            showSuccess("Draft deleted");
            navigate("/forms", { replace: true });
        } catch (err) {
            showError("Could not delete the form", errorMessage(err));
            setDeleting(false);
        }
    }

    const responseSettingsSummary = [
        closesAt ? `Closes ${formatDateTime(new Date(closesAt).toISOString())}` : "No close date",
        hasTeam || allowEdit ? "Editable" : null,
        !hasTeam && allowMultiple ? "Multiple responses" : "Single response",
    ]
        .filter(Boolean)
        .join(" · ");

    return (
        <Stack gap={16}>
            <div className="form-toolbar form-toolbar-sticky">
                <Group gap={12}>
                    <FormsBrand />
                    <StatusBadge status={form?.status ?? "Draft"} />
                    {!metadataReadOnly && (
                        <Text size="xs" c={dirty ? "orange.7" : "dimmed"} fw={dirty ? 600 : 400}>
                            {dirty
                                ? "Unsaved changes"
                                : savedJustNow
                                  ? "Saved"
                                  : form
                                    ? `Saved ${formatDateTime(form.updatedAt)}`
                                    : ""}
                        </Text>
                    )}
                </Group>
                <Group gap={8} className="form-toolbar-actions">
                    <Button
                        variant="subtle"
                        color="gray"
                        leftSection={<IconEye size={16} />}
                        onClick={() => {
                            setPreviewAnswers({});
                            setPreviewing(true);
                        }}
                    >
                        Preview
                    </Button>
                    {!metadataReadOnly && (
                        <>
                            <Button
                                variant={isDraft ? "default" : "filled"}
                                loading={saving && !checkingAudience}
                                disabled={busy}
                                onClick={() => void save(true)}
                            >
                                {isDraft ? "Save draft" : "Save changes"}
                            </Button>
                            {isDraft && (
                                <Button
                                    leftSection={<IconSend size={16} />}
                                    loading={checkingAudience}
                                    disabled={busy}
                                    onClick={() => void askToPublish()}
                                >
                                    Publish form
                                </Button>
                            )}
                        </>
                    )}
                    <Menu position="bottom-end" width={220} shadow="md">
                        <Menu.Target>
                            <ActionIcon
                                variant="default"
                                size={36}
                                loading={savingTemplate}
                                disabled={busy}
                                aria-label="More form actions"
                                title="More form actions"
                            >
                                <IconDots size={20} />
                            </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                            <Menu.Item
                                leftSection={<IconTemplate size={16} />}
                                onClick={() => void keepAsTemplate()}
                                disabled={busy}
                            >
                                Save as template
                            </Menu.Item>
                            {draftId && isDraft && (
                                <>
                                    <Menu.Divider />
                                    <Menu.Item
                                        color="red"
                                        leftSection={<IconTrash size={16} />}
                                        onClick={() => setConfirmingDelete(true)}
                                        disabled={busy}
                                    >
                                        Delete draft
                                    </Menu.Item>
                                </>
                            )}
                        </Menu.Dropdown>
                    </Menu>
                </Group>
            </div>
            {form && form.status !== "Draft" && (
                <FormShareCard form={{ ...form, responseCount }} onClose={() => setClosing(true)} />
            )}

            <fieldset className="form-editor-grid" disabled={busy} aria-label="Form content">
                <Stack gap={0} className="form-editor-content">
                    <section className="form-editor-intro">
                        <Stack gap={12}>
                            <TextInput
                                ref={titleRef}
                                label="Title"
                                placeholder="e.g. Semester feedback"
                                required
                                value={title}
                                onChange={(event) => {
                                    setTitle(event.currentTarget.value);
                                    clearError("title");
                                    markDirty();
                                }}
                                error={errors.title}
                                disabled={metadataReadOnly}
                            />
                            <Textarea
                                label="Description"
                                placeholder="Tell your audience what this form is for."
                                autosize
                                minRows={2}
                                value={description}
                                onChange={(event) => {
                                    setDescription(event.currentTarget.value);
                                    clearError("description");
                                    markDirty();
                                }}
                                error={errors.description}
                                disabled={metadataReadOnly}
                            />
                        </Stack>
                    </section>

                    <Group justify="space-between" className="form-section-heading">
                        <Text component="h2" m={0} size="md" fw={600}>
                            Questions ({questions.length})
                        </Text>
                        <Button
                            variant="subtle"
                            leftSection={<IconPlus size={16} />}
                            disabled={structureLocked || busy || questions.length >= 50}
                            onClick={addQuestion}
                        >
                            Add question
                        </Button>
                    </Group>
                    {questions.length === 0 && (
                        <Stack gap={8} align="flex-start" className="form-questions-empty">
                            <div>
                                <Text size="sm" fw={600}>
                                    Start with your first question
                                </Text>
                                <Text size="sm" c="dimmed">
                                    Add questions to collect text, choices, ratings, files or team
                                    sign-ups.
                                </Text>
                            </div>
                            <Button
                                variant="light"
                                size="xs"
                                leftSection={<IconPlus size={15} />}
                                disabled={structureLocked || busy}
                                onClick={addQuestion}
                            >
                                Add first question
                            </Button>
                        </Stack>
                    )}
                    {errors.questions && (
                        <Text size="sm" c="red" role="alert" mb={8}>
                            {errors.questions}
                        </Text>
                    )}

                    {questions.map((question, index) => {
                        const isChoice = CHOICE_QUESTION_TYPES.includes(question.type);
                        const path = `questions.${index}`;
                        const hasQuestionError = Object.keys(errors).some(
                            (key) => key === path || key.startsWith(`${path}.`),
                        );
                        return (
                            <section
                                key={question.id}
                                ref={(el) => {
                                    questionRefs.current[question.id] = el;
                                }}
                                className={`form-editor-question${hasQuestionError ? " has-error" : ""}`}
                            >
                                <Stack gap={12}>
                                    <Group justify="space-between" wrap="wrap" gap={8}>
                                        <Group gap={8}>
                                            <Text fw={600}>Question {index + 1}</Text>
                                            {question.required && (
                                                <Badge size="xs" variant="light" color="brand">
                                                    Required
                                                </Badge>
                                            )}
                                        </Group>
                                        <Group gap={4}>
                                            <Switch
                                                label="Required"
                                                labelPosition="left"
                                                size="xs"
                                                mr={8}
                                                checked={question.required}
                                                onChange={(event) =>
                                                    changeQuestion(index, {
                                                        required: event.currentTarget.checked,
                                                    })
                                                }
                                                disabled={structureLocked}
                                            />
                                            <Tooltip label="Duplicate question">
                                                <ActionIcon
                                                    variant="subtle"
                                                    color="gray"
                                                    aria-label={`Duplicate question ${index + 1}`}
                                                    disabled={
                                                        structureLocked || questions.length >= 50
                                                    }
                                                    onClick={() => duplicateQuestion(index)}
                                                >
                                                    <IconCopy size={16} />
                                                </ActionIcon>
                                            </Tooltip>
                                            <Tooltip label="Move up">
                                                <ActionIcon
                                                    variant="subtle"
                                                    color="gray"
                                                    aria-label={`Move question ${index + 1} up`}
                                                    disabled={structureLocked || index === 0}
                                                    onClick={() => moveQuestion(index, -1)}
                                                >
                                                    <IconArrowUp size={16} />
                                                </ActionIcon>
                                            </Tooltip>
                                            <Tooltip label="Move down">
                                                <ActionIcon
                                                    variant="subtle"
                                                    color="gray"
                                                    aria-label={`Move question ${index + 1} down`}
                                                    disabled={
                                                        structureLocked ||
                                                        index === questions.length - 1
                                                    }
                                                    onClick={() => moveQuestion(index, 1)}
                                                >
                                                    <IconArrowDown size={16} />
                                                </ActionIcon>
                                            </Tooltip>
                                            <Tooltip label="Remove question">
                                                <ActionIcon
                                                    variant="subtle"
                                                    color="red"
                                                    aria-label={`Remove question ${index + 1}`}
                                                    disabled={structureLocked}
                                                    onClick={() => {
                                                        setQuestions((current) =>
                                                            current.filter((_, i) => i !== index),
                                                        );
                                                        setErrors({});
                                                        markDirty();
                                                    }}
                                                >
                                                    <IconTrash size={16} />
                                                </ActionIcon>
                                            </Tooltip>
                                        </Group>
                                    </Group>
                                    <div className="form-question-fields">
                                        <TextInput
                                            label="Question"
                                            placeholder="Ask your question…"
                                            value={question.label}
                                            onChange={(event) =>
                                                changeQuestion(index, {
                                                    label: event.currentTarget.value,
                                                })
                                            }
                                            error={errors[`${path}.label`]}
                                            disabled={structureLocked}
                                        />
                                        <Select
                                            label="Answer type"
                                            data={TYPE_OPTIONS}
                                            value={question.type}
                                            allowDeselect={false}
                                            onChange={(value) => {
                                                const type = value as QuestionType;
                                                changeQuestion(index, {
                                                    type,
                                                    teamSize:
                                                        type === "team"
                                                            ? { min: 2, max: 4 }
                                                            : undefined,
                                                    options:
                                                        CHOICE_QUESTION_TYPES.includes(type) &&
                                                        question.options.length === 0
                                                            ? ["", ""]
                                                            : question.options,
                                                });
                                            }}
                                            disabled={structureLocked}
                                        />
                                    </div>
                                    {isChoice && (
                                        <Stack gap={8}>
                                            {question.options.map((option, optionIndex) => (
                                                <Group
                                                    key={optionIndex}
                                                    align="flex-start"
                                                    wrap="nowrap"
                                                >
                                                    <TextInput
                                                        ref={(el) => {
                                                            optionInputRefs.current[
                                                                `${question.id}:${optionIndex}`
                                                            ] = el;
                                                        }}
                                                        style={{ flex: 1 }}
                                                        aria-label={`Option ${optionIndex + 1}`}
                                                        placeholder={`Option ${optionIndex + 1} (Enter to add next)`}
                                                        value={option}
                                                        onChange={(event) => {
                                                            const value = event.currentTarget.value;
                                                            changeQuestion(index, {
                                                                options: question.options.map(
                                                                    (o, i) =>
                                                                        i === optionIndex
                                                                            ? value
                                                                            : o,
                                                                ),
                                                            });
                                                        }}
                                                        onKeyDown={(event) => {
                                                            if (
                                                                event.key === "Enter" &&
                                                                !structureLocked
                                                            ) {
                                                                event.preventDefault();
                                                                addOptionAndFocus(
                                                                    index,
                                                                    question.id,
                                                                    optionIndex,
                                                                );
                                                            }
                                                        }}
                                                        error={
                                                            errors[`${path}.options.${optionIndex}`]
                                                        }
                                                        disabled={structureLocked}
                                                    />
                                                    <ActionIcon
                                                        variant="subtle"
                                                        color="gray"
                                                        mt={6}
                                                        aria-label={`Remove option ${optionIndex + 1}`}
                                                        disabled={structureLocked}
                                                        onClick={() =>
                                                            changeQuestion(index, {
                                                                options: question.options.filter(
                                                                    (_, i) => i !== optionIndex,
                                                                ),
                                                            })
                                                        }
                                                    >
                                                        <IconX size={16} />
                                                    </ActionIcon>
                                                </Group>
                                            ))}
                                            {errors[`${path}.options`] && (
                                                <Text size="xs" c="red">
                                                    {errors[`${path}.options`]}
                                                </Text>
                                            )}
                                            <Button
                                                variant="subtle"
                                                size="compact-sm"
                                                w="fit-content"
                                                leftSection={<IconPlus size={14} />}
                                                disabled={structureLocked}
                                                onClick={() =>
                                                    addOptionAndFocus(
                                                        index,
                                                        question.id,
                                                        question.options.length - 1,
                                                    )
                                                }
                                            >
                                                Add option
                                            </Button>
                                        </Stack>
                                    )}
                                    {question.type === "team" && (
                                        <Group grow align="flex-start">
                                            {(["min", "max"] as const).map((bound) => (
                                                <NumberInput
                                                    key={bound}
                                                    label={
                                                        bound === "min"
                                                            ? "Smallest team"
                                                            : "Largest team"
                                                    }
                                                    description="Including the person submitting"
                                                    min={2}
                                                    max={20}
                                                    allowDecimal={false}
                                                    value={question.teamSize?.[bound] ?? ""}
                                                    onChange={(value) =>
                                                        changeQuestion(index, {
                                                            teamSize: {
                                                                ...(question.teamSize ?? {
                                                                    min: 2,
                                                                    max: 4,
                                                                }),
                                                                [bound]: Number(value),
                                                            },
                                                        })
                                                    }
                                                    error={errors[`${path}.teamSize.${bound}`]}
                                                    disabled={structureLocked}
                                                />
                                            ))}
                                        </Group>
                                    )}
                                    {question.type === "file" && (
                                        <Text size="xs" c="dimmed">
                                            One file up to 5 MB: documents, images, text or zip.
                                        </Text>
                                    )}
                                    <QuestionTypeStub type={question.type} />
                                </Stack>
                            </section>
                        );
                    })}

                    {questions.length > 0 && !structureLocked && (
                        <div className="form-editor-add-footer">
                            <Button
                                variant="light"
                                leftSection={<IconPlus size={16} />}
                                disabled={questions.length >= 50}
                                onClick={addQuestion}
                            >
                                Add question
                            </Button>
                        </div>
                    )}
                </Stack>

                <Stack
                    gap={16}
                    component="aside"
                    className="form-editor-settings"
                    aria-label="Audience and form settings"
                >
                    <div className="form-editor-settings-sticky">
                        <Stack gap={16}>
                            <section ref={audienceRef}>
                                <FormAudienceFields
                                    value={audience}
                                    ownerRole={ownerRole}
                                    onChange={(next) => {
                                        setAudience(next);
                                        clearError("audience");
                                        markDirty();
                                    }}
                                    errors={errors}
                                    disabled={structureLocked}
                                />
                            </section>

                            {(maySetRewards || rewardsEnabled) && (
                                <section className="form-settings-panel">
                                    <Stack gap={12} py={16}>
                                        <Switch
                                            label="Award reward points"
                                            description="Students earn points once for their first valid submission. They can spend them on sponsor vouchers."
                                            checked={rewardsEnabled}
                                            onChange={(event) => {
                                                setRewardsEnabled(event.currentTarget.checked);
                                                clearError("rewardPoints");
                                                markDirty();
                                            }}
                                            disabled={structureLocked || !maySetRewards}
                                        />
                                        {rewardsEnabled && (
                                            <NumberInput
                                                label="Points per student"
                                                required
                                                min={1}
                                                allowDecimal={false}
                                                allowNegative={false}
                                                value={rewardPoints}
                                                onChange={(value) => {
                                                    setRewardPoints(value);
                                                    clearError("rewardPoints");
                                                    markDirty();
                                                }}
                                                error={errors.rewardPoints}
                                                disabled={structureLocked || !maySetRewards}
                                            />
                                        )}
                                        {rewardsEnabled && hasTeam && (
                                            <Text size="xs" c="dimmed">
                                                For a team form, only the student submitting the
                                                response earns points.
                                            </Text>
                                        )}
                                        {structureLocked && rewardsEnabled && (
                                            <Text size="xs" c="dimmed">
                                                Reward points are locked after responses arrive.
                                            </Text>
                                        )}
                                    </Stack>
                                </section>
                            )}
                            <section className="form-settings-panel">
                                <Accordion multiple defaultValue={[]}>
                                    <Accordion.Item value="settings">
                                        <Accordion.Control>
                                            <div>
                                                <Text size="sm" fw={600}>
                                                    Response settings
                                                </Text>
                                                <Text size="xs" c="dimmed" fw={400}>
                                                    {responseSettingsSummary}
                                                </Text>
                                            </div>
                                        </Accordion.Control>
                                        <Accordion.Panel>
                                            <Stack gap={12}>
                                                <TextInput
                                                    type="datetime-local"
                                                    label="Closes at"
                                                    description="Leave empty to keep the form open until you close it."
                                                    value={closesAt}
                                                    onChange={(event) => {
                                                        setClosesAt(event.currentTarget.value);
                                                        markDirty();
                                                    }}
                                                    disabled={metadataReadOnly}
                                                />
                                                <Switch
                                                    label="Respondents can edit their response until the form closes"
                                                    checked={hasTeam || allowEdit}
                                                    onChange={(event) => {
                                                        setAllowEdit(event.currentTarget.checked);
                                                        markDirty();
                                                    }}
                                                    disabled={structureLocked || hasTeam}
                                                />
                                                <Switch
                                                    label="Respondents can submit more than once"
                                                    checked={!hasTeam && allowMultiple}
                                                    onChange={(event) => {
                                                        setAllowMultiple(
                                                            event.currentTarget.checked,
                                                        );
                                                        markDirty();
                                                    }}
                                                    disabled={structureLocked || hasTeam}
                                                />
                                            </Stack>
                                        </Accordion.Panel>
                                    </Accordion.Item>
                                </Accordion>
                            </section>
                        </Stack>
                    </div>
                </Stack>
            </fieldset>

            <Modal
                opened={previewing}
                onClose={() => setPreviewing(false)}
                title="Form preview"
                size={760}
                centered
            >
                <Stack gap={16}>
                    <Alert color="brand" variant="light">
                        Interactive preview of how respondents will see this form. Answers entered
                        here are not saved.
                    </Alert>
                    <div className="form-preview-modal-doc">
                        <header className="form-response-intro">
                            <Stack gap={8}>
                                <Text fw={700} fz={26} lh={1.15}>
                                    {title.trim() || "Untitled form"}
                                </Text>
                                {description.trim() && (
                                    <Text
                                        size="sm"
                                        c="dimmed"
                                        className="form-response-description"
                                    >
                                        {description}
                                    </Text>
                                )}
                                <Group gap={8} wrap="wrap">
                                    {closesAt && (
                                        <Badge
                                            variant="light"
                                            color="gray"
                                            leftSection={<IconClock size={13} />}
                                        >
                                            Closes{" "}
                                            {formatDateTime(new Date(closesAt).toISOString())}
                                        </Badge>
                                    )}
                                    {rewardsEnabled && Number(rewardPoints) > 0 && (
                                        <Badge
                                            variant="light"
                                            color="brand"
                                            leftSection={<IconGift size={13} />}
                                        >
                                            {rewardPoints} reward pts
                                        </Badge>
                                    )}
                                </Group>
                            </Stack>
                        </header>
                        {questions.length === 0 ? (
                            <Text size="sm" c="dimmed" py={16}>
                                No questions added yet.
                            </Text>
                        ) : (
                            <div className="form-response-fields">
                                {questions.map((question, index) => (
                                    <div key={question.id} className="form-response-question">
                                        <QuestionField
                                            question={question}
                                            index={index}
                                            value={previewAnswers[question.id]}
                                            onChange={(val) =>
                                                setPreviewAnswers((curr) => ({
                                                    ...curr,
                                                    [question.id]: val,
                                                }))
                                            }
                                            fileNames={{}}
                                            uploading={false}
                                            onUpload={() => {}}
                                            readOnlyPreview
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setPreviewing(false)}>
                            Close preview
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            <Modal
                opened={recipients !== null}
                onClose={() => {
                    if (!publishing) setRecipients(null);
                }}
                closeOnEscape={!publishing}
                closeOnClickOutside={!publishing}
                withCloseButton={!publishing}
                title="Publish this form?"
            >
                <Stack gap="md">
                    <Text size="sm">
                        <strong>{recipients === 1 ? "1 person" : `${recipients} people`}</strong>{" "}
                        will be able to answer it. You can edit all fields until the first response
                        arrives. After that, only the title, description and closing date can
                        change.
                    </Text>
                    <Stack gap={8} className="form-publish-notify-box">
                        <Text size="xs" fw={600} c="dimmed">
                            Notify audience (optional)
                        </Text>
                        <Checkbox
                            label="Send an in-app notification"
                            checked={sendNotification}
                            disabled={publishing}
                            onChange={(event) => setSendNotification(event.currentTarget.checked)}
                        />
                        <Checkbox
                            label={`Email the link (${recipients ?? 0} ${recipients === 1 ? "email" : "emails"})`}
                            checked={sendEmail}
                            disabled={publishing}
                            onChange={(event) => setSendEmail(event.currentTarget.checked)}
                        />
                    </Stack>
                    <Group justify="flex-end">
                        <Button
                            variant="default"
                            disabled={publishing}
                            onClick={() => setRecipients(null)}
                        >
                            Cancel
                        </Button>
                        <Button loading={publishing} onClick={() => void publish()}>
                            Publish
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            <Modal opened={closing} onClose={() => setClosing(false)} title="Close this form?">
                <Stack gap="md">
                    <Text size="sm">No more responses will be accepted. It can't be reopened.</Text>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setClosing(false)}>
                            Cancel
                        </Button>
                        <Button color="red" onClick={() => void close()}>
                            Close form
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            <Modal
                opened={confirmingDelete}
                onClose={() => setConfirmingDelete(false)}
                title="Delete this draft?"
            >
                <Stack gap="md">
                    <Text size="sm">This cannot be undone.</Text>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setConfirmingDelete(false)}>
                            Cancel
                        </Button>
                        <Button color="red" loading={deleting} onClick={() => void remove()}>
                            Delete
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
