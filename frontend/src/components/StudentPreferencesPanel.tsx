import { useEffect, useState, type ReactNode } from "react";

import {
    ActionIcon,
    Alert,
    Badge,
    Button,
    Chip,
    CloseButton,
    Flex,
    Group,
    Loader,
    Paper,
    Stack,
    TagsInput,
    Text,
    TextInput,
    Textarea,
} from "@mantine/core";

import {
    IconAlertCircle,
    IconArrowDown,
    IconArrowUp,
    IconDeviceFloppy,
    IconInfoCircle,
    IconPlus,
} from "@tabler/icons-react";

import {
    getAdvisingStudentPreferences,
    type SchedulingPreferences,
} from "../api/advisors.ts";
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

function valuesOf(
    preferences: SchedulingPreferences,
    key: string,
): string[] {
    const value = (preferences as unknown as Record<string, unknown>)[
        key
    ];

    return Array.isArray(value) ? (value as string[]) : [];
}

/*
 * Read-only view of the student's latest submitted preferences (Req 58).
 * Show it next to the draft schedule while it is created or updated.
 */
export function StudentPreferencesPanel({
    studentId,
}: {
    studentId: string;
}) {
    const [preferences, setPreferences] =
        useState<SchedulingPreferences | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            try {
                setLoading(true);
                setError(null);

                const data =
                    await getAdvisingStudentPreferences(studentId);

                if (!cancelled) {
                    setPreferences(data);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load preferences.",
                    );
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
        const ordered = [
            ...preferences.priorityOrder,
            ...Object.keys(PREFERENCE_LABELS),
        ];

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
                        {new Date(
                            preferences.updatedAt,
                        ).toLocaleString()}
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
                        No preferences submitted. You can still create a
                        schedule.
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
                                    background:
                                        "var(--mantine-color-brand-0)",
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
                                        <Text
                                            component="span"
                                            fz={12}
                                            fw={400}
                                            c="dimmed"
                                        >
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
                    <Stack
                        gap={4}
                        p="12px 14px"
                        bg="gray.0"
                        style={{ borderRadius: 16 }}
                    >
                        <Text fz={12} c="dimmed">
                            Note from student
                        </Text>

                        <Text fz={13}>{preferences.notes}</Text>
                    </Stack>
                )}
            </Stack>

            <Text fz={12} c="dimmed" mt={14}>
                Preferences are optional and never override academic or
                scheduling rules.
            </Text>
        </Paper>
    );
}

/* -------------------------------------------------------------------------- */
/* Student form (Req 57)                                                      */
/* -------------------------------------------------------------------------- */

const WEEK_DAYS = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
];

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
                    Move these sessions if a valid slot exists. Keep them if academic or
                    scheduling rules leave no other option.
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

    let deadlineLabel = "Not open";
    if (data.advisingDeadline) {
        deadlineLabel = closed
            ? `Closed ${formatDateTime(data.advisingDeadline)}`
            : `Open until ${formatDateTime(data.advisingDeadline)}`;
    }

    return (
        <Paper radius="xl" p={24}>
            <Stack gap={20}>
                <Flex justify="space-between" align="flex-start" gap={12} wrap="wrap">
                    <div>
                        <Text fz={18} fw={600}>
                            Scheduling preferences
                        </Text>
                        <Text fz={13} c="dimmed" mt={4}>
                            {data.term.name}
                            {data.preferences &&
                                ` · Last updated ${formatDateTime(data.preferences.updatedAt)}`}
                        </Text>
                    </div>

                    <Badge variant="light" color={closed ? "gray" : "green"} size="lg">
                        {deadlineLabel}
                    </Badge>
                </Flex>

                <Alert variant="light" color="blue" icon={<IconInfoCircle size={18} />}>
                    Preferences are optional and not guaranteed. Your advisor tries to meet
                    them when possible, but they cannot override mandatory courses,
                    prerequisites, published offerings, capacity, timetable clashes,
                    credit-hour limits or approved extra-hour rules.
                </Alert>

                {closed && (
                    <Alert variant="light" color="gray">
                        Preference submission is closed, so your preferences can no longer be
                        changed.
                    </Alert>
                )}

                <UnmetPreferencesAlert items={data.unmetPreferences} />

                <DayChips
                    label={PREFERENCE_LABELS.preferredDays ?? ""}
                    value={form.preferredDays}
                    onChange={(value) => update("preferredDays", value)}
                    disabled={closed}
                />
                <DayChips
                    label={PREFERENCE_LABELS.avoidedDays ?? ""}
                    value={form.avoidedDays}
                    onChange={(value) => update("avoidedDays", value)}
                    disabled={closed}
                />
                <DayChips
                    label={PREFERENCE_LABELS.desiredDaysOff ?? ""}
                    value={form.desiredDaysOff}
                    onChange={(value) => update("desiredDaysOff", value)}
                    disabled={closed}
                />

                <TimeRanges
                    label={PREFERENCE_LABELS.preferredTimeRanges ?? ""}
                    value={form.preferredTimeRanges}
                    onChange={(value) => update("preferredTimeRanges", value)}
                    disabled={closed}
                />
                <TimeRanges
                    label={PREFERENCE_LABELS.avoidedTimeRanges ?? ""}
                    value={form.avoidedTimeRanges}
                    onChange={(value) => update("avoidedTimeRanges", value)}
                    disabled={closed}
                />

                <TagsInput
                    label={PREFERENCE_LABELS.preferredGroups}
                    description="Type a group (for example T12) and press Enter"
                    value={form.preferredGroups}
                    onChange={(value) => update("preferredGroups", value)}
                    maxTags={10}
                    disabled={closed}
                />

                <Stack gap={8}>
                    <div>
                        <Text fz={14} fw={500}>
                            Priority
                        </Text>
                        <Text fz={12} c="dimmed">
                            Order your filled-in preferences from most to least important.
                        </Text>
                    </div>

                    {ranking.length === 0 && (
                        <Text fz={13} c="dimmed">
                            Fill in a preference above to rank it.
                        </Text>
                    )}

                    {ranking.map((category, index) => (
                        <Flex
                            key={category}
                            align="center"
                            gap={12}
                            p="8px 12px"
                            style={{
                                border: "1px solid var(--mantine-color-gray-2)",
                                borderRadius: 16,
                            }}
                        >
                            <Text fz={13} fw={600} c="brand" w={20}>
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

                <Textarea
                    label="Note (optional)"
                    description={`${form.notes.length}/500`}
                    value={form.notes}
                    onChange={(event) => update("notes", event.currentTarget.value)}
                    maxLength={500}
                    autosize
                    minRows={2}
                    disabled={closed}
                />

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

                {saved && (
                    <Alert variant="light" color="green">
                        Your preferences were saved.
                    </Alert>
                )}

                {!closed && (
                    <Button
                        leftSection={<IconDeviceFloppy size={16} />}
                        w="fit-content"
                        loading={saving}
                        onClick={() => void handleSave()}
                    >
                        {data.preferences ? "Update preferences" : "Submit preferences"}
                    </Button>
                )}
            </Stack>
        </Paper>
    );
}

function FieldLabel({ children }: { children: ReactNode }) {
    return (
        <Text fz={14} fw={500} mb={8}>
            {children}
        </Text>
    );
}

function DayChips({
    label,
    value,
    onChange,
    disabled,
}: {
    label: string;
    value: string[];
    onChange: (value: string[]) => void;
    disabled: boolean;
}) {
    return (
        <div>
            <FieldLabel>{label}</FieldLabel>
            <Chip.Group multiple value={value} onChange={onChange}>
                <Group gap={8}>
                    {WEEK_DAYS.map((day) => (
                        <Chip key={day} value={day} size="sm" disabled={disabled}>
                            {day}
                        </Chip>
                    ))}
                </Group>
            </Chip.Group>
        </div>
    );
}

function TimeRanges({
    label,
    value,
    onChange,
    disabled,
}: {
    label: string;
    value: string[];
    onChange: (value: string[]) => void;
    disabled: boolean;
}) {
    const [start, setStart] = useState("");
    const [end, setEnd] = useState("");
    const [error, setError] = useState<string | null>(null);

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
        <div>
            <FieldLabel>{label}</FieldLabel>

            {value.length > 0 && (
                <Group gap={8} mb={8}>
                    {value.map((range) => (
                        <Badge
                            key={range}
                            variant="light"
                            color="brand"
                            size="lg"
                            rightSection={
                                disabled ? null : (
                                    <CloseButton
                                        size="xs"
                                        aria-label={`Remove ${range}`}
                                        onClick={() =>
                                            onChange(value.filter((item) => item !== range))
                                        }
                                    />
                                )
                            }
                        >
                            {range}
                        </Badge>
                    ))}
                </Group>
            )}

            {!disabled && (
                <Group gap={8} align="flex-start">
                    <TextInput
                        type="time"
                        aria-label={`${label} start`}
                        value={start}
                        onChange={(event) => setStart(event.currentTarget.value)}
                        w={130}
                    />
                    <TextInput
                        type="time"
                        aria-label={`${label} end`}
                        value={end}
                        onChange={(event) => setEnd(event.currentTarget.value)}
                        w={130}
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
        </div>
    );
}