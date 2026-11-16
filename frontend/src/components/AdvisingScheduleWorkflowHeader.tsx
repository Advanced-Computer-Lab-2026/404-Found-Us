import { Avatar, Box, Button, Group, Text } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { useNavigate } from "react-router";

type Step = 1 | 2 | 3;

export function AdvisingScheduleWorkflowHeader({
    studentId,
    studentName,
    major,
    semester,
    termName,
    backTo,
}: {
    studentId: string;
    studentName?: string;
    major?: string;
    semester?: number;
    termName?: string;
    step: Step;
    backTo: string;
}) {
    const navigate = useNavigate();
    const name = studentName ?? "Advising student";
    const initials = name
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase();
    return (
        <Box>
            <Button
                variant="subtle"
                color="brand"
                size="compact-sm"
                px={0}
                leftSection={<IconArrowLeft size={16} />}
                onClick={() => navigate(backTo)}
            >
                Back
            </Button>
            <Group
                justify="space-between"
                mt="sm"
                gap="md"
                wrap="wrap"
                px="md"
                py="sm"
                style={{
                    background: "var(--app-surface)",
                    border: "1px solid var(--app-border)",
                    borderRadius: 8,
                }}
            >
                <Group gap="sm" wrap="nowrap">
                    <Avatar color="brand" radius="xl" size={40}>
                        {initials}
                    </Avatar>
                    <Box>
                        <Text fw={700}>{name}</Text>
                        <Text size="sm" c="dimmed">
                            {studentId}
                            {major ? ` · ${major}` : ""}
                        </Text>
                    </Box>
                </Group>
                <Group gap="lg">
                    {semester !== undefined && (
                        <Box>
                            <Text size="xs" c="dimmed">
                                Current semester
                            </Text>
                            <Text fw={700}>Semester {semester}</Text>
                        </Box>
                    )}
                    {termName && (
                        <Box>
                            <Text size="xs" c="dimmed">
                                Academic term
                            </Text>
                            <Text fw={700}>{termName}</Text>
                        </Box>
                    )}
                </Group>
            </Group>
        </Box>
    );
}
