import { useEffect, useState } from "react";

import { Alert, Flex, Loader, Paper, Stack, Text } from "@mantine/core";

import { IconAlertCircle } from "@tabler/icons-react";

import {
    getAdvisingStudentPreferences,
    type SchedulingPreferences,
} from "../api/advisors.ts";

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

function formatUpdatedAt(value: string): string {
    return new Date(value).toLocaleString("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
    });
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
    // fields, which are shown as normal rows with a "–" instead of a rank.
    const rankedRows: { key: PreferenceKey; values: string[] }[] = [];
    const unrankedRows: { key: PreferenceKey; values: string[] }[] = [];

    if (preferences) {
        const ordered = [
            ...preferences.priorityOrder,
            ...Object.keys(PREFERENCE_LABELS),
        ];
        const seen = new Set<string>();

        for (const key of ordered) {
            if (!(key in PREFERENCE_LABELS)) continue;
            if (seen.has(key)) continue;
            seen.add(key);

            const values = valuesOf(preferences, key);

            if (values.length === 0) continue;

            if (preferences.priorityOrder.includes(key)) {
                rankedRows.push({ key, values });
            } else {
                unrankedRows.push({ key, values });
            }
        }
    }

    return (
        <Paper
            bg="white"
            radius={24}
            p={20}
            withBorder
            style={{
                borderColor: "var(--mantine-color-gray-1)",
                // Stay in view while the advisor scrolls the schedule
                position: "sticky",
                top: 16,
                maxHeight: "calc(100vh - 32px)",
                overflowY: "auto",
            }}
        >
            <Text fz={18} fw={600}>
                Student Preferences
            </Text>

            <Flex
                justify="space-between"
                align="baseline"
                columnGap={8}
                rowGap={2}
                wrap="wrap"
                mt={2}
            >
                <Text fz={12} c="dimmed" style={{ whiteSpace: "nowrap" }}>
                    {rankedRows.length > 0
                        ? "In priority order"
                        : "Submitted preferences"}
                </Text>

                {preferences?.updatedAt && (
                    <Text fz={11} c="dimmed" style={{ whiteSpace: "nowrap" }}>
                        Updated {formatUpdatedAt(preferences.updatedAt)}
                    </Text>
                )}
            </Flex>

            <Stack gap={8} mt={12}>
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
                    rankedRows.map((row, index) => (
                        <PreferenceRow
                            key={row.key}
                            label={PREFERENCE_LABELS[row.key]}
                            values={row.values}
                            rank={index + 1}
                        />
                    ))}

                {!loading &&
                    !error &&
                    unrankedRows.length > 0 &&
                    rankedRows.length > 0 && (
                        <Text fz={12} c="dimmed" mt={2}>
                            Not ranked
                        </Text>
                    )}

                {!loading &&
                    !error &&
                    unrankedRows.map((row) => (
                        <PreferenceRow
                            key={row.key}
                            label={PREFERENCE_LABELS[row.key]}
                            values={row.values}
                            rank={null}
                        />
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

            <Text fz={12} c="dimmed" mt={12}>
                Preferences are optional and never override academic or
                scheduling rules.
            </Text>
        </Paper>
    );
}

function PreferenceRow({
    label,
    values,
    rank,
}: {
    label: string;
    values: string[];
    rank: number | null;
}) {
    return (
        <Flex
            gap={10}
            align="center"
            p="8px 12px"
            style={{
                border: "1px solid var(--mantine-color-gray-2)",
                borderRadius: 14,
            }}
        >
            <Flex
                w={22}
                h={22}
                align="center"
                justify="center"
                style={{
                    borderRadius: "50%",
                    background: "var(--mantine-color-brand-0)",
                    flexShrink: 0,
                }}
            >
                <Text fz={11} fw={600} c="brand">
                    {rank ?? "–"}
                </Text>
            </Flex>

            <div>
                <Text fz={13} fw={600} lh={1.3}>
                    {label}
                </Text>

                <Text fz={12} c="dimmed" lh={1.3}>
                    {values.join(", ")}
                </Text>
            </div>
        </Flex>
    );
}