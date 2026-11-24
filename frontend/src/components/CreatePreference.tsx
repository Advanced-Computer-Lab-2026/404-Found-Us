import { useEffect, useState, type CSSProperties } from "react";

import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    CloseButton,
    Flex,
    Group,
    Loader,
    Paper,
    ScrollArea,
    SimpleGrid,
    Stack,
    TagsInput,
    Text,
    TextInput,
    Textarea,
    UnstyledButton,
} from "@mantine/core";

import {
    IconAlertCircle,
    IconArrowDown,
    IconArrowUp,
    IconDeviceFloppy,
    IconInfoCircle,
    IconLock,
    IconPlus,
} from "@tabler/icons-react";

import { getAdvisingStudentPreferences, type SchedulingPreferences } from "../api/advisors.ts";
import { ApiError } from "../api/client.ts";
import {
    getMyPreferences,
    saveMyPreferences,
    type MyPreferences,
    type PreferenceCategory,
    type SchedulingPreferencesInput,
    type UnmetPreference,
} from "../api/schedules.ts";

const PREFERENCE_LABELS: Record<string, string> = {
    desiredDaysOff: "Desired days off",
    preferredDays: "Preferred days",
    avoidedDays: "Avoided days",
    preferredTimeRanges: "Preferred time ranges",
    avoidedTimeRanges: "Avoided time ranges",
    preferredGroups: "Preferred groups",
};

type PreferenceKey = keyof typeof PREFERENCE_LABELS;

function valuesOf(preferences: SchedulingPreferences, key: string): string[] {
    const value = (preferences as unknown as Record<string, unknown>)[key];

    return Array.isArray(value) ? (value as string[]) : [];
}

/*
 * Read-only view of the student's latest submitted preferences (Req 58).
 * Show it next to the draft schedule while it is created or updated.
 */
export function CreatePreference({ studentId }: { studentId: string }) {
    const [preferences, setPreferences] = useState<SchedulingPreferences | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            try {
                setLoading(true);
                setError(null);

                const data = await getAdvisingStudentPreferences(studentId);

                if (!cancelled) {
                    setPreferences(data);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Failed to load preferences.");
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void load();

        return () => {
            cancelled = true;
        };
    }, [studentId]);

    // Ranked rows first (in priority order), then any other submitted
    // fields, which are shown without a rank number.
    const rows: {
        key: PreferenceKey;
        values: string[];
        ranked: boolean;
    }[] = [];

    if (preferences) {
        const ordered = [...preferences.priorityOrder, ...Object.keys(PREFERENCE_LABELS)];

        for (const key of ordered) {
            if (!(key in PREFERENCE_LABELS)) continue;
            if (rows.some((row) => row.key === key)) continue;

            const values = valuesOf(preferences, key);

            if (values.length > 0) {
                rows.push({
                    key,
                    values,
                    ranked: preferences.priorityOrder.includes(key),
                });
            }
        }
    }

    return (
        <Paper
            bg="white"
            radius={24}
            p="lg"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <Flex justify="space-between" align="flex-start" gap={12}>
                <div>
                    <Text fz={18} fw={600}>
                        Student Preferences
                    </Text>

                    <Text fz={13} c="dimmed" mt={4}>
                        In priority order
                    </Text>
                </div>

                {preferences?.updatedAt && (
                    <Text fz={12} c="dimmed" ta="right">
                        Updated
                        <br />
                        {new Date(preferences.updatedAt).toLocaleString()}
                    </Text>
                )}
            </Flex>

            <Stack gap={10} mt={18}>
                {loading && (
                    <Flex justify="center" py={24}>
                        <Loader size="sm" color="brand" />
                    </Flex>
                )}

                {error && !loading && (
                    <Alert
                        icon={<IconAlertCircle size={18} />}
                        color="red"
                        title="Unable to load preferences"
                    >
                        {error}
                    </Alert>
                )}

                {!loading && !error && !preferences && (
                    <Text fz={14} c="dimmed">
                        No preferences submitted. You can still create a schedule.
                    </Text>
                )}

                {!loading &&
                    !error &&
                    rows.map((row, index) => (
                        <Flex
                            key={row.key}
                            gap={12}
                            align="flex-start"
                            p="12px 14px"
                            style={{
                                border: "1px solid var(--mantine-color-gray-2)",
                                borderRadius: 16,
                            }}
                        >
                            <Flex
                                w={26}
                                h={26}
                                align="center"
                                justify="center"
                                style={{
                                    borderRadius: "50%",
                                    background: "var(--mantine-color-brand-0)",
                                    flexShrink: 0,
                                }}
                            >
                                <Text fz={12} fw={600} c="brand">
                                    {row.ranked ? index + 1 : "–"}
                                </Text>
                            </Flex>

                            <div>
                                <Text fz={14} fw={600}>
                                    {PREFERENCE_LABELS[row.key]}
                                    {!row.ranked && (
                                        <Text component="span" fz={12} fw={400} c="dimmed">
                                            {" "}
                                            · not ranked
                                        </Text>
                                    )}
                                </Text>

                                <Text fz={13} c="dimmed" mt={2}>
                                    {row.values.join(", ")}
                                </Text>
                            </div>
                        </Flex>
                    ))}

                {!loading && !error && preferences?.notes && (
                    <Stack gap={4} p="12px 14px" bg="gray.0" style={{ borderRadius: 16 }}>
                        <Text fz={12} c="dimmed">
                            Note from student
                        </Text>

                        <Text fz={13}>{preferences.notes}</Text>
                    </Stack>
                )}
            </Stack>

            <Text fz={12} c="dimmed" mt={14}>
                Preferences are optional and never override academic or scheduling rules.
            </Text>
        </Paper>
    );
}

/* -------------------------------------------------------------------------- */
/* Student form (Req 57)                                                      */
/* -------------------------------------------------------------------------- */

const CATEGORIES = Object.keys(PREFERENCE_LABELS) as PreferenceCategory[];

const EMPTY_PREFERENCES: SchedulingPreferencesInput = {
    preferredDays: [],
    avoidedDays: [],
    preferredTimeRanges: [],
    avoidedTimeRanges: [],
    preferredGroups: [],
    desiredDaysOff: [],
    priorityOrder: [],
    notes: "",
};

// Filled-in categories in rank order: the saved order first, then any
// newly filled category at the bottom.
function rankedCategories(form: SchedulingPreferencesInput): PreferenceCategory[] {
    const filled = (category: PreferenceCategory) => form[category].length > 0;

    return [
        ...form.priorityOrder.filter(filled),
        ...CATEGORIES.filter(
            (category) => filled(category) && !form.priorityOrder.includes(category),
        ),
    ];
}

function formatDateTime(value: string): string {
    return new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

function formValues(
    preferences: SchedulingPreferencesInput & { updatedAt?: string },
): SchedulingPreferencesInput {
    return {
        preferredDays: preferences.preferredDays,
        avoidedDays: preferences.avoidedDays,
        preferredTimeRanges: preferences.preferredTimeRanges,
        avoidedTimeRanges: preferences.avoidedTimeRanges,
        preferredGroups: preferences.preferredGroups,
        desiredDaysOff: preferences.desiredDaysOff,
        priorityOrder: preferences.priorityOrder,
        notes: preferences.notes,
    };
}

/*
 * Avoided days or times the released schedule still uses (Req 57).
 * Information only: those sessions cannot be avoided or replaced.
 */
export function UnmetPreferencesAlert({ items }: { items: UnmetPreference[] }) {
    if (items.length === 0) return null;

    return (
        <Alert
            variant="light"
            color="orange"
            icon={<IconAlertCircle size={18} />}
            title="Some of your preferences could not be met"
        >
            <Stack gap={4}>
                {items.map((item) => (
                    <Text key={`${item.preference}-${item.value}`} fz={13}>
                        <Text component="span" fz={13} fw={600}>
                            {PREFERENCE_LABELS[item.preference]}
                        </Text>
                        {" · "}
                        {item.message}
                    </Text>
                ))}
            </Stack>
        </Alert>
    );
}

/*
 * Draft sessions on days or times the student asked to avoid (Req 58).
 * For the Advisor or Coordinator; warnings only, they never block release.
 */
export function PreferenceConflictsAlert({ items }: { items: UnmetPreference[] }) {
    if (items.length === 0) return null;

    return (
        <Alert
            variant="light"
            color="yellow"
            icon={<IconInfoCircle size={18} />}
            title="Preference conflicts"
        >
            <Stack gap={4}>
                <Text fz={13} c="dimmed">
                    Move these sessions if a valid slot exists. Keep them if academic or scheduling
                    rules leave no other option.
                </Text>
                {items.map((item) => (
                    <Text key={`${item.preference}-${item.value}`} fz={13}>
                        {item.message}
                    </Text>
                ))}
            </Stack>
        </Alert>
    );
}

/*
 * The advising student's own preferences form (Req 57). Shown on
 * "My schedule"; read-only after the advising deadline.
 */
export function MyPreferencesForm({
    onUnmetChange,
}: {
    onUnmetChange?: (items: UnmetPreference[]) => void;
}) {
    const [data, setData] = useState<MyPreferences | null>(null);
    const [form, setForm] = useState<SchedulingPreferencesInput>(EMPTY_PREFERENCES);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<ApiError | null>(null);
    const [saved, setSaved] = useState(false);
    const [dirty, setDirty] = useState(false);

    useEffect(() => {
        let cancelled = false;

        getMyPreferences()
            .then((result) => {
                if (cancelled) return;
                setData(result);
                onUnmetChange?.(result.unmetPreferences);
                if (result.preferences) {
                    setForm(formValues(result.preferences));
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Failed to load preferences.");
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [onUnmetChange]);

    function update<K extends keyof SchedulingPreferencesInput>(
        key: K,
        value: SchedulingPreferencesInput[K],
    ) {
        setForm((current) => ({ ...current, [key]: value }));
        setSaved(false);
        setDirty(true);
    }

    // A day is preferred, avoided or a day off, never two at once.
    function setDays(
        next: Pick<SchedulingPreferencesInput, "preferredDays" | "avoidedDays" | "desiredDaysOff">,
    ) {
        setForm((current) => ({ ...current, ...next }));
        setSaved(false);
        setDirty(true);
    }

    function move(category: PreferenceCategory, offset: -1 | 1) {
        const order = rankedCategories(form);
        const index = order.indexOf(category);
        const target = index + offset;
        const other = order[target];
        if (other === undefined) return;

        order[target] = category;
        order[index] = other;
        update("priorityOrder", order);
    }

    async function handleSave() {
        setSaving(true);
        setSaveError(null);
        setSaved(false);

        try {
            await saveMyPreferences({
                ...form,
                priorityOrder: rankedCategories(form),
            });

            // Reload so the warnings match the saved preferences
            const result = await getMyPreferences();
            setData(result);
            onUnmetChange?.(result.unmetPreferences);
            if (result.preferences) {
                setForm(formValues(result.preferences));
            }
            setSaved(true);
            setDirty(false);
        } catch (err) {
            setSaveError(
                err instanceof ApiError ? err : new ApiError(0, "Failed to save preferences."),
            );
        } finally {
            setSaving(false);
        }
    }

    if (loading) {
        return (
            <Flex justify="center" py={24}>
                <Loader size="sm" color="brand" />
            </Flex>
        );
    }

    if (error || !data) {
        return (
            <Alert
                icon={<IconAlertCircle size={18} />}
                color="red"
                title="Unable to load scheduling preferences"
            >
                {error ?? "Preferences are unavailable."}
            </Alert>
        );
    }

    const closed = !data.isOpen;
    const ranking = rankedCategories(form);
    const firstTime = !data.preferences;

    let deadlineLabel = "Not open";
    if (data.advisingDeadline) {
        deadlineLabel = closed
            ? `Closed ${formatDateTime(data.advisingDeadline)}`
            : `Open until ${formatDateTime(data.advisingDeadline)}`;
    }

    return (
        <Stack gap={16}>
            <Paper radius="xl" p={24}>
                <Flex justify="space-between" align="center" gap={12} wrap="wrap">
                    <div>
                        <Text fz={18} fw={600}>
                            Scheduling preferences
                        </Text>
                        <Text fz={13} c="dimmed" mt={4}>
                            {data.term.name}
                            {data.preferences
                                ? ` · Last updated ${formatDateTime(data.preferences.updatedAt)}`
                                : " · Not sent yet"}
                        </Text>
                    </div>

                    <Badge variant="light" color={closed ? "gray" : "green"} size="lg">
                        {deadlineLabel}
                    </Badge>
                </Flex>

                <Alert variant="light" color="blue" icon={<IconInfoCircle size={18} />} mt={16}>
                    Preferences are optional and not guaranteed. Your advisor tries to meet them
                    when possible, but they cannot override mandatory courses, prerequisites,
                    published offerings, capacity, timetable clashes, credit-hour limits or approved
                    extra-hour rules.
                </Alert>

                {closed ? (
                    <Alert variant="light" color="gray" icon={<IconLock size={18} />} mt={12}>
                        Preference submission is closed, so your preferences can no longer be
                        changed.
                    </Alert>
                ) : (
                    firstTime && (
                        <Text fz={13} c="dimmed" mt={12}>
                            You haven't sent any preferences yet. Fill in only what matters to you;
                            your advisor can build your schedule either way.
                        </Text>
                    )
                )}
            </Paper>

            <Paper radius="xl" p={24}>
                <SectionTitle
                    title="Days"
                    hint="Pick one option per day. Leave a day empty if you don't mind."
                />
                <DayGrid form={form} disabled={closed} onChange={setDays} />
            </Paper>

            <Paper radius="xl" p={24}>
                <SectionTitle
                    title="Time ranges"
                    hint="Add the times of day you'd like or want to avoid, from and to."
                />
                <SimpleGrid cols={{ base: 1, md: 2 }} spacing={16}>
                    <TimeRangeBox
                        label="Preferred times"
                        tone="prefer"
                        value={form.preferredTimeRanges}
                        onChange={(value) => update("preferredTimeRanges", value)}
                        disabled={closed}
                    />
                    <TimeRangeBox
                        label="Times to avoid"
                        tone="avoid"
                        value={form.avoidedTimeRanges}
                        onChange={(value) => update("avoidedTimeRanges", value)}
                        disabled={closed}
                    />
                </SimpleGrid>
            </Paper>

            <SimpleGrid cols={{ base: 1, md: 2 }} spacing={16}>
                <Paper radius="xl" p={24}>
                    <SectionTitle
                        title="Priority"
                        hint="Most important first. Only what you filled in is listed."
                    />
                    {ranking.length === 0 ? (
                        <Text fz={13} c="dimmed">
                            Fill in a preference to rank it.
                        </Text>
                    ) : (
                        <Stack gap={8}>
                            {ranking.map((category, index) => (
                                <Flex
                                    key={category}
                                    align="center"
                                    gap={12}
                                    p="8px 12px"
                                    style={{
                                        border: "1px solid var(--mantine-color-gray-2)",
                                        borderRadius: 14,
                                    }}
                                >
                                    <Text fz={13} fw={700} c="brand" w={18}>
                                        {index + 1}
                                    </Text>
                                    <Text fz={14} style={{ flex: 1 }}>
                                        {PREFERENCE_LABELS[category]}
                                    </Text>
                                    <ActionIcon
                                        variant="subtle"
                                        color="gray"
                                        aria-label={`Move ${PREFERENCE_LABELS[category]} up`}
                                        disabled={closed || index === 0}
                                        onClick={() => move(category, -1)}
                                    >
                                        <IconArrowUp size={16} />
                                    </ActionIcon>
                                    <ActionIcon
                                        variant="subtle"
                                        color="gray"
                                        aria-label={`Move ${PREFERENCE_LABELS[category]} down`}
                                        disabled={closed || index === ranking.length - 1}
                                        onClick={() => move(category, 1)}
                                    >
                                        <IconArrowDown size={16} />
                                    </ActionIcon>
                                </Flex>
                            ))}
                        </Stack>
                    )}
                </Paper>

                <Paper radius="xl" p={24}>
                    <SectionTitle title="Groups" hint="Groups you'd like to be in." />
                    <TagsInput
                        aria-label={PREFERENCE_LABELS.preferredGroups}
                        placeholder="Type a group, for example T12, and press Enter"
                        value={form.preferredGroups}
                        onChange={(value) => update("preferredGroups", value)}
                        maxTags={10}
                        disabled={closed}
                    />

                    <Text fz={16} fw={600} mt={20} mb={8}>
                        Note
                    </Text>
                    <Textarea
                        aria-label="Note"
                        placeholder="Anything your advisor should know"
                        description={`${form.notes.length}/500`}
                        inputWrapperOrder={["label", "input", "description", "error"]}
                        value={form.notes}
                        onChange={(event) => update("notes", event.currentTarget.value)}
                        maxLength={500}
                        autosize
                        minRows={2}
                        disabled={closed}
                    />
                </Paper>
            </SimpleGrid>

            {saveError && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Unable to save preferences"
                >
                    <Stack gap={2}>
                        <Text fz={13}>{saveError.message}</Text>
                        {saveError.issues?.map((issue) => (
                            <Text key={`${issue.path}-${issue.message}`} fz={13}>
                                {issue.message}
                            </Text>
                        ))}
                    </Stack>
                </Alert>
            )}

            {!closed && (
                <Paper radius="xl" p="14px 24px">
                    <Flex justify="space-between" align="center" gap={12} wrap="wrap">
                        {saved ? (
                            <Text fz={14} fw={600} c="green.8">
                                Your preferences were saved.
                            </Text>
                        ) : dirty ? (
                            <Text fz={14} fw={600} c="orange.8">
                                You have unsaved changes
                            </Text>
                        ) : (
                            <Text fz={14} c="dimmed">
                                {firstTime ? "Nothing sent yet" : "No unsaved changes"}
                            </Text>
                        )}
                        <Button
                            leftSection={<IconDeviceFloppy size={16} />}
                            loading={saving}
                            onClick={() => void handleSave()}
                        >
                            {firstTime ? "Submit preferences" : "Update preferences"}
                        </Button>
                    </Flex>
                </Paper>
            )}
        </Stack>
    );
}

function SectionTitle({ title, hint }: { title: string; hint: string }) {
    return (
        <div style={{ marginBottom: 14 }}>
            <Text fz={16} fw={600}>
                {title}
            </Text>
            <Text fz={13} c="dimmed" mt={2}>
                {hint}
            </Text>
        </div>
    );
}

// The GUC teaching week, as on the timetable.
const TEACHING_DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];

type DayChoice = "preferredDays" | "avoidedDays" | "desiredDaysOff";
type DaySelection = Pick<SchedulingPreferencesInput, DayChoice>;

const DAY_OPTIONS: { key: DayChoice; label: string; on: CSSProperties }[] = [
    {
        key: "preferredDays",
        label: "Prefer",
        on: { background: "var(--mantine-color-brand-0)", color: "var(--mantine-color-brand-8)" },
    },
    {
        key: "avoidedDays",
        label: "Avoid",
        on: { background: "var(--mantine-color-red-0)", color: "var(--mantine-color-red-8)" },
    },
    {
        key: "desiredDaysOff",
        label: "Day off",
        on: {
            background:
                "repeating-linear-gradient(135deg, var(--mantine-color-gray-1) 0 6px, var(--mantine-color-gray-2) 6px 12px)",
            color: "var(--mantine-color-dark-6)",
        },
    },
];

/** One column per teaching day; each day is preferred, avoided, a day off, or left empty. */
function DayGrid({
    form,
    disabled,
    onChange,
}: {
    form: DaySelection;
    disabled: boolean;
    onChange: (next: DaySelection) => void;
}) {
    function choose(day: string, key: DayChoice) {
        const active = form[key].includes(day);
        const next: DaySelection = {
            preferredDays: form.preferredDays.filter((item) => item !== day),
            avoidedDays: form.avoidedDays.filter((item) => item !== day),
            desiredDaysOff: form.desiredDaysOff.filter((item) => item !== day),
        };
        if (!active) next[key] = [...next[key], day];
        onChange(next);
    }

    return (
        <ScrollArea type="auto" offsetScrollbars>
            <Box
                miw={600}
                style={{
                    display: "grid",
                    gridTemplateColumns: `repeat(${TEACHING_DAYS.length}, minmax(0, 1fr))`,
                    border: "1px solid var(--mantine-color-gray-2)",
                    borderRadius: 12,
                    overflow: "hidden",
                }}
            >
                {TEACHING_DAYS.map((day, index) => (
                    <Box
                        key={day}
                        role="group"
                        aria-label={day}
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            borderRight:
                                index < TEACHING_DAYS.length - 1
                                    ? "1px solid var(--mantine-color-gray-2)"
                                    : undefined,
                        }}
                    >
                        <Text
                            fz={14}
                            fw={600}
                            ta="center"
                            py={10}
                            bg="gray.0"
                            style={{ borderBottom: "1px solid var(--mantine-color-gray-2)" }}
                        >
                            {day}
                        </Text>
                        {DAY_OPTIONS.map((option, optionIndex) => {
                            const active = form[option.key].includes(day);
                            return (
                                <UnstyledButton
                                    key={option.key}
                                    disabled={disabled}
                                    aria-pressed={active}
                                    onClick={() => choose(day, option.key)}
                                    py={10}
                                    style={{
                                        textAlign: "center",
                                        fontSize: 13,
                                        fontWeight: active ? 700 : 400,
                                        color: "var(--mantine-color-gray-6)",
                                        borderBottom:
                                            optionIndex < DAY_OPTIONS.length - 1
                                                ? "1px solid var(--mantine-color-gray-1)"
                                                : undefined,
                                        cursor: disabled ? "not-allowed" : "pointer",
                                        ...(active ? option.on : {}),
                                    }}
                                >
                                    {option.label}
                                </UnstyledButton>
                            );
                        })}
                    </Box>
                ))}
            </Box>
        </ScrollArea>
    );
}

const RANGE_TONES = {
    prefer: {
        color: "brand",
        border: "var(--mantine-color-brand-1)",
        bg: "var(--mantine-color-brand-0)",
    },
    avoid: { color: "red", border: "var(--mantine-color-red-1)", bg: "var(--mantine-color-red-0)" },
} as const;

/** Req 57 time ranges: the added from-to ranges and a row to add another. */
function TimeRangeBox({
    label,
    tone,
    value,
    onChange,
    disabled,
}: {
    label: string;
    tone: keyof typeof RANGE_TONES;
    value: string[];
    onChange: (value: string[]) => void;
    disabled: boolean;
}) {
    const [start, setStart] = useState("");
    const [end, setEnd] = useState("");
    const [error, setError] = useState<string | null>(null);
    const colors = RANGE_TONES[tone];

    function handleAdd() {
        if (!start || !end) {
            setError("Choose a start and an end time.");
            return;
        }
        if (end <= start) {
            setError("The end time must be after the start time.");
            return;
        }

        const range = `${start}-${end}`;
        if (value.includes(range)) {
            setError("That range is already added.");
            return;
        }

        onChange([...value, range]);
        setStart("");
        setEnd("");
        setError(null);
    }

    return (
        <Stack
            gap={12}
            p="14px 16px"
            style={{
                borderRadius: 16,
                background: colors.bg,
                border: `1px solid ${colors.border}`,
            }}
        >
            <Flex justify="space-between" align="center">
                <Text fz={14} fw={700} c={`${colors.color}.8`}>
                    {label}
                </Text>
                <Text fz={12} c="dimmed">
                    {value.length} added
                </Text>
            </Flex>

            <Group gap={6} mih={28}>
                {value.length === 0 && (
                    <Text fz={13} c="dimmed">
                        None yet
                    </Text>
                )}
                {value.map((range) => (
                    <Badge
                        key={range}
                        variant="white"
                        color={colors.color}
                        size="lg"
                        radius="xl"
                        rightSection={
                            disabled ? null : (
                                <CloseButton
                                    size="xs"
                                    aria-label={`Remove ${range}`}
                                    onClick={() => onChange(value.filter((item) => item !== range))}
                                />
                            )
                        }
                    >
                        {range.replace("-", " – ")}
                    </Badge>
                ))}
            </Group>

            {!disabled && (
                <Group gap={8} align="flex-start" wrap="nowrap">
                    <TextInput
                        type="time"
                        aria-label={`${label} from`}
                        value={start}
                        onChange={(event) => setStart(event.currentTarget.value)}
                        w={120}
                    />
                    <Text fz={13} c="dimmed" mt={8}>
                        to
                    </Text>
                    <TextInput
                        type="time"
                        aria-label={`${label} to`}
                        value={end}
                        onChange={(event) => setEnd(event.currentTarget.value)}
                        w={120}
                        error={error}
                    />
                    <Button
                        variant="light"
                        leftSection={<IconPlus size={16} />}
                        onClick={handleAdd}
                    >
                        Add
                    </Button>
                </Group>
            )}
        </Stack>
    );
}
