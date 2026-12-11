import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import {
    Accordion,
    ActionIcon,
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
} from "@mantine/core";
import {
    IconArrowDown,
    IconArrowUp,
    IconDots,
    IconPlus,
    IconSend,
    IconTemplate,
    IconTrash,
    IconX,
} from "@tabler/icons-react";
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
import { FormsBrand } from "../components/forms/FormsBrand.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import { useLoad } from "../hooks/useLoad.ts";
import { errorMessage } from "../utils/errors.ts";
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
    const isDraft = !form || form.status === "Draft";
    const metadataReadOnly = form?.status === "Closed";
    const structureLocked = metadataReadOnly || (!isDraft && responseCount > 0);
    const busy = saving || savingTemplate || checkingAudience || publishing || deleting;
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
        if (
            rewardsEnabled &&
            (typeof rewardPoints !== "number" ||
                !Number.isSafeInteger(rewardPoints) ||
                rewardPoints <= 0)
        ) {
            setErrors({ rewardPoints: "Enter a positive whole number of points." });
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

    /** Saves the current form; returns its id, or null when it could not be saved. */
    async function save(leaveEditor = true): Promise<string | null> {
        const input = readInput();
        if (!input) return null;
        setSaving(true);
        try {
            const saved = draftId ? await updateForm(draftId, input) : await createForm(input);
            setDraftId(saved.form.id);
            if (leaveEditor) {
                showSuccess(
                    isDraft ? "Draft saved" : "Changes saved",
                    isDraft
                        ? "You can continue editing it from Forms."
                        : "Your published form is up to date.",
                );
                navigate("/forms", { replace: true });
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
            setErrors({ questions: "Add at least one question before publishing." });
            showError("Add at least one question first");
            return;
        }
        if (!audience) {
            setErrors({ audience: "Choose who can answer before publishing." });
            showError("Choose who can answer first");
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
            showSuccess("Draft deleted");
            navigate("/forms", { replace: true });
        } catch (err) {
            showError("Could not delete the form", errorMessage(err));
            setDeleting(false);
        }
    }

    return (
        <Stack gap={16}>
            <div className="form-toolbar">
                <Group gap={16}>
                    <FormsBrand />
                    <StatusBadge status={form?.status ?? "Draft"} />
                </Group>
                <Group gap={8} className="form-toolbar-actions">
                    {!metadataReadOnly && (
                        <>
                            <Button
                                variant={isDraft ? "default" : "filled"}
                                loading={saving && !checkingAudience}
                                disabled={busy}
                                onClick={() => void save()}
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
                                label="Title"
                                placeholder="e.g. Semester feedback"
                                required
                                value={title}
                                onChange={(event) => {
                                    setTitle(event.currentTarget.value);
                                    setErrors({});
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
                                onChange={(event) => setDescription(event.currentTarget.value)}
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
                            onClick={() => {
                                setQuestions((current) => [...current, newQuestion()]);
                                setErrors({});
                            }}
                        >
                            Add question
                        </Button>
                    </Group>
                    {questions.length === 0 && (
                        <Stack gap={4} className="form-questions-empty">
                            <Text size="sm" fw={600}>
                                Start with your first question
                            </Text>
                            <Text size="sm" c="dimmed">
                                Choose Add question to start building your form.
                            </Text>
                        </Stack>
                    )}
                    {errors.questions && (
                        <Text size="sm" c="red" role="alert">
                            {errors.questions}
                        </Text>
                    )}

                    {questions.map((question, index) => {
                        const isChoice = CHOICE_QUESTION_TYPES.includes(question.type);
                        const path = `questions.${index}`;
                        return (
                            <section key={question.id} className="form-editor-question">
                                <Stack gap={12}>
                                    <Group justify="space-between">
                                        <Text fw={600}>Question {index + 1}</Text>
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
                                            <ActionIcon
                                                variant="subtle"
                                                color="gray"
                                                aria-label={`Move question ${index + 1} up`}
                                                disabled={structureLocked || index === 0}
                                                onClick={() => moveQuestion(index, -1)}
                                            >
                                                <IconArrowUp size={16} />
                                            </ActionIcon>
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
                                                }}
                                            >
                                                <IconTrash size={16} />
                                            </ActionIcon>
                                        </Group>
                                    </Group>
                                    <div className="form-question-fields">
                                        <TextInput
                                            label="Question"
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
                                                        style={{ flex: 1 }}
                                                        aria-label={`Option ${optionIndex + 1}`}
                                                        placeholder={`Option ${optionIndex + 1}`}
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
                                </Stack>
                            </section>
                        );
                    })}

                    {questions.length > 3 && (
                        <Button
                            variant="light"
                            w="fit-content"
                            leftSection={<IconPlus size={16} />}
                            disabled={structureLocked || questions.length >= 50}
                            onClick={() => setQuestions((current) => [...current, newQuestion()])}
                        >
                            Add question
                        </Button>
                    )}
                </Stack>

                <Stack
                    gap={16}
                    component="aside"
                    className="form-editor-settings"
                    aria-label="Audience and form settings"
                >
                    <section>
                        <FormAudienceFields
                            value={audience}
                            ownerRole={ownerRole}
                            onChange={(next) => {
                                setAudience(next);
                                setErrors({});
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
                                    onChange={(event) =>
                                        setRewardsEnabled(event.currentTarget.checked)
                                    }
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
                                        onChange={setRewardPoints}
                                        error={errors.rewardPoints}
                                        disabled={structureLocked || !maySetRewards}
                                    />
                                )}
                                {rewardsEnabled && hasTeam && (
                                    <Text size="xs" c="dimmed">
                                        For a team form, only the student submitting the response
                                        earns points.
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
                                <Accordion.Control>Response settings</Accordion.Control>
                                <Accordion.Panel>
                                    <Stack gap={12}>
                                        <TextInput
                                            type="datetime-local"
                                            label="Closes at"
                                            description="Leave empty to keep the form open until you close it."
                                            value={closesAt}
                                            onChange={(event) =>
                                                setClosesAt(event.currentTarget.value)
                                            }
                                            disabled={metadataReadOnly}
                                        />
                                        <Switch
                                            label="Respondents can edit their response until the form closes"
                                            checked={hasTeam || allowEdit}
                                            onChange={(event) =>
                                                setAllowEdit(event.currentTarget.checked)
                                            }
                                            disabled={structureLocked || hasTeam}
                                        />
                                        <Switch
                                            label="Respondents can submit more than once"
                                            checked={!hasTeam && allowMultiple}
                                            onChange={(event) =>
                                                setAllowMultiple(event.currentTarget.checked)
                                            }
                                            disabled={structureLocked || hasTeam}
                                        />
                                    </Stack>
                                </Accordion.Panel>
                            </Accordion.Item>

                            {isDraft && (
                                <Accordion.Item value="notifications">
                                    <Accordion.Control>Publishing notifications</Accordion.Control>
                                    <Accordion.Panel>
                                        <Stack gap={12}>
                                            <Text size="xs" c="dimmed">
                                                Optional. You can also share the link yourself.
                                            </Text>
                                            <Checkbox
                                                label="Notify the audience in the app"
                                                checked={sendNotification}
                                                onChange={(event) =>
                                                    setSendNotification(event.currentTarget.checked)
                                                }
                                            />
                                            <Checkbox
                                                label="Email the link to the audience"
                                                checked={sendEmail}
                                                onChange={(event) =>
                                                    setSendEmail(event.currentTarget.checked)
                                                }
                                            />
                                        </Stack>
                                    </Accordion.Panel>
                                </Accordion.Item>
                            )}
                        </Accordion>
                    </section>
                </Stack>
            </fieldset>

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
                        {recipients === 1 ? "1 person" : `${recipients} people`} will be able to
                        answer it. You can edit all fields until the first response arrives. After
                        that, only the title, description and closing date can change.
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
