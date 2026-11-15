import { Avatar, Box, Button, Group, Text, Title } from "@mantine/core";
import { IconArrowLeft, IconChevronRight } from "@tabler/icons-react";
import { useNavigate } from "react-router";

type Step = 1 | 2 | 3;

export function AdvisingScheduleWorkflowHeader({
    studentId,
    studentName,
    major,
    semester,
    termName,
    step,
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
    const steps: { label: string; value: Step }[] = [
        { label: "Courses", value: 1 },
        { label: "Slots", value: 2 },
        { label: "Review", value: 3 },
    ];

    return (
        <Box
            className="advising-workflow-header"
            pb="md"
            style={{ borderBottom: "1px solid var(--mantine-color-gray-3)" }}
        >
            <Button
                variant="subtle"
                color="dark"
                size="compact-sm"
                px={0}
                leftSection={<IconArrowLeft size={16} />}
                onClick={() => navigate(backTo)}
            >
                Back
            </Button>
            <Title order={1} size="h2" mt={8}>
                Create an advising schedule
            </Title>
            <Group
                className="advising-workflow-student"
                justify="space-between"
                mt="lg"
                gap="md"
                wrap="wrap"
                px="md"
                py="sm"
                style={{
                    background: "var(--mantine-color-brand-0)",
                    border: "1px solid var(--mantine-color-brand-2)",
                    borderRadius: 12,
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
            <Group
                className="advising-workflow-steps"
                gap={8}
                mt="lg"
                role="list"
                aria-label="Schedule creation steps"
            >
                {steps.map((item, index) => (
                    <Group
                        key={item.value}
                        gap={8}
                        role="listitem"
                        aria-current={item.value === step ? "step" : undefined}
                    >
                        <Box
                            px="sm"
                            py={6}
                            style={{
                                borderRadius: 8,
                                background:
                                    item.value === step
                                        ? "var(--mantine-color-brand-1)"
                                        : "transparent",
                            }}
                        >
                            <Text
                                size="sm"
                                fw={item.value === step ? 700 : 500}
                                c={item.value === step ? "brand.9" : "dimmed"}
                            >
                                {item.value} · {item.label}
                            </Text>
                        </Box>
                        {index < steps.length - 1 && (
                            <IconChevronRight size={16} color="var(--mantine-color-gray-5)" />
                        )}
                    </Group>
                ))}
            </Group>
        </Box>
    );
}
