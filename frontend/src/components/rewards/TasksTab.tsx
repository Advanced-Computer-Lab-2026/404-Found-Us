import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
    ActionIcon,
    Alert,
    Badge,
    Button,
    Collapse,
    Group,
    Input,
    Modal,
    NumberInput,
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
    IconGripVertical,
    IconChevronDown,
    IconChevronUp,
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
import { FilterBar } from "../ui/FilterBar.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { Panel } from "../ui/index.tsx";
import { errorMessage } from "../../utils/errors.ts";
import { showError, showInfo, showSuccess } from "../../utils/feedback.ts";
import { formatDateTime } from "../../utils/format.ts";
import { fromLocalInput, toLocalInput } from "./dates.ts";
import { DateTimeField } from "./DateTimeField.tsx";
import "./rewards.css";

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

    // The row being dragged, and the row the grip was pressed on. A row is only
    // draggable from its grip, so text in its inputs can still be selected.
    const [dragFrom, setDragFrom] = useState<number | null>(null);
    const [armed, setArmed] = useState<number | null>(null);

    function moveTo(from: number, to: number) {
        if (from === to || to < 0 || to >= questions.length) return;
        const next = [...questions];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        onChange(next);
    }

    // Marks a field that still needs something; the bar under the form says what.
    const needed = (
        <Text span c="red" fw={700} aria-hidden="true">
            *
        </Text>
    );

    return (
        <div className="reward-question-builder">
            <Group justify="space-between" mb={4}>
                <Text fz="sm" fw={600}>
                    Questions ({questions.length})
                </Text>
                <Tooltip label="Add question">
                    <ActionIcon
                        variant="light"
                        size="md"
                        aria-label="Add question"
                        disabled={questions.length >= MAX_QUESTIONS}
                        onClick={() => onChange([...questions, blankQuestion()])}
                    >
                        <IconPlus size={16} />
                    </ActionIcon>
                </Tooltip>
            </Group>

            {questions.length === 0 && (
                <Text fz="sm" c="dimmed" py="sm">
                    A survey needs at least one question.
                </Text>
            )}

            {/* Plain numbered rows split by thin lines, no cards. Scrolls on its own on the New task page. */}
            <div className="reward-question-rows">
                {questions.map((question, index) => {
                    const needsPrompt = !question.prompt.trim();
                    const needsOptions = question.kind === "choice" && question.options.length < 2;
                    return (
                        <div
                            key={question.key}
                            className="reward-question"
                            data-dragging={dragFrom === index || undefined}
                            draggable={armed === index}
                            onDragStart={(event) => {
                                event.dataTransfer.effectAllowed = "move";
                                setDragFrom(index);
                            }}
                            onDragOver={(event) => {
                                if (dragFrom !== null && dragFrom !== index) event.preventDefault();
                            }}
                            onDrop={(event) => {
                                event.preventDefault();
                                if (dragFrom !== null) moveTo(dragFrom, index);
                                setDragFrom(null);
                            }}
                            onDragEnd={() => {
                                setDragFrom(null);
                                setArmed(null);
                            }}
                        >
                            <Group gap="xs" wrap="nowrap" align="center">
                                <Tooltip label="Drag to reorder" openDelay={400}>
                                    <ActionIcon
                                        variant="subtle"
                                        color="gray"
                                        className="reward-question-grip"
                                        aria-label={`Move question ${index + 1}. Use the up and down arrow keys.`}
                                        onMouseDown={() => setArmed(index)}
                                        onMouseUp={() => setArmed(null)}
                                        // Keyboard: arrows move the question, as dragging does.
                                        onKeyDown={(event) => {
                                            if (
                                                event.key === "ArrowUp" ||
                                                event.key === "ArrowDown"
                                            ) {
                                                event.preventDefault();
                                                moveTo(
                                                    index,
                                                    index + (event.key === "ArrowUp" ? -1 : 1),
                                                );
                                            }
                                        }}
                                    >
                                        <IconGripVertical size={16} />
                                    </ActionIcon>
                                </Tooltip>
                                <Text fz="sm" fw={600} c="dimmed" w={18} ta="right">
                                    {index + 1}
                                </Text>
                                <TextInput
                                    style={{ flex: 1 }}
                                    aria-label={`Question ${index + 1}`}
                                    aria-required
                                    placeholder="What would you like to ask?"
                                    maxLength={500}
                                    value={question.prompt}
                                    rightSection={needsPrompt ? needed : undefined}
                                    rightSectionPointerEvents="none"
                                    onChange={(event) =>
                                        update(index, { prompt: event.currentTarget.value })
                                    }
                                />
                                <Select
                                    w={140}
                                    aria-label={`Question ${index + 1} answer type`}
                                    allowDeselect={false}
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
                                <ActionIcon
                                    variant="subtle"
                                    color="red"
                                    aria-label={`Remove question ${index + 1}`}
                                    onClick={() =>
                                        onChange(questions.filter((_, i) => i !== index))
                                    }
                                >
                                    <IconTrash size={16} />
                                </ActionIcon>
                            </Group>
                            {question.kind === "choice" && (
                                <TagsInput
                                    mt={8}
                                    ml={64}
                                    mr={36}
                                    aria-label={`Question ${index + 1} options`}
                                    placeholder="Type an option and press Enter (at least two)"
                                    maxTags={MAX_OPTIONS}
                                    value={question.options}
                                    rightSection={needsOptions ? needed : undefined}
                                    rightSectionPointerEvents="none"
                                    onChange={(options) =>
                                        update(index, {
                                            options: options
                                                .map((option) => option.trim().slice(0, 200))
                                                .filter(Boolean),
                                        })
                                    }
                                />
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

// ---------------------------------------------------------------- form

/**
 * The task form. Creating (`task` null) happens on its own page, RewardsNewTaskPage;
 * editing (only title, description and dates can change) in TaskFormModal below.
 */
export function TaskForm({
    task,
    sponsors,
    onCancel,
    onSaved,
}: {
    task: RewardTask | null;
    sponsors: Sponsor[];
    onCancel: () => void;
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
    const [questions, setQuestions] = useState<DraftQuestion[]>(() =>
        task
            ? task.questions.map((question) => ({ ...question, key: nextQuestionKey++ }))
            : [blankQuestion()],
    );
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [showQuestions, setShowQuestions] = useState(false);

    const sponsorOptions = sponsors.map((entry) => ({
        value: entry.id,
        label: entry.isActive ? entry.name : `${entry.name} (inactive)`,
    }));

    // Shown in red under Closes, where the problem is.
    const dateError =
        startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)
            ? "Must be after it opens"
            : null;

    // Save stays disabled while anything is missing; the asterisks show what.
    const blocker = (() => {
        if (!editing && !sponsor) return "Choose a sponsor";
        if (!title.trim()) return "Give the task a title";
        if (!editing && (typeof points !== "number" || !Number.isInteger(points) || points < 1)) {
            return "Points must be a whole number of at least 1";
        }
        if (dateError) return "The task must close after it opens";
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
                });
            }
            showSuccess(editing ? "Task updated" : "Task created", saved.title);
            onSaved(saved);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setSaving(false);
        }
    }

    const titleField = (
        <TextInput
            label="Title"
            required
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.currentTarget.value)}
        />
    );
    const descriptionField = (
        <Textarea
            label="Description"
            autosize
            minRows={2}
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.currentTarget.value)}
        />
    );
    const opensField = <DateTimeField label="Opens" value={startsAt} onChange={setStartsAt} />;
    const closesField = (
        <DateTimeField
            label="Closes"
            value={endsAt}
            onChange={setEndsAt}
            defaultTime="23:59"
            error={dateError}
        />
    );

    const footer = (
        <>
            {error && (
                <Alert color="red" icon={<IconAlertCircle size={18} />}>
                    {error}
                </Alert>
            )}
            <Group justify="flex-end" gap="sm">
                <Button variant="default" onClick={onCancel}>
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
        </>
    );

    if (editing) {
        // In the narrow edit modal, one field per line. Sponsor, type, points
        // and questions are fixed once a task exists, so they are shown as facts.
        return (
            <Stack gap="md">
                <dl className="reward-facts">
                    <div>
                        <dt>Sponsor</dt>
                        <dd>
                            {sponsors.find((entry) => entry.id === task.sponsor)?.name ?? "Unknown"}
                        </dd>
                    </div>
                    <div>
                        <dt>Type</dt>
                        <dd>{TASK_TYPE_LABEL[task.type]}</dd>
                    </div>
                    <div>
                        <dt>Points</dt>
                        <dd>{task.points}</dd>
                    </div>
                    {task.type === "survey" && (
                        <div>
                            <dt>Questions</dt>
                            <dd>
                                {task.questions.length}
                                <Button
                                    variant="subtle"
                                    size="compact-xs"
                                    ml={8}
                                    rightSection={
                                        showQuestions ? (
                                            <IconChevronUp size={14} />
                                        ) : (
                                            <IconChevronDown size={14} />
                                        )
                                    }
                                    aria-expanded={showQuestions}
                                    onClick={() => setShowQuestions((open) => !open)}
                                >
                                    {showQuestions ? "Hide" : "View"}
                                </Button>
                            </dd>
                        </div>
                    )}
                </dl>
                {task.type === "survey" && (
                    <Collapse expanded={showQuestions}>
                        {/* Read-only: questions cannot change once a task exists. */}
                        <ol className="reward-question-list">
                            {task.questions.map((question) => (
                                <li key={question.id}>
                                    <Text fz="sm" fw={500}>
                                        {question.prompt}
                                    </Text>
                                    <Text fz="xs" c="dimmed">
                                        {KIND_LABEL[question.kind]}
                                        {question.kind === "choice" &&
                                            `: ${question.options.join(", ")}`}
                                    </Text>
                                </li>
                            ))}
                        </ol>
                    </Collapse>
                )}
                {titleField}
                {descriptionField}
                {opensField}
                {closesField}
                {footer}
            </Stack>
        );
    }

    // On the New task page: details on the left, questions on the right.
    return (
        <Stack gap="md">
            <div className="reward-form-columns">
                <Stack gap="sm">
                    <Select
                        label="Sponsor"
                        required
                        data={sponsorOptions}
                        value={sponsor}
                        onChange={setSponsor}
                        searchable
                        nothingFoundMessage="No sponsor with that name"
                        placeholder={sponsors.length ? "Choose a sponsor" : "Add a sponsor first"}
                    />
                    <Group grow align="flex-start">
                        <Input.Wrapper label="Type" required>
                            <SegmentedControl
                                fullWidth
                                value={type}
                                onChange={(value) => setType(value as EarnTaskType)}
                                data={[
                                    { value: "survey", label: "Survey" },
                                    { value: "ai_log", label: "AI log" },
                                ]}
                            />
                        </Input.Wrapper>
                        <NumberInput
                            label="Points"
                            required
                            min={1}
                            allowDecimal={false}
                            allowNegative={false}
                            value={points}
                            onChange={setPoints}
                        />
                    </Group>
                    {titleField}
                    {descriptionField}
                    {opensField}
                    {closesField}
                </Stack>
                <div className="reward-form-side">
                    {type === "survey" ? (
                        <QuestionBuilder questions={questions} onChange={setQuestions} />
                    ) : (
                        <Text fz="sm" c="dimmed">
                            An AI-log task has no questions. Students send a .txt file or a link,
                            and you review it in the Review queue.
                        </Text>
                    )}
                </div>
            </div>
            <div className="reward-form-footer">{footer}</div>
        </Stack>
    );
}

function TaskFormModal({
    opened,
    task,
    sponsors,
    onClose,
    onSaved,
}: {
    opened: boolean;
    task: RewardTask;
    sponsors: Sponsor[];
    onClose: () => void;
    onSaved: (task: RewardTask) => void;
}) {
    return (
        <Modal opened={opened} onClose={onClose} title="Edit task" size="md">
            <TaskForm
                task={task}
                sponsors={sponsors}
                onCancel={onClose}
                onSaved={(saved) => {
                    onSaved(saved);
                    onClose();
                }}
            />
        </Modal>
    );
}

// ---------------------------------------------------------------- tab

const TASK_STATES = ["Open", "Scheduled", "Ended", "Inactive"];

export function TasksTab() {
    const navigate = useNavigate();
    const [search, setSearch] = useState("");
    const [typeFilter, setTypeFilter] = useState<string | null>(null);
    const [statusFilter, setStatusFilter] = useState<string | null>(null);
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

    // Every task is loaded at once, so search and filters run here.
    const visible = useMemo(() => {
        if (!tasks) return null;
        const needle = search.trim().toLowerCase();
        return tasks.filter((task) => {
            if (typeFilter && task.type !== typeFilter) return false;
            if (statusFilter && taskState(task).label !== statusFilter) return false;
            if (!needle) return true;
            const sponsor = sponsorName.get(task.sponsor)?.name ?? "";
            return `${task.title} ${sponsor}`.toLowerCase().includes(needle);
        });
    }, [tasks, search, typeFilter, statusFilter, sponsorName]);
    const filtered = search.trim() !== "" || typeFilter !== null || statusFilter !== null;

    function openForm(task: RewardTask) {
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
        <Panel>
            <Stack gap="md">
                <FilterBar
                    search={search}
                    onSearch={setSearch}
                    searchPlaceholder="Search by task or sponsor"
                    active={filtered}
                    onClear={() => {
                        setSearch("");
                        setTypeFilter(null);
                        setStatusFilter(null);
                    }}
                    actions={
                        <Tooltip label="New task">
                            <ActionIcon
                                variant="filled"
                                size="input-sm"
                                aria-label="New task"
                                disabled={tasks !== null && sponsors.length === 0}
                                onClick={() => navigate("/rewards-admin/tasks/new")}
                            >
                                <IconPlus size={18} />
                            </ActionIcon>
                        </Tooltip>
                    }
                >
                    <Select
                        label="Type"
                        placeholder="All types"
                        clearable
                        value={typeFilter}
                        data={[
                            { value: "survey", label: "Survey" },
                            { value: "ai_log", label: "AI log" },
                        ]}
                        onChange={setTypeFilter}
                    />
                    <Select
                        label="Status"
                        placeholder="All statuses"
                        clearable
                        value={statusFilter}
                        data={TASK_STATES}
                        onChange={setStatusFilter}
                    />
                </FilterBar>
                <div className="reward-table">
                    <DataTable<RewardTask>
                        rows={visible}
                        rowKey={(task) => task.id}
                        error={error}
                        onRetry={retry}
                        noun="task"
                        pageSize={10}
                        minWidth={820}
                        // Only an active task can be edited; turn it on with its switch first.
                        onRowClick={(task) =>
                            task.isActive
                                ? openForm(task)
                                : showInfo("This task is off", "Turn it on to edit it.")
                        }
                        rowLabel={(task) =>
                            task.isActive ? `Edit ${task.title}` : `${task.title} is off`
                        }
                        empty={
                            filtered
                                ? { title: "No tasks match", text: "Try other filters." }
                                : {
                                      title: "No tasks yet",
                                      text:
                                          sponsors.length === 0
                                              ? "Add a sponsor in the Sponsors tab, then create its first task here."
                                              : "Create a survey or AI-log task for students to earn points.",
                                  }
                        }
                        columns={[
                            {
                                key: "title",
                                header: "Task",
                                align: "left",
                                width: "24%",
                                sort: (task) => task.title,
                                render: (task) => (
                                    <Text fz="sm" fw={600}>
                                        {task.title}
                                    </Text>
                                ),
                            },
                            {
                                key: "sponsor",
                                header: "Sponsor",
                                width: "16%",
                                sort: (task) => sponsorName.get(task.sponsor)?.name ?? "",
                                render: (task) => (
                                    <Text fz="sm">
                                        {sponsorName.get(task.sponsor)?.name ?? "Unknown sponsor"}
                                    </Text>
                                ),
                            },
                            {
                                key: "type",
                                header: "Type",
                                width: "11%",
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
                                width: "9%",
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
                                width: "18%",
                                render: (task) => (
                                    <Text fz="xs" c="dimmed">
                                        {windowText(task)}
                                    </Text>
                                ),
                            },
                            {
                                key: "status",
                                header: "Status",
                                width: "12%",
                                sort: (task) => taskState(task).label,
                                render: (task) => {
                                    const state = taskState(task);
                                    return (
                                        <StatusBadge status={state.status} label={state.label} />
                                    );
                                },
                            },
                            {
                                key: "active",
                                header: "Active",
                                width: "10%",
                                render: (task) => (
                                    // A Switch is a block, so a Group centres it like the other cells.
                                    <Group justify="center">
                                        <Switch
                                            aria-label={`${task.isActive ? "Deactivate" : "Activate"} ${task.title}`}
                                            checked={task.isActive}
                                            disabled={toggling === task.id}
                                            onClick={(event) => event.stopPropagation()}
                                            onChange={() => void toggleActive(task)}
                                        />
                                    </Group>
                                ),
                            },
                        ]}
                    />
                </div>
            </Stack>

            {editing && (
                <TaskFormModal
                    key={formKey}
                    opened={formOpen}
                    task={editing}
                    sponsors={sponsors}
                    onClose={() => setFormOpen(false)}
                    onSaved={replace}
                />
            )}
        </Panel>
    );
}
