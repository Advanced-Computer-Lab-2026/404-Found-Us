import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Alert, Badge, Box, Button, Group, Paper, Stack, Table, Text, TextInput, ThemeIcon } from "@mantine/core";
import { IconArrowForward, IconChartBar, IconSend } from "@tabler/icons-react";
import { AppHeader } from "../../components/AppHeader.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { askAnalyticsQuestion } from "../../api/analytics.ts";
import { ApiError } from "../../api/client.ts";

type AnalyticsAnswer = {
    title: string;
    term?: string;
    summary: string;
    columns?: string[];
    rows?: (string | number)[][];
    suggestions?: string[];
    collapseBreakdown?: boolean;
    topics?: string[];
    metric?: string;
    values?: Record<string, unknown>;
};

type Turn = { question: string; answer: AnalyticsAnswer };

const questions = {
    failures: "Which courses had the most failures this term?",
    failRate: "What was the fail rate for CSEN 601?",
    gradeSpread: "Show the grade spread",
};

// The sample answers are replaced by the real API (askAnalyticsQuestion).
// const sampleAnswers: Record<keyof typeof questions, AnalyticsAnswer> = {
//     failures: {
//         title: "Courses with the most failures",
//         term: "Winter 2026",
//         summary: "CSEN 601 had the most failures, with 20 students.",
//         columns: ["Course", "Students who failed"],
//         rows: [["CSEN 601", 20], ["DMET 501", 12], ["CSEN 503", 9]],
//         suggestions: [questions.failRate, questions.gradeSpread],
//     },
//     failRate: {
//         title: "Fail rate for CSEN 601",
//         term: "Winter 2026",
//         summary: "20% fail rate · 20 failed · 80 completed",
//         collapseBreakdown: true,
//         columns: ["Failed", "Completed", "Fail rate"],
//         rows: [[20, 80, "20%"]],
//         suggestions: [questions.gradeSpread],
//     },
//     gradeSpread: {
//         title: "Grade spread for CSEN 601",
//         term: "Winter 2026",
//         summary: "B was the most common grade, with 30 students.",
//         columns: ["Grade", "Students"],
//         rows: [["A", 15], ["B", 30], ["C", 25], ["D", 10], ["F", 20]],
//         suggestions: [questions.failRate],
//     },
// };

const advisorQuestions = {
    mine: "How many of my students are on probation?",
    all: "How many students are on probation across all advisors?",
};

// const advisorAnswers: Record<keyof typeof advisorQuestions, AnalyticsAnswer> = {
//     mine: {
//         title: "Academic probation · My students",
//         summary: "3 of your assigned students are on probation.",
//         columns: ["Scope", "Students on probation"],
//         rows: [["My students", 3]],
//         suggestions: [advisorQuestions.all],
//     },
//     all: {
//         title: "Academic probation · All students",
//         summary: "18 students are on probation across all advisors.",
//         columns: ["Scope", "Students on probation"],
//         rows: [["All students", 18]],
//         suggestions: [advisorQuestions.mine],
//     },
// };
//
// function normalize(value: string) {
//     return value.trim().toLowerCase().replace(/[?.!]+$/u, "").trim().replace(/\s+/gu, " ");
// }
//
// // Replace this function with your analytics API call when the route is ready.
// async function askAnalytics(
//     question: string,
//     previousTurns: Turn[],
//     isAdvisor: boolean,
// ): Promise<AnalyticsAnswer> {
//     const text = normalize(question);
//
//     if (isAdvisor) {
//         if (text === normalize(advisorQuestions.mine)) return advisorAnswers.mine;
//         if (text === normalize(advisorQuestions.all) ||
//             (text === "what about all students" && previousTurns.at(-1)?.answer === advisorAnswers.mine)) {
//             return advisorAnswers.all;
//         }
//
//         return {
//             title: "I can’t answer that yet",
//             summary: "Try one of the example questions below.",
//             suggestions: [advisorQuestions.mine, advisorQuestions.all],
//         };
//     }
//
//     if (text === normalize(questions.failures)) return sampleAnswers.failures;
//     if (text === normalize(questions.failRate)) return sampleAnswers.failRate;
//
//     const hasCourseContext = previousTurns.at(-1)?.answer.term === "Winter 2026";
//     if (text === "show the grade spread for csen 601" ||
//         (text === normalize(questions.gradeSpread) && hasCourseContext)) {
//         return sampleAnswers.gradeSpread;
//     }
//
//     return {
//         title: "I can’t answer that yet",
//         summary: "Try one of the sample questions below.",
//         suggestions: [questions.failures, questions.failRate],
//     };
// }

// Asks the server; sends the last answered question so follow-ups like "now only DMET" work.
async function askAnalytics(
    question: string,
    previousTurns: Turn[],
    _isAdvisor: boolean,
): Promise<AnalyticsAnswer> {
    const last = previousTurns.findLast((turn) => turn.answer.metric && turn.answer.values);
    return askAnalyticsQuestion(
        question,
        last?.answer.metric && last.answer.values
            ? { question: last.question, metric: last.answer.metric, values: last.answer.values }
            : undefined,
    );
}

export function AskYourAnalyticsPage() {
    const { user } = useAuth();
    const role = user?.role;
    const canUseDemo = role === "Coordinator" || role === "Administrator" || role === "Advisor";

    return (
        <Stack gap="md" h="calc(100dvh - 48px)" mih={0}>
            <Box style={{ flexShrink: 0 }}>
                <AppHeader title="Ask Your Analytics" />
            </Box>

            {canUseDemo ? (
                <AnalyticsConversation key={role} isAdvisor={role === "Advisor"} />
            ) : (
                <Alert>This analytics demo is available to coordinators, administrators, and advisors.</Alert>
            )}
        </Stack>
    );
}

function AnalyticsConversation({ isAdvisor }: { isAdvisor: boolean }) {
    const [question, setQuestion] = useState("");
    const [turns, setTurns] = useState<Turn[]>([]);
    const [pendingQuestion, setPendingQuestion] = useState("");
    const [error, setError] = useState("");
    const inputRef = useRef<HTMLInputElement>(null);
    const submitting = useRef(false);
    const conversationRef = useRef<HTMLElement>(null);
    const followLatest = useRef(true);

    const loading = pendingQuestion !== "";
    const suggestions = turns.at(-1)?.answer.suggestions ??
        (isAdvisor ? [advisorQuestions.mine, advisorQuestions.all] : [questions.failures, questions.failRate]);

    useLayoutEffect(() => {
        const conversation = conversationRef.current;
        if (conversation && followLatest.current) {
            conversation.scrollTop = conversation.scrollHeight;
        }
    }, [turns, pendingQuestion]);

    function trackConversationScroll() {
        const conversation = conversationRef.current;
        if (conversation) {
            const remaining = conversation.scrollHeight - conversation.scrollTop - conversation.clientHeight;
            followLatest.current = remaining < 48;
        }
    }

    async function submit(value: string) {
        const submitted = value.trim();
        if (!submitted || submitting.current) return;

        submitting.current = true;
        followLatest.current = true;
        setPendingQuestion(submitted);
        setQuestion("");
        setError("");

        try {
            const answer = await askAnalytics(submitted, turns, isAdvisor);
            setTurns((previous) => [...previous, { question: submitted, answer }]);
        // } catch {
        } catch (caught) {
            setQuestion((draft) => draft || submitted);
            // setError("Couldn’t get an answer. Try sending your question again.");
            setError(caught instanceof ApiError ? caught.message : "Couldn’t get an answer. Try sending your question again.");
        } finally {
            submitting.current = false;
            setPendingQuestion("");
            inputRef.current?.focus({ preventScroll: true });
        }
    }

    function onSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        void submit(question);
    }

    return (
    <Stack w="100%" maw={880} mx="auto" gap="sm" mih={0} style={{ flex: 1 }}>
        {/* The answers are real now, so the "Sample data" badge is hidden.
        <Group justify="flex-end" style={{ flexShrink: 0 }}>
            <Badge variant="light" color="brand">Sample data</Badge>
        </Group>
        */}

        <Box
            ref={conversationRef}
            component="section"
            tabIndex={0}
            aria-label="Analytics conversation history"
            onScroll={trackConversationScroll}
            style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehaviorY: "contain" }}
        >
            <Stack gap="md" pb="xs" pr="xs">
                {turns.length === 0 && !loading && (
                    <Paper withBorder p="xl" bg="brand.0">
                        <Group>
                            <ThemeIcon size={42} radius="xl" color="brand" variant="light">
                                <IconChartBar size={22} aria-hidden="true" />
                            </ThemeIcon>
                            <Text component="h2" fw={700} fz="lg">
                                What would you like to know?
                            </Text>
                        </Group>
                    </Paper>
                )}

                <Stack role="log" aria-label="Analytics messages" gap="md">
                    {turns.map(({ question: asked, answer }, index) => (
                        <Stack key={index} gap="xs">
                            <Paper ml="auto" maw="85%" bg="blue.0" px="sm" py="xs">
                                <Text size="sm" style={{ overflowWrap: "anywhere" }}>{asked}</Text>
                            </Paper>

                            <Paper withBorder px="md" py="sm">
                                <Stack gap="xs">
                                    <Group gap="sm">
                                        <ThemeIcon size={28} radius="xl" color="brand" variant="light">
                                            <IconChartBar size={16} aria-hidden="true" />
                                        </ThemeIcon>
                                        <Text component="h2" fw={700} fz="md">{answer.title}</Text>
                                        {answer.term && <Badge color="brand">{answer.term}</Badge>}
                                    </Group>
                                    <Text size="sm">{answer.summary}</Text>
                                    {answer.topics && (
                                        <Text size="sm" c="dimmed">{answer.topics.join(" · ")}</Text>
                                    )}
                                    {answer.columns && answer.rows && (
                                        <AnswerBreakdown
                                            columns={answer.columns}
                                            rows={answer.rows}
                                            collapsed={answer.collapseBreakdown}
                                        />
                                    )}
                                </Stack>
                            </Paper>
                        </Stack>
                    ))}

                    {loading && (
                        <Stack gap="xs">
                            <Paper ml="auto" maw="85%" bg="blue.0" px="sm" py="xs">
                                <Text size="sm" style={{ overflowWrap: "anywhere" }}>{pendingQuestion}</Text>
                            </Paper>
                            <Text size="sm" c="dimmed">Getting an answer…</Text>
                        </Stack>
                    )}
                </Stack>
            </Stack>
        </Box>

        <Stack gap="xs" pb="xs" style={{ flexShrink: 0 }}>
            {error && <Alert color="red">{error}</Alert>}
            <Group gap="xs">
                {suggestions.map((suggestion) => (
                    <Button
                        key={suggestion}
                        type="button"
                        variant="light"
                        size="compact-sm"
                        radius="xl"
                        disabled={loading}
                        leftSection={<IconArrowForward size={14} aria-hidden="true" />}
                        styles={{ root: { height: "auto", minHeight: 32 }, label: { whiteSpace: "normal" } }}
                        onClick={() => void submit(suggestion)}
                    >
                        {suggestion}
                    </Button>
                ))}
            </Group>

            <Box component="form" onSubmit={onSubmit}>
                <Group gap="xs" wrap="nowrap">
                    <TextInput
                        ref={inputRef}
                        aria-label={turns.length ? "Ask a follow-up" : "Ask an analytics question"}
                        placeholder={turns.length ? "Ask a follow-up" : "Ask an analytics question"}
                        value={question}
                        onChange={(event) => setQuestion(event.currentTarget.value)}
                        style={{ flex: 1, minWidth: 0 }}
                    />
                    <Button
                        type="submit"
                        color="blue"
                        loading={loading}
                        disabled={!question.trim()}
                        leftSection={<IconSend size={16} aria-hidden="true" />}
                    >
                        Ask
                    </Button>
                </Group>
            </Box>
        </Stack>
    </Stack>
    );
}

function AnswerBreakdown({
    columns,
    rows,
    collapsed,
}: {
    columns: string[];
    rows: (string | number)[][];
    collapsed?: boolean;
}) {
    const table = (
        <Table.ScrollContainer minWidth={280}>
            <Table
                withTableBorder
                styles={{ th: { paddingBlock: 8 }, td: { paddingBlock: 8 } }}
            >
                <Table.Thead bg="brand.0">
                    <Table.Tr>
                        {columns.map((column, index) => (
                            <Table.Th key={column} scope="col" ta={index === 0 ? "left" : "right"}>
                                {column}
                            </Table.Th>
                        ))}
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {rows.map((row, rowIndex) => (
                        <Table.Tr key={rowIndex}>
                            {row.map((cell, index) => (
                                <Table.Td key={index} ta={index === 0 ? "left" : "right"}>
                                    {cell}
                                </Table.Td>
                            ))}
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>
        </Table.ScrollContainer>
    );

    if (!collapsed) return table;

    return (
        <details>
            <summary
                style={{
                    cursor: "pointer",
                    width: "fit-content",
                    fontSize: "var(--mantine-font-size-sm)",
                    fontWeight: 600,
                }}
            >
                View breakdown
            </summary>
            <Box mt="xs">{table}</Box>
        </details>
    );
}
