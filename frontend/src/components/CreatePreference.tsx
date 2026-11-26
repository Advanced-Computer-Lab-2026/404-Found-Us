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
    Paper,
    ScrollArea,
    Stack,
    Select,
    TagsInput,
    Text,
    Textarea,
    UnstyledButton,
} from "@mantine/core";

import {
    IconAlertCircle,
    IconDeviceFloppy,
    IconInfoCircle,
    IconLock,
    IconPlus,
        IconArrowDown,
    IconArrowUp,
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
import { formatDateTime } from "../utils/format.ts";
import { LoadingState } from "./ui/PageStates.tsx";
import { showSuccess } from "../utils/feedback.ts";
import { UnsavedChangesGuard } from "./ui/UnsavedChangesGuard.tsx";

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
            p="lg"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <Flex justify="space-between" align="flex-start" gap={12}>
                <div>
                    <Text fz="lg" fw={600}>
                        Student preferences
                    </Text>

                    <Text fz="xs" c="dimmed" mt={4}>
                        In priority order
                    </Text>
                </div>

                {preferences?.updatedAt && (
                    <Text fz="xs" c="dimmed" ta="right">
                        Updated
                        <br />
                        {formatDateTime(preferences.updatedAt)}
                    </Text>
                )}
            </Flex>

            <Stack gap={10} mt={18}>
                {loading && (
                    <LoadingState variant="list" rows={3} />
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
                    <Text fz="sm" c="dimmed">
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
                                <Text fz="xs" fw={600} c="brand">
                                    {row.ranked ? index + 1 : "–"}
                                </Text>
                            </Flex>

                            <div>
                                <Text fz="sm" fw={600}>
                                    {PREFERENCE_LABELS[row.key]}
                                    {!row.ranked && (
                                        <Text component="span" fz="xs" fw={400} c="dimmed">
                                            {" "}
                                            · not ranked
                                        </Text>
                                    )}
                                </Text>

                                <Text fz="xs" c="dimmed" mt={2}>
                                    {row.values.join(", ")}
                                </Text>
                            </div>
                        </Flex>
                    ))}

                {!loading && !error && preferences?.notes && (
                    <Stack gap={4} p="12px 14px" bg="gray.0" style={{ borderRadius: 16 }}>
                        <Text fz="xs" c="dimmed">
                            Note from student
                        </Text>

                        <Text fz="xs">{preferences.notes}</Text>
                    </Stack>
                )}
            </Stack>

            <Text fz="xs" c="dimmed" mt={14}>
                Preferences are optional and never override academic or scheduling rules.
            </Text>
        </Paper>
    );
}

/* -------------------------------------------------------------------------- */
/* Student form (Req 57)                                                      */
/* -------------------------------------------------------------------------- */

const CATEGORIES = Object.keys(PREFERENCE_LABELS) as PreferenceCategory[];

// Kept short in the form, like slot-change notes; the API allows 500, so older notes still save.
const NOTE_LIMIT = 150;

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

/**
 * Whether the form says the same as the saved preferences. Days and groups are
 * sets, so their order does not count; the priority order does.
 */
function sameForm(a: SchedulingPreferencesInput, b: SchedulingPreferencesInput): boolean {
    const normal = (form: SchedulingPreferencesInput) => ({
        ...form,
        preferredDays: [...form.preferredDays].sort(),
        avoidedDays: [...form.avoidedDays].sort(),
        desiredDaysOff: [...form.desiredDaysOff].sort(),
        preferredGroups: [...form.preferredGroups].sort(),
        notes: form.notes ?? "",
    });
    return JSON.stringify(normal(a)) === JSON.stringify(normal(b));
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
                    <Text key={`${item.preference}-${item.value}`} fz="xs">
                        <Text component="span" fz="xs" fw={600}>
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
            color="orange"
            icon={<IconInfoCircle size={18} />}
            title="Preference conflicts"
        >
            <Stack gap={4}>
                <Text fz="xs" c="dimmed">
                    Move these sessions if a valid slot exists. Keep them if academic or scheduling
                    rules leave no other option.
                </Text>
                {items.map((item) => (
                    <Text key={`${item.preference}-${item.value}`} fz="xs">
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

    // A day is preferred, avoided or a day off, never two at once.
    function setDays(
        next: Pick<SchedulingPreferencesInput, "preferredDays" | "avoidedDays" | "desiredDaysOff">,
    ) {
        setForm((current) => ({ ...current, ...next }));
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

    /** Saves and reloads; throws when saving fails (the leave dialog shows why). */
    async function savePreferences() {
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
        showSuccess("Preferences saved", "Your advisor can see them.");
    }

    async function handleSave() {
        setSaving(true);
        setSaveError(null);
        setSaved(false);

        try {
            await savePreferences();
        } catch (err) {
            setSaveError(
                err instanceof ApiError ? err : new ApiError(0, "Failed to save preferences."),
            );
        } finally {
            setSaving(false);
        }
    }

        if (loading) {
        return <LoadingState variant="list" rows={3} />;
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
    // Changed only if it differs from what is saved, so undoing an edit clears it.
    const dirty = !sameForm(
        form,
        data.preferences ? formValues(data.preferences) : EMPTY_PREFERENCES,
    );
    const ranking = rankedCategories(form);
    const firstTime = !data.preferences;

    let deadlineLabel = "Not open";
    if (data.advisingDeadline) {
        deadlineLabel = closed
            ? `Closed ${formatDateTime(data.advisingDeadline)}`
            : `Open until ${formatDateTime(data.advisingDeadline)}`;
    }

    // Deadline passed: no form at all, just the message.
    if (closed) {
        return (
            <Paper px={22} py={16}>
                <Flex justify="space-between" align="center" gap={12} wrap="wrap" pb={12}>
                    <Text fz={17} fw={600}>
                        Scheduling preferences
                    </Text>
                    <Badge variant="light" color="gray" size="lg">
                        {deadlineLabel}
                    </Badge>
                </Flex>
                <Stack
                    align="center"
                    gap={4}
                    py={28}
                    style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}
                >
                    <IconLock size={24} color="var(--mantine-color-gray-6)" />
                    <Text fw={600}>The deadline has passed</Text>
                    <Text fz="sm" c="dimmed" ta="center">
                        {data.advisingDeadline
                            ? `Scheduling preferences closed on ${formatDateTime(data.advisingDeadline)}. `
                            : ""}
                        You can no longer make changes.
                    </Text>
                </Stack>
            </Paper>
        );
    }

    return (
        <Paper px={22} py={16}>
            <UnsavedChangesGuard
                when={dirty}
                what="preferences"
                onSave={savePreferences}
                saveHint="Your advisor only sees preferences once they are saved."
            />

            <Flex justify="space-between" align="center" gap={12} wrap="wrap" pb={12}>
                <div>
                    <Text fz={17} fw={600}>
                        Scheduling preferences
                    </Text>
                    <Text fz="xs" c="dimmed" mt={2}>
                        {data.preferences
                            ? `Last updated ${formatDateTime(data.preferences.updatedAt)}`
                            : "Not sent yet"}
                    </Text>
                </div>
                <Badge variant="light" color="green" size="lg">
                    {deadlineLabel}
                </Badge>
            </Flex>

            <PrefRow title="Days" hint="One option per day. Leave empty if you don't mind.">
                <DayGrid form={form} disabled={false} onChange={setDays} />
            </PrefRow>

            <PrefRow title="Time ranges">
    <Flex gap={28} wrap="wrap" align="flex-start">
        <Box style={{ flex: "1 1 380px" }}>
            <TimeRangeRow
                label="Prefer"
                tone="prefer"
                value={form.preferredTimeRanges}
                otherValue={form.avoidedTimeRanges}
                onChange={(value) => update("preferredTimeRanges", value)}
            />
        </Box>
        <Box style={{ flex: "1 1 380px" }}>
            <TimeRangeRow
                label="Avoid"
                tone="avoid"
                value={form.avoidedTimeRanges}
                otherValue={form.preferredTimeRanges}
                onChange={(value) => update("avoidedTimeRanges", value)}
            />
        </Box>
    </Flex>
</PrefRow>
<Flex
    direction={{ base: "column", md: "row" }}
    gap={28}
    py={14}
    style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}
>
    <Box style={{ flex: 1, minWidth: 0 }}>
        <Text fz="sm" fw={600} mb={10}>
            Priority
        </Text>

        {ranking.length === 0 ? (
            <Text fz="xs" c="dimmed">
                Fill in a preference to rank it.
            </Text>
        ) : (
            <Stack gap={0}>
                {ranking.map((category, index) => (
                    <Flex
                        key={category}
                        align="center"
                        gap={10}
                        py={6}
                        style={{
                            borderTop: index > 0 ? "1px solid var(--mantine-color-gray-2)" : undefined,
                        }}
                    >
                        <Text fz="xs" fw={700} c="brand" w={16}>
                            {index + 1}
                        </Text>
                        <Text fz="sm" style={{ flex: 1 }}>
                            {PREFERENCE_LABELS[category]}
                        </Text>
                        <ActionIcon
                            size="sm"
                            variant="subtle"
                            color="gray"
                            aria-label={`Move ${PREFERENCE_LABELS[category]} up`}
                            disabled={index === 0}
                            onClick={() => move(category, -1)}
                        >
                            <IconArrowUp size={14} />
                        </ActionIcon>
                        <ActionIcon
                            size="sm"
                            variant="subtle"
                            color="gray"
                            aria-label={`Move ${PREFERENCE_LABELS[category]} down`}
                            disabled={index === ranking.length - 1}
                            onClick={() => move(category, 1)}
                        >
                            <IconArrowDown size={14} />
                        </ActionIcon>
                    </Flex>
                ))}
            </Stack>
        )}
    </Box>

    <Stack gap={16} style={{ flex: 1, minWidth: 0 }}>
        <Box>
            <Text fz="sm" fw={600} mb={8}>
                Groups
            </Text>
            <TagsInput
                aria-label={PREFERENCE_LABELS.preferredGroups}
                placeholder="Type a group, for example T12, and press Enter"
                value={form.preferredGroups}
                onChange={(value) => update("preferredGroups", value)}
                maxTags={10}
            />
        </Box>

        <Box>
            <Flex justify="space-between" align="baseline" mb={8}>
                <Text fz="sm" fw={600}>
                    Note
                </Text>
                <Text fz="xs" c="dimmed">
                    {form.notes.length}/{NOTE_LIMIT}
                </Text>
            </Flex>
            <Textarea
                aria-label="Note"
                placeholder="Anything your advisor should know"
                value={form.notes}
                onChange={(event) => update("notes", event.currentTarget.value)}
                maxLength={NOTE_LIMIT}
                autosize
                minRows={2}
            />
        </Box>
    </Stack>
</Flex>

            {saveError && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Unable to save preferences"
                    mb={12}
                >
                    <Stack gap={2}>
                        <Text fz="xs">{saveError.message}</Text>
                        {saveError.issues?.map((issue) => (
                            <Text key={`${issue.path}-${issue.message}`} fz="xs">
                                {issue.message}
                            </Text>
                        ))}
                    </Stack>
                </Alert>
            )}

            <Flex
                justify="space-between"
                align="center"
                gap={12}
                wrap="wrap"
                pt={12}
                style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}
            >
                {saved ? (
                    <Text fz="sm" fw={600} c="green.8">
                        Your preferences were saved.
                    </Text>
                ) : dirty ? (
                    <Text fz="sm" fw={600} c="orange.8">
                        You have unsaved changes
                    </Text>
                ) : (
                    <Text fz="sm" c="dimmed">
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
    );
}

function PrefRow({
    title,
    hint,
    children,
}: {
    title: string;
    hint?: string;
    children: React.ReactNode;
}) {
    return (
        <Flex
            direction={{ base: "column", md: "row" }}
            gap={{ base: 8, md: 18 }}
            py={14}
            style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}
        >
            <Box w={{ base: "100%", md: 140 }} style={{ flexShrink: 0 }}>
                <Text fz="sm" fw={600}>
                    {title}
                </Text>
                {hint && (
                    <Text fz="xs" c="dimmed" mt={2}>
                        {hint}
                    </Text>
                )}
            </Box>
            <Box style={{ flex: 1, minWidth: 0 }}>{children}</Box>
        </Flex>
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
                            fz="sm"
                            fw={600}
                            ta="center"
                            py={8}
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
                                    py={6}
                                    style={{
                                        textAlign: "center",
                                        fontSize: "var(--mantine-font-size-xs)",
                                        fontWeight: active ? 700 : 400,
                                        color: "var(--mantine-color-gray-7)",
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


const START_TIMES = [
    { value: "08:15", label: "8:15 AM" },
    { value: "10:00", label: "10:00 AM" },
    { value: "11:45", label: "11:45 AM" },
    { value: "13:45", label: "1:45 PM" },
    { value: "15:45", label: "3:45 PM" },
];

const END_TIMES = [
    { value: "09:45", label: "9:45 AM" },
    { value: "11:30", label: "11:30 AM" },
    { value: "13:15", label: "1:15 PM" },
    { value: "15:15", label: "3:15 PM" },
    { value: "17:15", label: "5:15 PM" },
];

const RANGE_TONES = {
    prefer: { color: "brand", dot: "var(--mantine-color-brand-5)" },
    avoid: { color: "red", dot: "var(--mantine-color-red-6)" },
} as const;

function timeLabel(value: string): string {
    return [...START_TIMES, ...END_TIMES].find((time) => time.value === value)?.label ?? value;
}

function rangesOverlap(a: string, b: string): boolean {
    const [aStart, aEnd] = a.split("-");
    const [bStart, bEnd] = b.split("-");
    return aStart < bEnd && bStart < aEnd;
}

/** Req 57 time ranges: pick a start and an end from the teaching slots, then add. */
function TimeRangeRow({
    label,
    tone,
    value,
    otherValue,
    onChange,
}: {
    label: string;
    tone: keyof typeof RANGE_TONES;
    value: string[];
    otherValue: string[];
    onChange: (value: string[]) => void;
}) {
    const [start, setStart] = useState<string | null>(null);
    const [end, setEnd] = useState<string | null>(null);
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
        if (value.some((item) => rangesOverlap(item, range))) {
            setError("That overlaps a range you already added.");
            return;
        }
        if (otherValue.some((item) => rangesOverlap(item, range))) {
            setError(
                tone === "prefer"
                    ? "That overlaps your avoided times."
                    : "That overlaps your preferred times.",
            );
            return;
        }

        onChange([...value, range]);
        setStart(null);
        setEnd(null);
        setError(null);
    }

    return (
        <Box py={6}>
            <Group gap={8} wrap="wrap">
                <Group gap={6} w={64} wrap="nowrap">
                    <Box w={7} h={7} style={{ borderRadius: "50%", background: colors.dot }} />
                    <Text fz="xs" fw={600}>
                        {label}
                    </Text>
                </Group>

                <Select
                    size="xs"
                    aria-label={`${label} time from`}
                    placeholder="From"
                    data={START_TIMES.map((time) => ({
                        ...time,
                        disabled: end !== null && time.value >= end,
                    }))}
                    value={start}
                    onChange={setStart}
                    allowDeselect={false}
                    w={104}
                />
                <Text fz="xs" c="dimmed">
                    to
                </Text>
                <Select
                    size="xs"
                    aria-label={`${label} time to`}
                    placeholder="To"
                    data={END_TIMES.map((time) => ({
                        ...time,
                        disabled: start !== null && time.value <= start,
                    }))}
                    value={end}
                    onChange={setEnd}
                    allowDeselect={false}
                    w={104}
                />
                <Button
                    size="xs"
                    variant="light"
                    leftSection={<IconPlus size={14} />}
                    onClick={handleAdd}
                >
                    Add
                </Button>

                {value.map((range) => {
                    const [from, to] = range.split("-");
                    return (
                        <Badge
                            key={range}
                            variant="light"
                            color={colors.color}
                            size="md"
                            radius="xl"
                            rightSection={
                                <CloseButton
                                    size="xs"
                                    aria-label={`Remove ${range}`}
                                    onClick={() => onChange(value.filter((item) => item !== range))}
                                />
                            }
                        >
                            {timeLabel(from)} – {timeLabel(to)}
                        </Badge>
                    );
                })}
            </Group>
            {error && (
                <Text fz="xs" c="red" mt={4} ml={72}>
                    {error}
                </Text>
            )}
        </Box>
    );
}