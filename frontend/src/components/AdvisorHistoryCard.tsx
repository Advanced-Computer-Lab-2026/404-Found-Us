import { Badge, Box, Flex, Paper, Stack, Text, Title } from "@mantine/core";
import type { StudentDetails } from "../api/students.ts";

interface AdvisorHistoryCardProps {
    student: StudentDetails;
}

export function AdvisorHistoryCard({ student }: AdvisorHistoryCardProps) {
    const history = student.advisorHistory ?? [];

    return (
        <Paper
            radius={24}
            p="xl"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <Title order={4} mb="lg">
                Advisor History
            </Title>

            {history.length === 0 ? (
                <Text fz={14} c="dimmed">
                    No previous advisors
                </Text>
            ) : (
                <Stack gap={12}>
                    {history.map((entry, index) => (
                        <Flex
                            key={`${entry.advisorId}-${index}`}
                            justify="space-between"
                            align="center"
                            wrap="wrap"
                            gap="sm"
                        >
                            <Box>
                                <Text fz={14} fw={600}>
                                    {entry.fullName}
                                </Text>
                                <Text fz={12} c="dimmed">
                                    {entry.email}
                                </Text>
                            </Box>
                            <Flex align="center" gap="sm">
                                <Text fz={12} c="dimmed">
                                    {new Date(entry.assignedAt).toLocaleDateString()} to{" "}
                                    {entry.unassignedAt
                                        ? new Date(entry.unassignedAt).toLocaleDateString()
                                        : "now"}
                                </Text>
                                {!entry.unassignedAt && (
                                    <Badge variant="light" color="brand" size="sm">
                                        Current
                                    </Badge>
                                )}
                            </Flex>
                        </Flex>
                    ))}
                </Stack>
            )}
        </Paper>
    );
}