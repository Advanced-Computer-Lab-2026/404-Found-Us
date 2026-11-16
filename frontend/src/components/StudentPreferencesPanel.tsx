import { useEffect, useState } from "react";

import { Badge, Flex, Stack, Text } from "@mantine/core";

import { getAdvisingStudentPreferences, type SchedulingPreferences } from "../api/advisors.ts";
import { ErrorState, Field, LoadingState, Panel, RecordRow, SectionLabel } from "./ui/index.tsx";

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
export function StudentPreferencesPanel({ studentId }: { studentId: string }) {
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
    // fields, which are shown as normal rows with a "–" instead of a rank.
    const rankedRows: { key: PreferenceKey; values: string[] }[] = [];
    const unrankedRows: { key: PreferenceKey; values: string[] }[] = [];

    if (preferences) {
        const ordered = [...preferences.priorityOrder, ...Object.keys(PREFERENCE_LABELS)];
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
        <Panel
            title="Student preferences"
            description={
                preferences?.updatedAt ? `Updated ${formatUpdatedAt(preferences.updatedAt)}` : undefined
            }
            // Stay in view while the advisor scrolls the schedule
            style={{ position: "sticky", top: 16, maxHeight: "calc(100vh - 32px)", overflowY: "auto" }}
        >
            <Stack gap={8}>
                {loading && <LoadingState label="Loading preferences…" />}

                {error && !loading && <ErrorState message={`Unable to load preferences. ${error}`} />}

                {!loading && !error && !preferences && (
                    <Text fz={14} c="dimmed">
                        No preferences submitted. You can still create a schedule.
                    </Text>
                )}

                {!loading && !error && rankedRows.length > 0 && <SectionLabel>In priority order</SectionLabel>}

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

                {!loading && !error && unrankedRows.length > 0 && rankedRows.length > 0 && (
                    <SectionLabel>Not ranked</SectionLabel>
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
                    <RecordRow>
                        <Field label="Note from student">
                            <Text fz={13}>{preferences.notes}</Text>
                        </Field>
                    </RecordRow>
                )}
            </Stack>

            {!loading && !error && rankedRows.length > 0 && (
                <Text fz={12} c="dimmed" mt={12}>
                    Preferences are optional and never override academic or scheduling rules.
                </Text>
            )}
        </Panel>
    );
}

function PreferenceRow({ label, values, rank }: { label: string; values: string[]; rank: number | null }) {
    return (
        <RecordRow>
            <Flex gap={10} align="center">
                <Badge variant="light" color="brand" circle size="md" style={{ flexShrink: 0 }}>
                    {rank ?? "–"}
                </Badge>

                <div style={{ minWidth: 0 }}>
                    <Text fz={13} fw={650} lh={1.3}>
                        {label}
                    </Text>

                    <Text fz={12} c="dimmed" lh={1.3}>
                        {values.join(", ")}
                    </Text>
                </div>
            </Flex>
        </RecordRow>
    );
}
