import { Group, Paper, Progress, ScrollArea, Stack, Text } from "@mantine/core";
import { CHOICE_QUESTION_TYPES, type FormQuestion } from "@404-found-us/shared";
import type { FormResultResponse } from "../../api/forms.ts";

function Bars({ counts, total }: { counts: [string, number][]; total: number }) {
    return (
        <Stack gap={10}>
            {counts.map(([label, count]) => {
                const percent = total ? Math.round((count / total) * 100) : 0;
                return (
                    <div key={label}>
                        <Group justify="space-between" mb={4}>
                            <Text size="sm">{label}</Text>
                            <Text size="xs" c="dimmed">
                                {count} ({percent}%)
                            </Text>
                        </Group>
                        <Progress value={percent} aria-label={`${label}: ${percent}%`} />
                    </div>
                );
            })}
        </Stack>
    );
}

function Summary({
    question,
    responses,
}: {
    question: FormQuestion;
    responses: FormResultResponse[];
}) {
    if (question.type === "team") {
        const accepted = responses.filter(
            (response) =>
                response.team.every((member) => member.status === "Accepted") &&
                response.team.length + 1 >= (question.teamSize?.min ?? 2),
        ).length;
        return (
            <Bars
                total={responses.length}
                counts={[
                    ["Complete teams", accepted],
                    ["Waiting or incomplete", responses.length - accepted],
                ]}
            />
        );
    }

    const values = responses
        .map((response) => response.answers[question.id])
        .filter((value) => value !== undefined && value !== "");
    const count = (
        <Text size="xs" c="dimmed">
            {values.length} of {responses.length} answered
        </Text>
    );

    if (CHOICE_QUESTION_TYPES.includes(question.type) || question.type === "rating") {
        const choices = question.type === "rating" ? ["1", "2", "3", "4", "5"] : question.options;
        const picked = values.flat().map(String);
        const average =
            question.type === "rating" && values.length
                ? values.reduce<number>((sum, value) => sum + Number(value), 0) / values.length
                : null;
        return (
            <Stack gap={10}>
                {count}
                {average !== null && <Text fw={600}>Average {average.toFixed(1)} of 5</Text>}
                <Bars
                    total={values.length}
                    counts={choices.map((choice) => [
                        choice,
                        picked.filter((value) => value === choice).length,
                    ])}
                />
            </Stack>
        );
    }

    if (question.type === "number" && values.length) {
        const numbers = values.map(Number);
        const average = numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
        return (
            <Stack gap={6}>
                {count}
                <Text size="sm">
                    Average {Number(average.toFixed(2))} · Lowest {Math.min(...numbers)} · Highest{" "}
                    {Math.max(...numbers)}
                </Text>
            </Stack>
        );
    }

    // Free text and dates are listed; files are downloaded from each response.
    const listed = ["short_text", "long_text", "date"].includes(question.type);
    return (
        <Stack gap={6}>
            {count}
            {listed && values.length > 0 && (
                <ScrollArea.Autosize mah={220}>
                    <Stack gap={6}>
                        {values.map((value, index) => (
                            <Text key={index} size="sm" style={{ whiteSpace: "pre-wrap" }}>
                                {String(value)}
                            </Text>
                        ))}
                    </Stack>
                </ScrollArea.Autosize>
            )}
        </Stack>
    );
}

export function QuestionSummary({
    question,
    responses,
}: {
    question: FormQuestion;
    responses: FormResultResponse[];
}) {
    return (
        <Paper p={20}>
            <Stack gap={12}>
                <Text fw={600}>{question.label}</Text>
                <Summary question={question} responses={responses} />
            </Stack>
        </Paper>
    );
}
