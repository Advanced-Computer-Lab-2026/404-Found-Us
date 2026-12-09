import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Button, Group, Modal, RingProgress, Stack, Text } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { useAuth } from "../context/AuthContext.tsx";
import {
    INTERNSHIP_REMINDER_KEY,
    REQUIRED_INTERNSHIP_WEEKS,
    internshipEnded,
} from "../utils/internships.ts";
import { getMyInternshipApplications } from "../api/internships.ts";

// After logging in, an advising student who isn't signed up for a current or
// upcoming internship is reminded of the internship weeks they still have to
// complete. Internships that already ended count as completed weeks. Once per
// login, a recommendation only: closing it changes nothing.
export function InternshipReminder() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [opened, setOpened] = useState(false);
    const [completed, setCompleted] = useState(0);

    useEffect(() => {
        if (user?.role !== "Advising Student") return;
        if (!sessionStorage.getItem(INTERNSHIP_REMINDER_KEY)) return;
        // Req 138: applications for now; only accepted ones should count once
        // accepting exists (Req 141).
        getMyInternshipApplications()
            // Req 143: the list now holds every status; rejected and withdrawn
            // applications are not internships the student is doing.
            .then((all) => all.filter((a) => a.status === "Applied" || a.status === "Accepted"))
            .then((signUps) => {
                // Used up only now, once the answer is in, so a refresh or
                // another page doesn't show it again. (Taking it before the
                // request would lose it when React re-runs this effect.)
                if (!sessionStorage.getItem(INTERNSHIP_REMINDER_KEY)) return;
                sessionStorage.removeItem(INTERNSHIP_REMINDER_KEY);
                const ended = signUps.filter((s) => internshipEnded(s.posting.endDate));
                // Signed up for one that hasn't ended: they're already on it.
                if (ended.length < signUps.length) return;
                const done = ended.reduce((sum, s) => sum + s.posting.durationWeeks, 0);
                if (done >= REQUIRED_INTERNSHIP_WEEKS) return;
                setCompleted(done);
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
