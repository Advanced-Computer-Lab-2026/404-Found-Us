import { Badge, Box, Flex, Paper, Stack, Text, Title } from "@mantine/core";
import type { StudentDetails } from "../api/students.ts";
import { formatDate } from "../utils/format.ts";

interface AdvisorHistoryCardProps {
    student: StudentDetails;
}

export function AdvisorHistoryCard({ student }: AdvisorHistoryCardProps) {
    const history = student.advisorHistory ?? [];

    return (
        <Paper p="xl" withBorder style={{ borderColor: "var(--mantine-color-gray-1)" }}>
            <Title order={4} mb="lg">
                Advisor History
            </Title>

            {history.length === 0 ? (
                <Text fz="sm" c="dimmed">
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
                                <Text fz="sm" fw={600}>
                                    {entry.fullName}
                                </Text>
                                <Text fz="xs" c="dimmed">
                                    {entry.email}
                                </Text>
                            </Box>
                            <Flex align="center" gap="sm">
                                <Text fz="xs" c="dimmed">
                                    {formatDate(entry.assignedAt)} to{" "}
                                    {entry.unassignedAt
                                        ? formatDate(entry.unassignedAt)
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
