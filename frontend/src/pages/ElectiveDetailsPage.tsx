import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import { Anchor, Badge, Box, Group, Progress, SimpleGrid, Stack, Table, Text } from "@mantine/core";
import { ElectiveSection, ElectiveFact } from "../components/electives/ElectiveSection.tsx";
import { IconSparkles } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import { ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import {
    ElectiveAttributes,
    MatchScore,
    ReasonList,
    SeatsLeft,
} from "../components/electives/ElectiveParts.tsx";
import { attributeLabel } from "../components/electives/electiveLabels.ts";
import { getElective } from "../api/electives.ts";
import { useLoad } from "../hooks/useLoad.ts";

function Aspect({ label, value, hint }: { label: string; value: number | null; hint: ReactNode }) {
    return (
        <Box>
            <Group justify="space-between" mb={4}>
                <Text fz="sm" fw={600}>
                    {label}
                </Text>
                <Text fz="sm" c="dimmed">
                    {value === null ? "Not used" : `${value}%`}
                </Text>
            </Group>
            <Progress value={value ?? 0} color={value === null ? "gray" : "brand"} size="sm" />
            <Text fz="xs" c="dimmed" mt={4}>
                {hint}
            </Text>
        </Box>
    );
}

/** Req 135: one elective in full, and why it was or was not recommended. */
export function ElectiveDetailsPage() {
    const { courseCode = "" } = useParams<{ courseCode: string }>();
    const result = useLoad(() => getElective(courseCode), courseCode);
    const elective = result.data?.elective;
    // The survey link only helps while elective selection is open.
    const surveyOpen = result.data?.window.status === "open";

    const header = <AppHeader title={elective?.courseName ?? "Elective"} titleSize={27} />;
    if (result.error) {
        return (
            <Stack gap={16}>
                {header}
                <ErrorState message={result.error} onRetry={result.reload} />
            </Stack>
        );
    }
    if (!elective) {
        return (
            <Stack gap={16}>
                {header}
                <LoadingState />
            </Stack>
        );
    }

    return (
        <Stack gap={16}>
            {header}
            <ElectiveSection
                title={`${elective.courseCode} · ${elective.creditHours} credit hours`}
                actions={
                    elective.recommended ? (
                        <Badge
                            color="green"
                            variant="light"
                            leftSection={<IconSparkles size={12} />}
                        >
                            Recommended for you
                        </Badge>
                    ) : undefined
                }
            >
                <Stack gap={16}>
                    {elective.description && <Text>{elective.description}</Text>}
                    <ElectiveAttributes elective={elective} />
                    <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="md">
                        <ElectiveFact label="Seats">
                            <SeatsLeft elective={elective} />
                        </ElectiveFact>
                        <ElectiveFact label="Teaching">
                            {elective.teachingStyle ? attributeLabel(elective.teachingStyle) : "—"}
                        </ElectiveFact>
                        <ElectiveFact label="Assessment">
                            {elective.assessmentStyle
                                ? attributeLabel(elective.assessmentStyle)
                                : "—"}
                        </ElectiveFact>
                        <ElectiveFact label="Workload">
                            {elective.workload
                                ? attributeLabel(elective.workload).replace(" workload", "")
                                : "—"}
                        </ElectiveFact>
                    </SimpleGrid>
                </Stack>
            </ElectiveSection>

            <SimpleGrid cols={{ base: 1, md: 2 }} spacing={16}>
                <ElectiveSection
                    title={elective.recommended ? "Why it is recommended" : "How it fits you"}
                    description={
                        elective.rank
                            ? `Number ${elective.rank} of your eligible electives`
                            : "Not ranked: it has no seats left"
                    }
                >
                    <Group align="flex-start" gap={20} wrap="nowrap">
                        <MatchScore score={elective.score} size={84} />
                        <Box style={{ flex: 1 }}>
                            <ReasonList reasons={elective.reasons} cautions={elective.cautions} />
                        </Box>
                    </Group>
                </ElectiveSection>

                <ElectiveSection title="What the match is based on">
                    <Stack gap={14}>
                        <Aspect
                            label="Your survey answers"
                            value={elective.parts.survey}
                            hint={
                                elective.parts.survey === null ? (
                                    surveyOpen ? (
                                        <>
                                            <Anchor
                                                component={Link}
                                                to="/electives/survey"
                                                fz="xs"
                                                fw={600}
                                            >
                                                Take the survey
                                            </Anchor>{" "}
                                            to include how you like to learn and what interests you.
                                        </>
                                    ) : (
                                        "The survey is closed, so this match uses your academic record only."
                                    )
                                ) : (
                                    <>
                                        How many of your answers this elective fits.
                                        {surveyOpen && (
                                            <>
                                                {" "}
                                                <Anchor
                                                    component={Link}
                                                    to="/electives/survey"
                                                    fz="xs"
                                                    fw={600}
                                                >
                                                    Edit your answers
                                                </Anchor>
                                            </>
                                        )}
                                    </>
                                )
                            }
                        />
                        <Aspect
                            label="Your academic record"
                            value={elective.parts.academic}
                            hint="Your grades in its prerequisites and related courses, or your GPA."
                        />
                    </Stack>
                </ElectiveSection>
            </SimpleGrid>

            <ElectiveSection title="Prerequisites" flush>
                {elective.prerequisites.length === 0 ? (
                    <Text fz="sm" c="dimmed" p="md">
                        This elective has no prerequisites.
                    </Text>
                ) : (
                    <Table verticalSpacing="sm" horizontalSpacing="md">
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>Course</Table.Th>
                                <Table.Th>Status</Table.Th>
                                <Table.Th>Your grade</Table.Th>
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {elective.prerequisites.map((prerequisite) => (
                                <Table.Tr key={prerequisite.courseCode}>
                                    <Table.Td>
                                        <Text fz="sm" fw={600}>
                                            {prerequisite.courseCode}
                                        </Text>
                                        {prerequisite.courseName && (
                                            <Text fz="xs" c="dimmed">
                                                {prerequisite.courseName}
                                            </Text>
                                        )}
                                    </Table.Td>
                                    <Table.Td>
                                        <StatusBadge
                                            status={prerequisite.status ?? "not started"}
                                        />
                                    </Table.Td>
                                    <Table.Td>{prerequisite.grade ?? "—"}</Table.Td>
                                </Table.Tr>
                            ))}
                        </Table.Tbody>
                    </Table>
                )}
            </ElectiveSection>
        </Stack>
    );
}
