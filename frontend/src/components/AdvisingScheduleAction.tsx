import { useEffect, useState } from "react";
import { Box, Button, Stack } from "@mantine/core";
import { IconCalendarEvent } from "@tabler/icons-react";
import { useLocation, useNavigate } from "react-router";
import { ErrorState } from "./ui/index.tsx";
import { getActiveTerm } from "../api/terms.ts";
import {
    createAdvisingDraft,
    getAdvisingSchedule,
    type AdvisingSchedule,
} from "../api/advisingSchedules.ts";

interface ActionState {
    studentId: string;
    termId: string;
    schedule: AdvisingSchedule | null;
}

export function AdvisingScheduleAction({ studentId }: { studentId: string }) {
    const navigate = useNavigate();
    const location = useLocation();
    const [state, setState] = useState<ActionState | null>(null);
    const [loading, setLoading] = useState(true);
    const [creating, setCreating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            setLoading(true);
            setState(null);
            setError(null);

            try {
                const term = await getActiveTerm();

                if (!term) {
                    throw new Error("No active academic term is configured.");
                }

                const schedule = await getAdvisingSchedule(studentId, term._id);

                if (!cancelled) {
                    setState({
                        studentId,
                        termId: term._id,
                        schedule,
                    });
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Unable to load schedule.");
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        }

        void load();

        return () => {
            cancelled = true;
        };
    }, [studentId, attempt]);

    const ready = state?.studentId === studentId;

    async function handleOpen() {
        if (!state || !ready || creating) return;

        setError(null);

        try {
            setCreating(true);

            if (!state.schedule) {
                await createAdvisingDraft(studentId, state.termId);
            }

            navigate(
                `/advising-students/${encodeURIComponent(studentId)}` +
                    `/advising-schedule/courses?termId=${encodeURIComponent(state.termId)}`,
                { state: { workflowReturnTo: `${location.pathname}${location.search}` } },
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to open schedule.");
        } finally {
            setCreating(false);
        }
    }

    const label = !ready
        ? "Schedule"
        : !state.schedule
          ? "Create Draft"
          : state.schedule.status === "draft"
            ? "Continue Draft"
            : "View Schedule";

    return (
        <Stack gap={8} align="flex-end" maw="100%">
            <Button
                variant="filled"
                color="brand"
                leftSection={<IconCalendarEvent size={18} />}
                loading={loading || creating}
                disabled={!ready}
                onClick={() => void handleOpen()}
            >
                {label}
            </Button>

            {error && (
                <Box maw={400}>
                    <ErrorState
                        message={`Schedule unavailable. ${error}`}
                        onRetry={() => setAttempt((value) => value + 1)}
                    />
                </Box>
            )}
        </Stack>
    );
}
