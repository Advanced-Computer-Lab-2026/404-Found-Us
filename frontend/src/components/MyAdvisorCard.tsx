import { useEffect, useState } from "react";
import { Anchor, Group, ThemeIcon } from "@mantine/core";
import { IconUserCheck, IconUserOff } from "@tabler/icons-react";
import { getMyAdvisor, type AdvisorSummary } from "../api/advisorManagement.ts";
import { EmptyState, ErrorState, Field, LoadingState, Panel, RecordRow } from "./ui/index.tsx";

export function MyAdvisorCard() {
    // undefined = still loading, null = no advisor assigned yet
    const [advisor, setAdvisor] = useState<AdvisorSummary | null | undefined>(undefined);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            try {
                const data = await getMyAdvisor();
                if (!cancelled) {
                    setAdvisor(data.assignedAdvisor);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Failed to load your advisor.");
                }
            }
        }

        void load();

        return () => {
            cancelled = true;
        };
    }, []);

    return (
        <Panel title="My advisor">
            {error && <ErrorState message={error} />}

            {!error && advisor === undefined && <LoadingState label="Loading your advisor…" />}

            {!error && advisor === null && (
                <EmptyState icon={IconUserOff} title="No advisor has been assigned to you yet." />
            )}

            {!error && advisor && (
                <RecordRow>
                    <Group gap={14} wrap="nowrap">
                        <ThemeIcon size={44} radius="xl" variant="light" color="brand">
                            <IconUserCheck size={22} />
                        </ThemeIcon>
                        <Group gap={32} wrap="wrap" style={{ minWidth: 0 }}>
                            <Field label="Advisor">{advisor.fullName}</Field>
                            <Field label="GUC email">
                                <Anchor href={`mailto:${advisor.email}`} fz={14}>
                                    {advisor.email}
                                </Anchor>
                            </Field>
                        </Group>
                    </Group>
                </RecordRow>
            )}
        </Panel>
    );
}
