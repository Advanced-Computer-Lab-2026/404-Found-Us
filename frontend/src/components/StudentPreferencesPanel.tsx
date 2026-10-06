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