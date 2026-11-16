import { Badge, Box, Flex, Stack, Text } from "@mantine/core";
import type { StudentDetails } from "../api/students.ts";
import { EmptyState, Panel, RecordRow } from "./ui/index.tsx";

interface AdvisorHistoryCardProps {
    student: StudentDetails;
}

export function AdvisorHistoryCard({ student }: AdvisorHistoryCardProps) {
    const history = student.advisorHistory ?? [];

    return (
        <Panel title="Advisor History">
            {history.length === 0 ? (
                <EmptyState title="No previous advisors" />
            ) : (
                <Stack gap={8}>
                    {history.map((entry, index) => (
                        <RecordRow key={`${entry.advisorId}-${index}`}>
                            <Flex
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
                        </RecordRow>
                    ))}
                </Stack>
            )}
        </Panel>
    );
}
