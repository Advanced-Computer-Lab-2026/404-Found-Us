import { useState } from "react";
import { Link } from "react-router";
import {
    Anchor,
    Box,
    Collapse,
    Group,
    Paper,
    RingProgress,
    SimpleGrid,
    Stack,
    Text,
    ThemeIcon,
    UnstyledButton,
} from "@mantine/core";
import { IconCheck, IconChevronDown, IconClock, IconPlayerPlay, IconX } from "@tabler/icons-react";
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
    const [showHistory, setShowHistory] = useState(false);
    const done = weeks.remaining === 0;

    return (
        <Paper withBorder p="lg" radius="lg">
            <Stack gap="md">
                <Group gap="xl" wrap="wrap" align="center">
                    <RingProgress
                        size={110}
                        thickness={10}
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
                            <Stack gap={0} align="center">
                                <Text fz={24} fw={700} lh={1}>
                                    {weeks.completed}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    of {weeks.required} weeks
                                </Text>
                            </Stack>
                        }
                    />
                    <Stack gap="sm" style={{ flex: 1, minWidth: 240 }}>
                        <div>
                            <Text fw={600}>Your internship weeks</Text>
                            <Text fz="sm" c="dimmed">
                                {done
                                    ? "You've completed all your internship weeks."
                                    : `${weeks.remaining} week${weeks.remaining === 1 ? "" : "s"} left to complete. Internships you were accepted to count once they end.`}
                            </Text>
                        </div>
                        <SimpleGrid cols={3} spacing="xs">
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

                {applications.length > 0 && (
                    <Box>
                        <UnstyledButton
                            onClick={() => setShowHistory((s) => !s)}
                            aria-expanded={showHistory}
                        >
                            <Group gap={6}>
                                <Text fz="sm" fw={600} c="brand.8">
                                    {showHistory ? "Hide" : "Show"} week history (
                                    {applications.length})
                                </Text>
                                <IconChevronDown
                                    size={16}
                                    color="var(--mantine-color-brand-8)"
                                    style={{
                                        transform: showHistory ? "rotate(180deg)" : undefined,
                                        transition: "transform 150ms",
                                    }}
                                />
                            </Group>
                        </UnstyledButton>
                        <Collapse expanded={showHistory}>
                            <Stack gap={0} mt="xs">
                                {applications.map((a) => (
                                    <HistoryRow key={a.posting._id} item={a} />
                                ))}
                            </Stack>
                        </Collapse>
                    </Box>
                )}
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
        <Box bg={bg} p="xs" style={{ borderRadius: 10 }}>
            <Text fz="xs" c={color ?? "dimmed"}>
                {label}
            </Text>
            <Text fz="lg" fw={700} c={color}>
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
            py="xs"
            style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}
        >
            <ThemeIcon variant="light" color={color} radius="xl" size={30}>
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
