import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import {
    ActionIcon,
    Button,
    Checkbox,
    Group,
    Modal,
    NumberInput,
    Paper,
    Select,
    Stack,
    Switch,
    Text,
    TextInput,
    Textarea,
} from "@mantine/core";
import { IconArrowDown, IconArrowUp, IconPlus, IconTrash, IconX } from "@tabler/icons-react";
import {
    CHOICE_QUESTION_TYPES,
    FORM_CREATOR_ROLES,
    formInputSchema,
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
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { errorMessage } from "../utils/errors.ts";
import { showError, showSuccess } from "../utils/feedback.ts";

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
            <Stack gap={16} w="100%" maw={820} mx="auto">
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
    // A new form may start from a template, passed along by the "New form" dialog.
    const location = useLocation();
    const template = form
        ? undefined
        : (location.state as { template?: Omit<FormTemplate, "id"> } | null)?.template;
    const start = form ?? template;
    const [title, setTitle] = useState(start?.title ?? "");
    const [description, setDescription] = useState(start?.description ?? "");
    const [questions, setQuestions] = useState<FormQuestion[]>(start?.questions ?? []);
    const [audience, setAudience] = useState<FormAudience | null>(form?.audience ?? null);
    // Set while the publish confirmation is open.
    const [recipients, setRecipients] = useState<number | null>(null);
    const [publishing, setPublishing] = useState(false);
    const [sendNotification, setSendNotification] = useState(false);
    const [sendEmail, setSendEmail] = useState(false);
    const [closing, setClosing] = useState(false);
    const [closesAt, setClosesAt] = useState(toLocalInput(form?.closesAt ?? null));
    const [allowEdit, setAllowEdit] = useState(start?.allowEdit ?? false);
    const [allowMultiple, setAllowMultiple] = useState(start?.allowMultiple ?? false);
    // Keyed by the schema's issue path, for example "questions.0.label".
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const readOnly = form !== null && form.status !== "Draft";
    // Team forms need editing (to replace a teammate) and one response per team.
    const hasTeam = questions.some((question) => question.type === "team");

    function changeQuestion(index: number, change: Partial<FormQuestion>) {
        setQuestions((current) =>
            current.map((question, i) => (i === index ? { ...question, ...change } : question)),
        );
        setErrors({});
    }

    function moveQuestion(index: number, step: -1 | 1) {
        setQuestions((current) => {
            const next = [...current];
            [next[index], next[index + step]] = [next[index + step], next[index]];
            return next;
        });
        setErrors({});
    }

    /** The form as on screen, or null after showing what needs fixing. */
    function readInput() {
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
        });
        if (!parsed.success) {
            setErrors(
                Object.fromEntries(
                    parsed.error.issues.map((issue) => [issue.path.join("."), issue.message]),
                ),
            );
            showError("Check the highlighted fields", parsed.error.issues[0]?.message);
            return null;
        }
        setErrors({});
        return parsed.data;
    }

    async function keepAsTemplate() {
        const input = readInput();
        if (!input) return;
        try {
            await saveTemplate(input);
            showSuccess("Template saved", "Find it under New form.");
        } catch (err) {
            showError("Could not save the template", errorMessage(err));
        }
    }

    /** Saves the draft; returns its id, or null when it could not be saved. */
    async function save(announce = true): Promise<string | null> {
        const input = readInput();
        if (!input) return null;
        setSaving(true);
        try {
            const saved = form ? await updateForm(form.id, input) : await createForm(input);
            if (!form) navigate(`/forms/${saved.form.id}/edit`, { replace: true });
            if (announce) showSuccess("Draft saved");
            return saved.form.id;
        } catch (err) {
            showError("Could not save the form", errorMessage(err));
            return null;
        } finally {
            setSaving(false);
        }
    }

    // Publishing sends what is on screen, so it saves first.
    async function askToPublish() {
        const id = await save(false);
        if (!id) return;
        try {
            const { count, problem } = await getAudienceSummary(id);
            if (problem) showError("Not ready to publish", problem);
            else if (questions.length === 0) showError("Add at least one question first");
            else setRecipients(count);
        } catch (err) {
            showError("Could not check the audience", errorMessage(err));
        }
    }

    async function publish() {
        if (!form) return;
        setPublishing(true);
        try {
            await publishForm(form.id, { notify: sendNotification, email: sendEmail });
            showSuccess("Form published", "Copy the link to share it.");
            onChanged();
        } catch (err) {
            showError("Could not publish the form", errorMessage(err));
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
        if (!form) return;
        setDeleting(true);
        try {
            await deleteForm(form.id);
            showSuccess("Draft deleted");
            navigate("/forms", { replace: true });
        } catch (err) {
            showError("Could not delete the form", errorMessage(err));
            setDeleting(false);
        }
    }

    return (
        <Stack gap={16}>
            {form && form.status !== "Draft" && (
                <FormShareCard form={form} onClose={() => setClosing(true)} />
            )}

            <Paper p={20}>
                <Stack gap={12}>
                    <TextInput
                        label="Title"
                        required
                        value={title}
                        onChange={(event) => {
                            setTitle(event.currentTarget.value);
                            setErrors({});
                        }}
                        error={errors.title}
                        disabled={readOnly}
                    />
                    <Textarea
                        label="Description"
                        autosize
                        minRows={2}
                        value={description}
                        onChange={(event) => setDescription(event.currentTarget.value)}
                        error={errors.description}
                        disabled={readOnly}
                    />
                </Stack>
            </Paper>

            {questions.map((question, index) => {
                const isChoice = CHOICE_QUESTION_TYPES.includes(question.type);
                const path = `questions.${index}`;
                return (
                    <Paper key={question.id} p={20}>
                        <Stack gap={12}>
                            <Group justify="space-between">
                                <Text fw={600}>Question {index + 1}</Text>
                                <Group gap={4}>
                                    <ActionIcon
                                        variant="subtle"
                                        color="gray"
                                        aria-label={`Move question ${index + 1} up`}
                                        disabled={readOnly || index === 0}
                                        onClick={() => moveQuestion(index, -1)}
                                    >
                                        <IconArrowUp size={16} />
                                    </ActionIcon>
                                    <ActionIcon
                                        variant="subtle"
                                        color="gray"
                                        aria-label={`Move question ${index + 1} down`}
                                        disabled={readOnly || index === questions.length - 1}
                                        onClick={() => moveQuestion(index, 1)}
                                    >
                                        <IconArrowDown size={16} />
                                    </ActionIcon>
                                    <ActionIcon
                                        variant="subtle"
                                        color="red"
                                        aria-label={`Remove question ${index + 1}`}
                                        disabled={readOnly}
                                        onClick={() => {
                                            setQuestions((current) =>
                                                current.filter((_, i) => i !== index),
                                            );
                                            setErrors({});
                                        }}
                                    >
                                        <IconTrash size={16} />
                                    </ActionIcon>
                                </Group>
                            </Group>
                            <Group align="flex-start" grow>
                                <TextInput
                                    label="Question"
                                    value={question.label}
                                    onChange={(event) =>
                                        changeQuestion(index, { label: event.currentTarget.value })
                                    }
                                    error={errors[`${path}.label`]}
                                    disabled={readOnly}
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
                                                type === "team" ? { min: 2, max: 4 } : undefined,
                                            options:
                                                CHOICE_QUESTION_TYPES.includes(type) &&
                                                question.options.length === 0
                                                    ? ["", ""]
                                                    : question.options,
                                        });
                                    }}
                                    disabled={readOnly}
                                />
                            </Group>
                            {isChoice && (
                                <Stack gap={8}>
                                    {question.options.map((option, optionIndex) => (
                                        <Group key={optionIndex} align="flex-start" wrap="nowrap">
                                            <TextInput
                                                style={{ flex: 1 }}
                                                aria-label={`Option ${optionIndex + 1}`}
                                                placeholder={`Option ${optionIndex + 1}`}
                                                value={option}
                                                onChange={(event) => {
                                                    const value = event.currentTarget.value;
                                                    changeQuestion(index, {
                                                        options: question.options.map((o, i) =>
                                                            i === optionIndex ? value : o,
                                                        ),
                                                    });
                                                }}
                                                error={errors[`${path}.options.${optionIndex}`]}
                                                disabled={readOnly}
                                            />
                                            <ActionIcon
                                                variant="subtle"
                                                color="gray"
                                                mt={6}
                                                aria-label={`Remove option ${optionIndex + 1}`}
                                                disabled={readOnly}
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
                                        disabled={readOnly}
                                        onClick={() =>
                                            changeQuestion(index, {
                                                options: [...question.options, ""],
                                            })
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
                                                bound === "min" ? "Smallest team" : "Largest team"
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
                                            disabled={readOnly}
                                        />
                                    ))}
                                </Group>
                            )}
                            {question.type === "file" && (
                                <Text size="xs" c="dimmed">
                                    One file up to 5 MB: documents, images, text or zip.
                                </Text>
                            )}
                            <Switch
                                label="Required"
                                checked={question.required}
                                onChange={(event) =>
                                    changeQuestion(index, { required: event.currentTarget.checked })
                                }
                                disabled={readOnly}
                            />
                        </Stack>
                    </Paper>
                );
            })}

            <Button
                variant="light"
                w="fit-content"
                leftSection={<IconPlus size={16} />}
                disabled={readOnly || questions.length >= 50}
                onClick={() => setQuestions((current) => [...current, newQuestion()])}
            >
                Add question
            </Button>

            <Paper p={20}>
                <FormAudienceFields
                    value={audience}
                    ownerRole={ownerRole}
                    onChange={(next) => {
                        setAudience(next);
                        setErrors({});
                    }}
                    errors={errors}
                    disabled={readOnly}
                />
            </Paper>

            <Paper p={20}>
                <Stack gap={12}>
                    <Text fw={600}>Settings</Text>
                    <TextInput
                        type="datetime-local"
                        label="Closes at"
                        description="Leave empty to keep the form open until you close it."
                        value={closesAt}
                        onChange={(event) => setClosesAt(event.currentTarget.value)}
                        disabled={readOnly}
                    />
                    <Switch
                        label="Respondents can edit their response until the form closes"
                        checked={hasTeam || allowEdit}
                        onChange={(event) => setAllowEdit(event.currentTarget.checked)}
                        disabled={readOnly || hasTeam}
                    />
                    <Switch
                        label="Respondents can submit more than once"
                        checked={!hasTeam && allowMultiple}
                        onChange={(event) => setAllowMultiple(event.currentTarget.checked)}
                        disabled={readOnly || hasTeam}
                    />
                </Stack>
            </Paper>

            {!readOnly && (
                <Paper p={20}>
                    <Stack gap={12}>
                        <Text fw={600}>When you publish</Text>
                        <Checkbox
                            label="Notify the audience in the app"
                            checked={sendNotification}
                            onChange={(event) => setSendNotification(event.currentTarget.checked)}
                        />
                        <Checkbox
                            label="Email the link to the audience"
                            checked={sendEmail}
                            onChange={(event) => setSendEmail(event.currentTarget.checked)}
                        />
                    </Stack>
                </Paper>
            )}

            <Group justify="space-between">
                {form ? (
                    <Button
                        variant="subtle"
                        color="red"
                        disabled={readOnly}
                        onClick={() => setConfirmingDelete(true)}
                    >
                        Delete draft
                    </Button>
                ) : (
                    <span />
                )}
                <Group>
                    <Button variant="subtle" onClick={() => void keepAsTemplate()}>
                        Save as template
                    </Button>
                    <Button
                        variant="default"
                        loading={saving}
                        disabled={readOnly}
                        onClick={() => void save()}
                    >
                        Save draft
                    </Button>
                    <Button
                        disabled={readOnly || !form || saving}
                        title={form ? undefined : "Save the draft first"}
                        onClick={() => void askToPublish()}
                    >
                        Publish
                    </Button>
                </Group>
            </Group>

            <Modal
                opened={recipients !== null}
                onClose={() => setRecipients(null)}
                title="Publish this form?"
            >
                <Stack gap="md">
                    <Text size="sm">
                        {recipients === 1 ? "1 person" : `${recipients} people`} will be able to
                        answer it. You can't edit a form after publishing it.
                    </Text>
                    <Text size="sm">
                        {sendNotification && sendEmail
                            ? `They will get an in-app notification and an email (${recipients} emails).`
                            : sendNotification
                              ? "They will get an in-app notification."
                              : sendEmail
                                ? `They will get an email (${recipients} emails).`
                                : "No notification or email will be sent. Share the link yourself."}
                    </Text>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setRecipients(null)}>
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
