import { Link } from "react-router";
import { Anchor, Box, Group, Paper, RingProgress, SimpleGrid, Stack, Text, ThemeIcon } from "@mantine/core";
import { IconCheck, IconClock, IconPlayerPlay, IconX } from "@tabler/icons-react";
import { formatDate } from "../utils/format.ts";
import { internshipWeeks, weeksState } from "../utils/internships.ts";
import type { StudentInternship } from "../api/internships.ts";

// A student tracks their internship weeks: how many are done, running and
// left, and how each of their applications counts toward them.

const STATES = {
    completed: { icon: IconCheck, color: "green", note: "Completed" },
    "in-progress": {
        icon: IconPlayerPlay,
        color: "brand",
        note: "In progress · counts once it ends",
    },
    waiting: { icon: IconClock, color: "orange", note: "Applied · counts once accepted" },
    "not-counted": { icon: IconX, color: "gray", note: "Rejected · doesn't count" },
} as const;

export function InternshipWeeksCard({ applications }: { applications: StudentInternship[] }) {
    const weeks = internshipWeeks(applications);
    const done = weeks.remaining === 0;
    // "My history": the internships the student was accepted into. Current or
    // upcoming ones first (earliest start first), then finished ones (most
    // recently ended first). Applied and rejected ones stay in My applications.
    const history = applications
        .filter((a) => a.status === "Accepted")
        .sort((a, b) => {
            const aDone = weeksState(a) === "completed";
            const bDone = weeksState(b) === "completed";
            if (aDone !== bDone) return aDone ? 1 : -1;
            return aDone
                ? b.posting.endDate.localeCompare(a.posting.endDate)
                : a.posting.startDate.localeCompare(b.posting.startDate);
        });

    return (
        // Fills its column, so it ends level with the list card beside it.
        <Paper withBorder p="xl" radius="lg" h="100%">
            <Stack gap="xl">
                {/* The weeks: the ring, then the three figures with room to breathe. */}
                <Group gap={40} wrap="wrap" align="center">
                    <RingProgress
                        size={140}
                        thickness={12}
                        roundCaps
                        sections={
                            // No section at 0, or the round cap draws a dot.
                            weeks.completed > 0
                                ? [
                                      {
                                          value: Math.min(
                                              100,
                                              (weeks.completed / weeks.required) * 100,
                                          ),
                                          color: done ? "green" : "brand.8",
                                      },
                                  ]
                                : []
                        }
                        label={
                            <Stack gap={2} align="center">
                                <Text fz={30} fw={700} lh={1}>
                                    {weeks.completed}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    of {weeks.required} weeks
                                </Text>
                            </Stack>
                        }
                    />
                    <Stack gap="lg" style={{ flex: 1, minWidth: 260 }}>
                        <div>
                            <Text fw={600} fz="lg">
                                Your internship weeks
                            </Text>
                            <Text fz="sm" c="dimmed" mt={4}>
                                {done
                                    ? "You've completed all your internship weeks."
                                    : `${weeks.remaining} week${weeks.remaining === 1 ? "" : "s"} left to complete. Internships you were accepted to count once they end.`}
                            </Text>
                        </div>
                        <SimpleGrid cols={3} spacing="md">
                            <Stat label="Completed" weeks={weeks.completed} bg="brand.0" />
                            <Stat label="In progress" weeks={weeks.inProgress} bg="gray.0" />
                            <Stat
                                label="Remaining"
                                weeks={weeks.remaining}
                                bg={done ? "green.0" : "orange.0"}
                                color={done ? "green.8" : "orange.8"}
                            />
                        </SimpleGrid>
                    </Stack>
                </Group>

                {/* My history, always shown; an entry opens that internship. */}
                <Box>
                    <Text fz="sm" fw={600} c="brand.8">
                        My history ({history.length})
                    </Text>
                    {history.length > 0 ? (
                        <Stack gap={0} mt="xs">
                            {history.map((a) => (
                                <HistoryRow key={a.posting._id} item={a} />
                            ))}
                        </Stack>
                    ) : (
                        <Text fz="sm" c="dimmed" mt="xs">
                            Internships you are accepted into appear here, current ones first.
                        </Text>
                    )}
                </Box>
            </Stack>
        </Paper>
    );
}

function Stat({
    label,
    weeks,
    bg,
    color,
}: {
    label: string;
    weeks: number;
    bg: string;
    color?: string;
}) {
    return (
        <Box bg={bg} px="md" py="sm" style={{ borderRadius: 12 }}>
            <Text fz="sm" c={color ?? "dimmed"}>
                {label}
            </Text>
            <Text fz={22} fw={700} c={color} mt={2}>
                {weeks} wk{weeks === 1 ? "" : "s"}
            </Text>
        </Box>
    );
}

function HistoryRow({ item }: { item: StudentInternship }) {
    const state = weeksState(item);
    const { icon: Icon, color, note } = STATES[state];
    const { posting } = item;
    return (
        <Group
            wrap="nowrap"
            gap="sm"
            py="sm"
            style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}
        >
            <ThemeIcon variant="light" color={color} radius="xl" size={32}>
                <Icon size={16} />
            </ThemeIcon>
            <Box style={{ flex: 1, minWidth: 0 }}>
                <Anchor
                    component={Link}
                    to={`/my-internships/${posting._id}?show=applied`}
                    fz="sm"
                    fw={600}
                    c="inherit"
                    display="block"
                >
                    {posting.title}
                </Anchor>
                <Text fz="xs" c="dimmed">
                    {formatDate(posting.startDate)} – {formatDate(posting.endDate)} · {note}
                </Text>
            </Box>
            <Text fz="sm" fw={600} c={state === "completed" ? "green.8" : "dimmed"} ta="right">
                {state === "completed"
                    ? `+${posting.durationWeeks} wks`
                    : state === "in-progress"
                      ? `${posting.durationWeeks} wks`
                      : "—"}
            </Text>
        </Group>
    );
}
