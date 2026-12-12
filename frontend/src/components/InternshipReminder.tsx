import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Button, Group, Modal, RingProgress, Stack, Text } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";
import {
    INTERNSHIP_REMINDER_KEY,
    REQUIRED_INTERNSHIP_WEEKS,
    internshipWeeks,
    weeksState,
} from "../utils/internships.ts";
import { getMyInternshipApplications } from "../api/internships.ts";

// After logging in, every advising student who isn't accepted to a current or
// upcoming internship is reminded of the internship weeks they still have to
// complete, even with an application pending. Accepted internships that
// already ended count as completed weeks. Once per login, a recommendation
// only: closing it changes nothing.
export function InternshipReminder() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [opened, setOpened] = useState(false);
    const [completed, setCompleted] = useState(0);

    useEffect(() => {
        if (user?.role !== "Advising Student") return;
        if (!sessionStorage.getItem(INTERNSHIP_REMINDER_KEY)) return;
        getMyInternshipApplications()
            .then((applications) => {
                // Used up only now, once the answer is in, so a refresh or
                // another page doesn't show it again. (Taking it before the
                // request would lose it when React re-runs this effect.)
                if (!sessionStorage.getItem(INTERNSHIP_REMINDER_KEY)) return;
                sessionStorage.removeItem(INTERNSHIP_REMINDER_KEY);
                // Accepted to one that hasn't ended: they're already doing it. A pending
                // application doesn't count: they may still be rejected.
                const current = applications.some((a) => {
                    const state = weeksState(a);
                    return state === "in-progress";
                });
                if (current) return;
                // Same count as the tracker on the internships page.
                const weeks = internshipWeeks(applications);
                if (weeks.remaining === 0) return;
                setCompleted(weeks.completed);
                setOpened(true);
            })
            // A reminder that fails to load is simply not shown.
            .catch(() => undefined);
    }, [user?.role]);

    const required = REQUIRED_INTERNSHIP_WEEKS;
    const remaining = required - completed;

    return (
        <Modal
            opened={opened}
            onClose={() => setOpened(false)}
            title="Complete your internship weeks"
            centered
            radius="lg"
            styles={{ title: { fontWeight: 600, fontSize: 18 } }}
        >
            <Stack gap="md">
                <Stack gap="md" align="center">
                    <RingProgress
                        size={150}
                        thickness={12}
                        roundCaps
                        sections={
                            // No section at 0, or the round cap draws a dot.
                            completed > 0
                                ? [{ value: (completed / required) * 100, color: "brand.8" }]
                                : []
                        }
                        label={
                            <Stack gap={0} align="center">
                                <Text fz={32} fw={700} lh={1}>
                                    {remaining}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    weeks left
                                </Text>
                            </Stack>
                        }
                    />
                    <Stack gap={8} w="100%">
                        <WeekRow label="Required" weeks={required} />
                        <WeekRow label="Completed" weeks={completed} />
                        <WeekRow label="Remaining" weeks={remaining} color="orange.7" last />
                    </Stack>
                </Stack>
                <Group gap={6} wrap="nowrap">
                    <IconInfoCircle size={16} color="var(--mantine-color-dimmed)" />
                    <Text fz="sm" c="dimmed">
                        A recommendation only. You can keep using the system as usual.
                    </Text>
                </Group>
                <Group justify="flex-end" gap="xs">
                    <Button variant="default" onClick={() => setOpened(false)}>
                        Not now
                    </Button>
                    <Button
                        // The strong brand blue (shade 8), not the theme's lighter default.
                        color="brand.8"
                        onClick={() => {
                            setOpened(false);
                            navigate("/my-internships");
                        }}
                    >
                        Browse internal internships
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}

function WeekRow({
    label,
    weeks,
    color,
    last = false,
}: {
    label: string;
    weeks: number;
    color?: string;
    last?: boolean;
}) {
    return (
        <Group
            justify="space-between"
            pb={last ? 0 : 6}
            style={last ? undefined : { borderBottom: "1px solid var(--mantine-color-gray-2)" }}
        >
            <Text fz="sm" c="dimmed">
                {label}
            </Text>
            <Text fz="sm" fw={600} c={color}>
                {weeks} week{weeks === 1 ? "" : "s"}
            </Text>
        </Group>
    );
}
