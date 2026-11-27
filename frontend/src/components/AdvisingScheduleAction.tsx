import { useEffect, useState } from "react";
import { ActionIcon, Alert, Button, Stack, Tooltip } from "@mantine/core";
import {
    IconAlertCircle,
    IconCalendarEvent,
    IconEye,
    IconFilePlus,
    IconPencil,
} from "@tabler/icons-react";
import { useNavigate } from "react-router";
import { getActiveTerm } from "../api/terms.ts";
import {
    createAdvisingDraft,
    getAdvisingSchedule,
    type AdvisingSchedule,
} from "../api/advisingSchedules.ts";
import { useAuth } from "../context/AuthContext.tsx";

interface ActionState {
    studentId: string;
    termId: string;
    schedule: Pick<AdvisingSchedule, "status"> | null;
}

/** Opens a student's schedule: starts a draft, continues it, or shows the finished one. */
export function AdvisingScheduleAction({
    studentId,
    known,
    inList = false,
    quiet = false,
    iconOnly = false,
}: {
    studentId: string;
    /** What a list already loaded; without it the button asks for itself. */
    known?: Pick<ActionState, "termId" | "schedule">;
    /** A smaller, lighter button for a table row. */
    inList?: boolean;
    /** With inList: an outlined button of fixed width, so a column of them lines up and stays calm. */
    quiet?: boolean;
    /**
     * With inList: a small icon named in a tooltip: a file-plus to create a draft (which
     * saves one at once), a pencil to continue it, an eye to view the finished schedule.
     */
    iconOnly?: boolean;
}) {
    const navigate = useNavigate();
    const { user } = useAuth();
    const [loaded, setLoaded] = useState<ActionState | null>(null);
    const isKnown = known !== undefined;
    const [loading, setLoading] = useState(!isKnown);
    const [creating, setCreating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (isKnown) return;
        let cancelled = false;

        async function load() {
            setLoading(true);
            setLoaded(null);
            setError(null);

            try {
                const term = await getActiveTerm();

                if (!term) {
                    throw new Error("No active academic term is configured.");
                }

                const schedule = await getAdvisingSchedule(studentId, term._id);

                if (!cancelled) {
                    setLoaded({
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
    }, [studentId, attempt, isKnown]);

    const state: ActionState | null = known ? { studentId, ...known } : loaded;
    const ready = state?.studentId === studentId;

    async function handleOpen() {
        if (!state || !ready || creating) return;

        setError(null);

        try {
            if (!state.schedule) {
                setCreating(true);
                await createAdvisingDraft(studentId, state.termId);
                navigate(
                    `/advising-students/${encodeURIComponent(studentId)}` +
                        `/advising-schedule/courses?termId=${encodeURIComponent(state.termId)}`,
                );
                return;
            }

            if (state.schedule.status !== "draft") {
                const id = encodeURIComponent(studentId);
                navigate(
                    user?.role === "Advisor"
                        ? `/advising-students/${id}/schedule`
                        : `/schedule?student=${id}`,
                );
                return;
            }

            navigate(
                `/advising-students/${encodeURIComponent(studentId)}` +
                    `/advising-schedule/courses?termId=${encodeURIComponent(state.termId)}`,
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
          ? "Create draft"
          : state.schedule.status === "draft"
            ? "Continue draft"
            : "View schedule";

    const icon = !ready ? (
        <IconPencil size={18} />
    ) : !state.schedule ? (
        <IconFilePlus size={18} />
    ) : state.schedule.status === "draft" ? (
        <IconPencil size={18} />
    ) : (
        <IconEye size={18} />
    );

    // Icon mode keeps a failure inside the icon, so the table row keeps its height:
    // the icon turns red, the tooltip says what went wrong, and a click tries again
    // (loading the schedule again if that failed, otherwise opening it again).
    const busy = loading || creating;
    const failed = Boolean(error) && !busy;
    const iconLabel = failed
        ? `${error} — click to try again.`
        : !ready
          ? "Loading schedule…"
          : label;

    function handleIconClick() {
        if (busy) return;
        if (failed && !ready) {
            setAttempt((value) => value + 1);
            return;
        }
        if (ready) void handleOpen();
    }

    return (
        <Stack gap={8} align={inList ? "center" : "flex-end"} maw="100%">
            {inList && iconOnly ? (
                <Tooltip label={iconLabel} withArrow multiline maw={260}>
                    <ActionIcon
                        variant="subtle"
                        color={failed ? "red" : undefined}
                        aria-label={iconLabel}
                        loading={busy}
                        // data-disabled, not disabled: it looks disabled but still shows
                        // its tooltip, which a disabled button would not.
                        data-disabled={(!ready && !failed) || undefined}
                        onClick={handleIconClick}
                    >
                        {failed ? <IconAlertCircle size={18} /> : icon}
                    </ActionIcon>
                </Tooltip>
            ) : (
                <Button
                    variant={inList ? (quiet ? "default" : "light") : "filled"}
                    size={inList ? "xs" : "sm"}
                    w={inList && quiet ? 124 : undefined}
                    leftSection={inList ? undefined : <IconCalendarEvent size={18} />}
                    loading={loading || creating}
                    disabled={!ready}
                    onClick={() => void handleOpen()}
                >
                    {label}
                </Button>
            )}

            {error && !(inList && iconOnly) && (
                <Alert color="red" title="Schedule unavailable" maw={400}>
                    {error}
                    <Button
                        variant="subtle"
                        color="red"
                        size="compact-sm"
                        mt={8}
                        onClick={() => setAttempt((value) => value + 1)}
                    >
                        Retry
                    </Button>
                </Alert>
            )}
        </Stack>
    );
}
