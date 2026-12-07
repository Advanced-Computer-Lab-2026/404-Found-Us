import { useState } from "react";
import { Badge, Group, Paper, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import type { StudentInternship } from "../api/internships.ts";
import { EmptyState } from "./ui/PageStates.tsx";
import { formatDate } from "../utils/format.ts";

/** Req 129: the internship postings linked to one student. */
export function StudentInternships({
    items,
    highlightId,
    emptyText,
}: {
    items: StudentInternship[];
    highlightId?: string | null;
    emptyText: string;
}) {
    // Read the clock once per mount, not on every render.
    const [now] = useState(() => Date.now());
    if (items.length === 0)
        return <EmptyState framed title="No internship postings" text={emptyText} />;
    return (
        <Stack gap="md">
            {items.map(({ posting, status }) => {
                const closed = new Date(posting.signUpDeadline).getTime() < now;
                return (
                    <Paper
                        key={posting._id}
                        withBorder
                        p="lg"
                        radius="md"
                        id={`internship-${posting._id}`}
                        style={
                            highlightId === posting._id
                                ? { borderColor: "var(--mantine-primary-color-filled)" }
                                : undefined
                        }
                    >
                        <Stack gap="sm">
                            <Group justify="space-between" align="flex-start">
                                <div>
                                    <Title order={4}>{posting.title}</Title>
                                    <Text fz="sm" c="dimmed">
                                        Supervised by {posting.supervisorName}
                                    </Text>
                                </div>
                                <Group gap="xs">
                                    <Badge variant="light" color="green">
                                        {status}
                                    </Badge>
                                    {closed && (
                                        <Badge variant="light" color="gray">
                                            Sign-up closed
                                        </Badge>
                                    )}
                                </Group>
                            </Group>
                            <Text fz="sm" style={{ whiteSpace: "pre-line" }}>
                                {posting.description}
                            </Text>
                            <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
                                <Fact label="Duration" value={`${posting.durationWeeks} weeks`} />
                                <Fact
                                    label="Dates"
                                    value={`${formatDate(posting.startDate)} – ${formatDate(posting.endDate)}`}
                                />
                                <Fact label="Places" value={String(posting.capacity)} />
                                <Fact
                                    label="Sign up by"
                                    value={formatDate(posting.signUpDeadline)}
                                />
                            </SimpleGrid>
                        </Stack>
                    </Paper>
                );
            })}
        </Stack>
    );
}

function Fact({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <Text fz="xs" c="dimmed">
                {label}
            </Text>
            <Text fz="sm" fw={500}>
                {value}
            </Text>
        </div>
    );
}
