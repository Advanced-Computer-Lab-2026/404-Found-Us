import { Badge, Box, SimpleGrid, Stack, Text } from "@mantine/core";
import { ElectiveSection } from "./ElectiveSection.tsx";
import { ElectiveChoicesReview } from "./ElectiveChoicesReview.tsx";
import { IconSparkles } from "@tabler/icons-react";
import { DataTable } from "../ui/DataTable.tsx";
import { ErrorState, LoadingState } from "../ui/PageStates.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { MatchScore, ReasonList, SeatsLeft } from "./ElectiveParts.tsx";
import { getStudentElectives, type Elective, type SurveyStatus } from "../../api/electives.ts";
import { useLoad } from "../../hooks/useLoad.ts";
import { formatDateTime } from "../../utils/format.ts";

const SURVEY_LABELS: Record<SurveyStatus, string> = {
    not_started: "Not started",
    draft: "Draft",
    submitted: "Submitted",
    skipped: "Skipped",
};

/**
 * Req 138: an advising student's elective survey answers and the electives
 * recommended to them, for their Advisor or the Coordinator.
 */
export function StudentElectivesPanel({ studentId }: { studentId: string }) {
    const result = useLoad(() => getStudentElectives(studentId), studentId);

    if (result.error) return <ErrorState message={result.error} onRetry={result.reload} />;
    if (!result.data) return <LoadingState />;
    const { survey, electives, surveyUsed } = result.data;

    const columns = [
        {
            key: "rank",
            header: "#",
            align: "center" as const,
            width: 56,
            render: (row: Elective) => row.rank ?? "–",
        },
        {
            key: "course",
            header: "Elective",
            align: "left" as const,
            render: (row: Elective) => (
                <Stack gap={2}>
                    <Text fz="sm" fw={600}>
                        {row.courseName}{" "}
                        {row.recommended && (
                            <Badge
                                size="xs"
                                color="green"
                                variant="light"
                                leftSection={<IconSparkles size={10} />}
                            >
                                Recommended
                            </Badge>
                        )}
                    </Text>
                    <Text fz="xs" c="dimmed">
                        {row.courseCode} · {row.creditHours} credit hours
                    </Text>
                </Stack>
            ),
        },
        {
            key: "match",
            header: "Match",
            render: (row: Elective) => <MatchScore score={row.score} size={48} />,
        },
        {
            key: "reasons",
            header: "Reasons",
            align: "left" as const,
            render: (row: Elective) => (
                <ReasonList reasons={row.reasons} cautions={row.cautions} limit={3} />
            ),
        },
        {
            key: "seats",
            header: "Seats",
            width: 120,
            nowrap: true,
            render: (row: Elective) => <SeatsLeft elective={row} />,
        },
    ];

    return (
        <Stack gap={16}>
            {/* Req 139: the choices to approve or reject come first. */}
            <ElectiveChoicesReview studentId={studentId} />
            <ElectiveSection
                title="Survey answers"
                description={
                    survey.submittedAt
                        ? `Submitted ${formatDateTime(survey.submittedAt)}`
                        : survey.status === "draft" && survey.updatedAt
                          ? `Draft last saved ${formatDateTime(survey.updatedAt)}; not used until submitted`
                          : "The student has not submitted the survey"
                }
                actions={
                    <StatusBadge status={survey.status} label={SURVEY_LABELS[survey.status]} />
                }
            >
                {survey.status === "submitted" || survey.status === "draft" ? (
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                        {survey.questions.map((question) => (
                            <Box key={question.key}>
                                <Text fz="xs" c="dimmed">
                                    {question.text}
                                </Text>
                                <Text fz="sm" fw={500}>
                                    {question.answerLabels && question.answerLabels.length > 0
                                        ? question.type === "ranking"
                                            ? question.answerLabels
                                                  .map((label, index) => `${index + 1}. ${label}`)
                                                  .join("  ")
                                            : question.answerLabels.join(", ")
                                        : "No answer"}
                                </Text>
                            </Box>
                        ))}
                    </SimpleGrid>
                ) : (
                    <Text fz="sm" c="dimmed">
                        Recommendations below use only the student's academic record.
                    </Text>
                )}
            </ElectiveSection>

            <ElectiveSection
                title="Recommended electives"
                description={
                    surveyUsed
                        ? "Ranked by survey answers and academic record"
                        : "Ranked by academic record"
                }
                flush
            >
                <DataTable
                    columns={columns}
                    rows={electives}
                    rowKey={(row) => row.courseCode}
                    noun="electives"
                    minWidth={760}
                    empty={{
                        title: "No eligible electives",
                        text: "No published elective this term is open to this student.",
                    }}
                />
            </ElectiveSection>
        </Stack>
    );
}
