import { useEffect, useMemo, useState } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Button,
    Group,
    Modal,
    NumberInput,
    Paper,
    SegmentedControl,
    Select,
    Stack,
    Switch,
    TagsInput,
    Text,
    TextInput,
    Textarea,
    Tooltip,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconArrowDown,
    IconArrowUp,
    IconLock,
    IconPlus,
    IconTrash,
} from "@tabler/icons-react";
import {
    RATING_MIN,
    RATING_MAX,
    createRewardTask,
    listRewardTasks,
    listSponsors,
    updateRewardTask,
    type EarnTaskType,
    type QuestionInput,
    type RewardTask,
    type Sponsor,
    type SurveyQuestionKind,
} from "../../api/rewards.ts";
import { DataTable } from "../ui/DataTable.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { Panel } from "../ui/index.tsx";
import { errorMessage } from "../../utils/errors.ts";
import { showError, showSuccess } from "../../utils/feedback.ts";
import { formatDateTime } from "../../utils/format.ts";

// Limits from the backend's zod schemas, so the form stops where the server would.
const MAX_QUESTIONS = 50;
const MAX_OPTIONS = 20;

const TASK_TYPE_LABEL: Record<EarnTaskType, string> = {
    survey: "Survey",
    ai_log: "AI log",
};

const KIND_LABEL: Record<SurveyQuestionKind, string> = {
    rating: `Rating ${RATING_MIN}–${RATING_MAX}`,
    text: "Text",
    choice: "Choice",
};

// ---------------------------------------------------------------- dates

/** ISO string → the "YYYY-MM-DDTHH:mm" a datetime-local input shows, in local time. */
function toLocalInput(iso: string | null): string {
    if (!iso) return "";
    const date = new Date(iso);
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
        date.getHours(),
    )}:${pad(date.getMinutes())}`;
}

/** datetime-local value → ISO string, or null when empty. */
function fromLocalInput(value: string): string | null {
    return value ? new Date(value).toISOString() : null;
}

/** Where a task stands for students right now. */
function taskState(task: RewardTask, now = Date.now()) {
    if (!task.isActive) return { status: "inactive", label: "Inactive" };
    if (task.startsAt && new Date(task.startsAt).getTime() > now) {
        return { status: "current", label: "Scheduled" };
    }
    if (task.endsAt && new Date(task.endsAt).getTime() <= now) {
        return { status: "expired", label: "Ended" };
    }
    return { status: "active", label: "Open" };
}

function windowText(task: RewardTask): string {
    if (!task.startsAt && !task.endsAt) return "No time limit";
    if (!task.startsAt) return `Until ${formatDateTime(task.endsAt!)}`;
    if (!task.endsAt) return `From ${formatDateTime(task.startsAt)}`;
    return `${formatDateTime(task.startsAt)} – ${formatDateTime(task.endsAt)}`;
}

// ---------------------------------------------------------------- question builder

interface DraftQuestion extends QuestionInput {
    /** Only for React keys; never sent. */
    key: number;
}

let nextQuestionKey = 1;
const blankQuestion = (): DraftQuestion => ({
    key: nextQuestionKey++,
    prompt: "",
    kind: "rating",
    options: [],
});

/** The first thing wrong with a question, matching the server's rules. */
function questionProblem(question: QuestionInput): string | null {
    if (!question.prompt.trim()) return "Write the question";
    if (question.kind === "choice" && question.options.length < 2) {
        return "A choice question needs at least two options";
    }
    if (new Set(question.options).size !== question.options.length) {
        return "Options must be different";
    }
    return null;
}

function QuestionBuilder({
    questions,
    onChange,
}: {
    questions: DraftQuestion[];
    onChange: (questions: DraftQuestion[]) => void;
}) {
    function update(index: number, patch: Partial<DraftQuestion>) {
        onChange(
            questions.map((question, i) => (i === index ? { ...question, ...patch } : question)),
        );
    }

    function move(index: number, by: -1 | 1) {
        const next = [...questions];
        [next[index], next[index + by]] = [next[index + by], next[index]];
        onChange(next);
    }

    return (
        <Stack gap="sm">
            <Group justify="space-between">
                <Text fz="sm" fw={600}>
                    Questions ({questions.length})
                </Text>
                <Button
                    size="xs"
                    variant="light"
                    leftSection={<IconPlus size={14} />}
                    disabled={questions.length >= MAX_QUESTIONS}
                    onClick={() => onChange([...questions, blankQuestion()])}
                >
                    Add question
                </Button>
            </Group>

            {questions.length === 0 && (
                <Text fz="sm" c="dimmed">
                    A survey needs at least one question.
                </Text>
            )}

            {questions.map((question, index) => {
                const problem = questionProblem(question);
                return (
                    <Paper key={question.key} withBorder radius="md" p="sm">
                        <Stack gap="xs">
                            <Group justify="space-between" wrap="nowrap">
                                <Text fz="xs" fw={600} c="dimmed">
                                    Question {index + 1}
                                </Text>
                                <Group gap={4} wrap="nowrap">
                                    <ActionIcon
                                        variant="subtle"
                                        color="gray"
                                        aria-label="Move question up"
                                        disabled={index === 0}
                                        onClick={() => move(index, -1)}
                                    >
                                        <IconArrowUp size={16} />
                                    </ActionIcon>
                                    <ActionIcon
                                        variant="subtle"
                                        color="gray"
                                        aria-label="Move question down"
                                        disabled={index === questions.length - 1}
                                        onClick={() => move(index, 1)}
                                    >
                                        <IconArrowDown size={16} />
                                    </ActionIcon>
                                    <ActionIcon
                                        variant="subtle"
                                        color="red"
                                        aria-label="Remove question"
                                        onClick={() =>
                                            onChange(questions.filter((_, i) => i !== index))
                                        }
                                    >
                                        <IconTrash size={16} />
                                    </ActionIcon>
                                </Group>
                            </Group>
                            <TextInput
                                placeholder="What would you like to ask?"
                                maxLength={500}
                                value={question.prompt}
                                onChange={(event) =>
                                    update(index, { prompt: event.currentTarget.value })
                                }
                            />
                            <SegmentedControl
                                size="xs"
                                value={question.kind}
                                data={(Object.keys(KIND_LABEL) as SurveyQuestionKind[]).map(
                                    (kind) => ({ value: kind, label: KIND_LABEL[kind] }),
                                )}
                                // Only choice questions may have options on the server.
                                onChange={(kind) =>
                                    update(index, {
                                        kind: kind as SurveyQuestionKind,
                                        options: kind === "choice" ? question.options : [],
                                    })
                                }
                            />
                            {question.kind === "choice" && (
                                <TagsInput
                                    label="Options"
                                    description="Type an option and press Enter."
                                    maxTags={MAX_OPTIONS}
                                    value={question.options}
                                    onChange={(options) =>
                                        update(index, {
                                            options: options
                                                .map((option) => option.trim().slice(0, 200))
                                                .filter(Boolean),
                                        })
                                    }
                                />
                            )}
                            {problem && (
                                <Text fz="xs" c="orange.8">
                                    {problem}
                                </Text>
                            )}
                        </Stack>
                    </Paper>
                );
            })}
        </Stack>
    );
}

// ---------------------------------------------------------------- form

/** Create a task, or edit one when `task` is given (only some fields can change). */
function TaskFormModal({
    opened,
    task,
    sponsors,
    onClose,
    onSaved,
}: {
    opened: boolean;
    task: RewardTask | null;
    sponsors: Sponsor[];
    onClose: () => void;
    onSaved: (task: RewardTask) => void;
}) {
    const editing = task !== null;
    // The parent gives this a new key each time it opens, so the fields start
    // from `task` without an effect copying props into state.
    const [sponsor, setSponsor] = useState<string | null>(task?.sponsor ?? null);
    const [type, setType] = useState<EarnTaskType>(task?.type ?? "survey");
    const [title, setTitle] = useState(task?.title ?? "");
    const [description, setDescription] = useState(task?.description ?? "");
    const [points, setPoints] = useState<number | string>(task?.points ?? 10);
    const [startsAt, setStartsAt] = useState(toLocalInput(task?.startsAt ?? null));
    const [endsAt, setEndsAt] = useState(toLocalInput(task?.endsAt ?? null));
    const [isActive, setIsActive] = useState(task?.isActive ?? true);
    const [questions, setQuestions] = useState<DraftQuestion[]>(() =>
        task
            ? task.questions.map((question) => ({ ...question, key: nextQuestionKey++ }))
            : [blankQuestion()],
    );
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const sponsorOptions = sponsors.map((entry) => ({
        value: entry.id,
        label: entry.isActive ? entry.name : `${entry.name} (inactive)`,
    }));

    // The first reason Save is disabled, shown next to it.
    const blocker = (() => {
        if (!editing && !sponsor) return "Choose a sponsor";
        if (!title.trim()) return "Give the task a title";
        if (!editing && (typeof points !== "number" || !Number.isInteger(points) || points < 1)) {
            return "Points must be a whole number of at least 1";
        }
        if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
            return "The task must end after it starts";
        }
        if (!editing && type === "survey") {
            if (questions.length === 0) return "Add at least one question";
            const index = questions.findIndex((question) => questionProblem(question));
            if (index >= 0) return `Question ${index + 1}: ${questionProblem(questions[index])}`;
        }
        return null;
    })();

    async function save() {
        setSaving(true);
        setError(null);
        try {
            let saved: RewardTask;
            if (task) {
                saved = await updateRewardTask(task.id, {
                    title: title.trim(),
                    description: description.trim(),
                    startsAt: fromLocalInput(startsAt),
                    endsAt: fromLocalInput(endsAt),
                    isActive,
                });
            } else {
                saved = await createRewardTask({
                    sponsor: sponsor!,
                    type,
                    title: title.trim(),
                    ...(description.trim() ? { description: description.trim() } : {}),
                    points: points as number,
                    questions:
                        type === "survey"
                            ? questions.map(({ prompt, kind, options }) => ({
                                  prompt: prompt.trim(),
                                  kind,
                                  options,
                              }))
                            : [],
                    ...(startsAt ? { startsAt: fromLocalInput(startsAt)! } : {}),
                    ...(endsAt ? { endsAt: fromLocalInput(endsAt)! } : {}),
                    isActive,
                });
            }
            showSuccess(editing ? "Task updated" : "Task created", saved.title);
            onSaved(saved);
            onClose();
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSaving(false);
        }
    }

    const lockedNote = (
        <Tooltip label="Fixed once the task exists, so earlier submissions keep their meaning">
            <IconLock
                size={14}
                style={{ verticalAlign: "middle" }}
                aria-label="Cannot be changed"
            />
        </Tooltip>
    );

    return (
        <Modal
            opened={opened}
            onClose={onClose}
            title={editing ? "Edit task" : "New task"}
            size="lg"
        >
            <Stack gap="md">
                <Select
                    label={<>Sponsor {editing && lockedNote}</>}
                    required={!editing}
                    data={sponsorOptions}
                    value={sponsor}
                    onChange={setSponsor}
                    disabled={editing}
                    searchable
                    nothingFoundMessage="No sponsor with that name"
                    placeholder={sponsors.length ? "Choose a sponsor" : "Add a sponsor first"}
                />
                <Stack gap={4}>
                    <Text fz="sm" fw={500}>
                        Type {editing && lockedNote}
                    </Text>
                    <SegmentedControl
                        value={type}
                        disabled={editing}
                        onChange={(value) => setType(value as EarnTaskType)}
                        data={[
                            { value: "survey", label: "Survey" },
                            { value: "ai_log", label: "AI log" },
                        ]}
                    />
                    <Text fz="xs" c="dimmed">
                        {type === "survey"
                            ? "Points are awarded as soon as a student answers every question."
                            : "Students paste or upload their AI log; points are awarded once you approve it."}
                    </Text>
                </Stack>
                <TextInput
                    label="Title"
                    required
                    maxLength={200}
                    value={title}
                    onChange={(event) => setTitle(event.currentTarget.value)}
                />
                <Textarea
                    label="Description"
                    description="Shown to students above the task."
                    autosize
                    minRows={2}
                    maxLength={2000}
                    value={description}
                    onChange={(event) => setDescription(event.currentTarget.value)}
                />
                <NumberInput
                    label={<>Points {editing && lockedNote}</>}
                    required={!editing}
                    min={1}
                    allowDecimal={false}
                    allowNegative={false}
                    value={points}
                    onChange={setPoints}
                    disabled={editing}
                    maw={200}
                />
                <Group grow align="flex-start">
                    <TextInput
                        type="datetime-local"
                        label="Opens"
                        description="Empty: open now"
                        value={startsAt}
                        onChange={(event) => setStartsAt(event.currentTarget.value)}
                    />
                    <TextInput
                        type="datetime-local"
                        label="Closes"
                        description="Empty: no end date"
                        value={endsAt}
                        onChange={(event) => setEndsAt(event.currentTarget.value)}
                    />
                </Group>
                <Switch
                    label="Active"
                    description="Inactive tasks are hidden from students."
                    checked={isActive}
                    onChange={(event) => setIsActive(event.currentTarget.checked)}
                />

                {type === "survey" &&
                    (editing ? (
                        <Stack gap={6}>
                            <Text fz="sm" fw={600}>
                                Questions {lockedNote}
                            </Text>
                            {task.questions.map((question, index) => (
                                <Paper key={question.id} withBorder radius="md" p="sm">
                                    <Group justify="space-between" wrap="nowrap" align="flex-start">
                                        <Text fz="sm">
                                            {index + 1}. {question.prompt}
                                        </Text>
                                        <Badge variant="light" color="gray">
                                            {KIND_LABEL[question.kind]}
                                        </Badge>
                                    </Group>
                                    {question.options.length > 0 && (
                                        <Text fz="xs" c="dimmed" mt={4}>
                                            {question.options.join(" · ")}
                                        </Text>
                                    )}
                                </Paper>
                            ))}
                        </Stack>
                    ) : (
                        <QuestionBuilder questions={questions} onChange={setQuestions} />
                    ))}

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
                        loading={saving}
                        disabled={Boolean(blocker) || saving}
                        onClick={() => void save()}
                    >
                        {editing ? "Save changes" : "Create task"}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}

// ---------------------------------------------------------------- tab

export function TasksTab() {
    const [tasks, setTasks] = useState<RewardTask[] | null>(null);
    const [sponsors, setSponsors] = useState<Sponsor[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState<RewardTask | null>(null);
    const [formOpen, setFormOpen] = useState(false);
    const [formKey, setFormKey] = useState(0);
    const [toggling, setToggling] = useState<string | null>(null);
    // Bumped by Retry to load again.
    const [reload, setReload] = useState(0);

    useEffect(() => {
        let cancelled = false;
        Promise.all([listRewardTasks(), listSponsors()])
            .then(([taskList, sponsorList]) => {
                if (cancelled) return;
                setTasks(taskList);
                setSponsors(sponsorList);
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(errorMessage(err));
            });
        return () => {
            cancelled = true;
        };
    }, [reload]);

    function retry() {
        setError(null);
        setTasks(null);
        setReload((count) => count + 1);
    }

    const sponsorName = useMemo(
        () => new Map(sponsors.map((sponsor) => [sponsor.id, sponsor])),
        [sponsors],
    );

    function openForm(task: RewardTask | null) {
        setEditing(task);
        setFormKey((count) => count + 1);
        setFormOpen(true);
    }

    function replace(saved: RewardTask) {
        setTasks((current) => {
            if (!current) return [saved];
            return current.some((entry) => entry.id === saved.id)
                ? current.map((entry) => (entry.id === saved.id ? saved : entry))
                : [saved, ...current];
        });
    }

    async function toggleActive(task: RewardTask) {
        setToggling(task.id);
        try {
            replace(await updateRewardTask(task.id, { isActive: !task.isActive }));
        } catch (err) {
            showError("Could not update the task", errorMessage(err));
        } finally {
            setToggling(null);
        }
    }

    return (
        <Panel
            actions={
                <Button
                    size="xs"
                    leftSection={<IconPlus size={16} />}
                    disabled={tasks !== null && sponsors.length === 0}
                    title={sponsors.length === 0 ? "Add a sponsor first" : undefined}
                    onClick={() => openForm(null)}
                >
                    New task
                </Button>
            }
        >
            <DataTable<RewardTask>
                rows={tasks}
                rowKey={(task) => task.id}
                error={error}
                onRetry={retry}
                noun="task"
                pageSize={10}
                minWidth={820}
                onRowClick={(task) => openForm(task)}
                rowLabel={(task) => `Edit ${task.title}`}
                empty={{
                    title: "No tasks yet",
                    text:
                        sponsors.length === 0
                            ? "Add a sponsor in the Sponsors tab, then create its first task here."
                            : "Create a survey or AI-log task for students to earn points.",
                }}
                columns={[
                    {
                        key: "title",
                        header: "Task",
                        align: "left",
                        sort: (task) => task.title,
                        render: (task) => (
                            <div>
                                <Text fz="sm" fw={600}>
                                    {task.title}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    {sponsorName.get(task.sponsor)?.name ?? "Unknown sponsor"}
                                </Text>
                            </div>
                        ),
                    },
                    {
                        key: "type",
                        header: "Type",
                        width: 110,
                        sort: (task) => task.type,
                        render: (task) => (
                            <Badge
                                variant="light"
                                color={task.type === "survey" ? "brand" : "grape"}
                            >
                                {TASK_TYPE_LABEL[task.type]}
                            </Badge>
                        ),
                    },
                    {
                        key: "points",
                        header: "Points",
                        width: 90,
                        nowrap: true,
                        sort: (task) => task.points,
                        render: (task) => (
                            <Text fz="sm" fw={600}>
                                {task.points}
                            </Text>
                        ),
                    },
                    {
                        key: "window",
                        header: "Available",
                        align: "left",
                        render: (task) => (
                            <Text fz="xs" c="dimmed">
                                {windowText(task)}
                            </Text>
                        ),
                    },
                    {
                        key: "status",
                        header: "Status",
                        width: 110,
                        sort: (task) => taskState(task).label,
                        render: (task) => {
                            const state = taskState(task);
                            return <StatusBadge status={state.status} label={state.label} />;
                        },
                    },
                    {
                        key: "active",
                        header: "Active",
                        width: 80,
                        render: (task) => (
                            <Switch
                                aria-label={`${task.isActive ? "Deactivate" : "Activate"} ${task.title}`}
                                checked={task.isActive}
                                disabled={toggling === task.id}
                                onClick={(event) => event.stopPropagation()}
                                onChange={() => void toggleActive(task)}
                            />
                        ),
                    },
                ]}
            />

            <TaskFormModal
                key={formKey}
                opened={formOpen}
                task={editing}
                sponsors={sponsors}
                onClose={() => setFormOpen(false)}
                onSaved={replace}
            />
        </Panel>
    );
}
