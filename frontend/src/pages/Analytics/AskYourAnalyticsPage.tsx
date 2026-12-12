import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
// import { Alert, Anchor, Badge, Box, Button, Group, Paper, Stack, Table, Text, TextInput, ThemeIcon } from "@mantine/core";
// import { Alert, Anchor, Badge, Box, Button, Group, Paper, Radio, Stack, Table, Text, Textarea, TextInput, ThemeIcon } from "@mantine/core";
// import { IconArrowForward, IconChartBar, IconSend } from "@tabler/icons-react";
import { ActionIcon, Alert, Anchor, Badge, Box, Button, Group, Paper, Radio, Stack, Table, Text, Textarea, TextInput, ThemeIcon, Tooltip } from "@mantine/core";
import { IconArrowForward, IconChartBar, IconPin, IconPinnedOff, IconSend } from "@tabler/icons-react";
import { Link } from "react-router";
import { AppHeader } from "../../components/AppHeader.tsx";
import { useAuth } from "../../context/AuthContext.tsx";
import { askAnalyticsQuestion, reportAnalyticsAnswer, type AnalyticsReply, type ReportReason } from "../../api/analytics.ts";
import { ShareAnalyticsAnswerButton } from "./SharedAnalyticsAnswerPage.tsx";
import { ApiError } from "../../api/client.ts";

type AnalyticsAnswer = AnalyticsReply & {
    suggestions?: string[];
    collapseBreakdown?: boolean;
    topics?: string[];
    metric?: string;
    values?: Record<string, unknown>;
};

type Turn = { question: string; answer: AnalyticsAnswer };

type PinnedTurn = Turn & { pinnedAt: string };
const MAX_PINS = 20;

// The same answer, whether shown in the chat or in the pinned list.
function turnKey({ question, answer }: Turn) {
    return answer.queryId ?? `${question}|${answer.title}`;
}

// Pins live in this browser, per user, so they survive leaving the page.
function readPins(storageKey: string): PinnedTurn[] {
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
        return Array.isArray(saved) ? saved : [];
    } catch {
        return [];
    }
}

function formatPinnedAt(iso: string) {
    return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const exampleQuestions = {
    Advisor: [
        "Which of my students haven't started advising?",
        "Which of my students need to retake a course?",
    ],
    Coordinator: [
        // "How far along is advising?",
        "How many advising students are at each advising step?",
        "Which courses had the most failures this term?",
    ],
    Administrator: [
        "How many active advisor accounts are there?",
        "Which advisors have the most students assigned to them?",
    ],
} as const;

type AnalyticsRole = keyof typeof exampleQuestions;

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
                // <AnalyticsConversation key={role} role={role} />
                <AnalyticsConversation key={role} role={role} userId={user!.id} />
            ) : (
                <Alert>This analytics demo is available to coordinators, administrators, and advisors.</Alert>
            )}
        </Stack>
    );
}

// function AnalyticsConversation({ role }: { role: AnalyticsRole }) {
function AnalyticsConversation({ role, userId }: { role: AnalyticsRole; userId: string }) {
    const isAdvisor = role === "Advisor";
    const [question, setQuestion] = useState("");
    const [turns, setTurns] = useState<Turn[]>([]);
    const [pendingQuestion, setPendingQuestion] = useState("");
    const [error, setError] = useState("");
    const pinStorageKey = `analytics-pins:${userId}`;
    const [pinned, setPinned] = useState<PinnedTurn[]>(() => readPins(pinStorageKey));
    const pinnedKeys = new Set(pinned.map(turnKey));

    function togglePin(turn: Turn) {
        const key = turnKey(turn);
        const next = pinnedKeys.has(key)
            ? pinned.filter((saved) => turnKey(saved) !== key)
            : [{ ...turn, pinnedAt: new Date().toISOString() }, ...pinned].slice(0, MAX_PINS);
        setPinned(next);
        try {
            localStorage.setItem(pinStorageKey, JSON.stringify(next));
        } catch {
            setError("Couldn’t save the pin in this browser. It stays until you leave the page.");
        }
    }
    const inputRef = useRef<HTMLInputElement>(null);
    const submitting = useRef(false);
    const conversationRef = useRef<HTMLElement>(null);
    const followLatest = useRef(true);

    const loading = pendingQuestion !== "";
    const suggestions = turns.at(-1)?.answer.suggestions ?? exampleQuestions[role];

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
                {pinned.length > 0 && (
                    <Stack component="section" aria-label="Pinned answers" gap="xs">
                        <Text size="xs" fw={700} c="dimmed" tt="uppercase">Pinned ({pinned.length})</Text>
                        {pinned.map((turn) => (
                            <Paper key={turnKey(turn)} withBorder px="md" py="sm">
                                <Stack gap={6}>
                                    <Group justify="space-between" gap="sm" wrap="nowrap">
                                        <Text fw={700} size="sm" style={{ minWidth: 0 }}>{turn.answer.title}</Text>
                                        <PinButton pinned onToggle={() => togglePin(turn)} />
                                    </Group>
                                    <Text size="xs" c="dimmed">“{turn.question}” · pinned {formatPinnedAt(turn.pinnedAt)}</Text>
                                    <Text size="sm">{turn.answer.summary}</Text>
                                    {turn.answer.columns && turn.answer.rows && (
                                        <AnswerBreakdown
                                            columns={turn.answer.columns}
                                            rows={turn.answer.rows}
                                            collapsed
                                            linkStudents={isAdvisor && (
                                                turn.answer.metric === "not_started_before_deadline" ||
                                                turn.answer.metric === "students_with_failed_courses"
                                            )}
                                        />
                                    )}
                                </Stack>
                            </Paper>
                        ))}
                    </Stack>
                )}

                {/* {turns.length === 0 && !loading && ( */}
                {turns.length === 0 && !loading && pinned.length === 0 && (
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
                                    <Group justify="space-between" align="center" gap="sm" wrap="nowrap">
                                        <Group gap="sm" style={{ minWidth: 0 }}>
                                            <ThemeIcon size={28} radius="xl" color="brand" variant="light">
                                                <IconChartBar size={16} aria-hidden="true" />
                                            </ThemeIcon>
                                            <Text component="h2" fw={700} fz="md">{answer.title}</Text>
                                            {answer.term && <Badge color="brand">{answer.term}</Badge>}
                                        </Group>
                                        {/* {answer.canShare && answer.submissionId && (
                                            <ShareAnalyticsAnswerButton submissionId={answer.submissionId} />
                                        )} */}
                                        <Group gap={4} wrap="nowrap">
                                            <PinButton
                                                pinned={pinnedKeys.has(turnKey({ question: asked, answer }))}
                                                onToggle={() => togglePin({ question: asked, answer })}
                                            />
                                            {answer.canShare && answer.submissionId && (
                                                <ShareAnalyticsAnswerButton submissionId={answer.submissionId} />
                                            )}
                                        </Group>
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
                                            linkStudents={isAdvisor && (
                                                answer.metric === "not_started_before_deadline" ||
                                                answer.metric === "students_with_failed_courses"
                                            )}
                                        />
                                    )}
                                    {answer.queryId && <AnswerFeedback queryId={answer.queryId} />}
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

function PinButton({ pinned, onToggle }: { pinned: boolean; onToggle: () => void }) {
    const label = pinned ? "Unpin answer" : "Pin answer";
    return (
        <Tooltip label={label}>
            <ActionIcon variant={pinned ? "light" : "subtle"} color="brand" aria-label={label} aria-pressed={pinned} onClick={onToggle}>
                {pinned ? <IconPinnedOff size={16} aria-hidden="true" /> : <IconPin size={16} aria-hidden="true" />}
            </ActionIcon>
        </Tooltip>
    );
}

const REPORT_REASONS:{ value: ReportReason; label: string }[] = [
    { value: "irrelevant", label: "The answer was irrelevant to the question" },
    { value: "other", label: "Other" },
];

// "Was this helpful?" under an answer; "No" opens a short report for the admin's question log.
function AnswerFeedback({ queryId }: { queryId: string }) {
    const [step, setStep] = useState<"ask" | "form" | "thanked" | "reported">("ask");
    const [reason, setReason] = useState<ReportReason | "">("");
    const [comment, setComment] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");

    const needsComment = reason === "other";
    const canSend = reason !== "" && (!needsComment || comment.trim() !== "");

    async function send(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!canSend || sending) return;
        setSending(true);
        setError("");
        try {
            await reportAnalyticsAnswer(queryId, reason, needsComment ? comment.trim() : undefined);
            setStep("reported");
        } catch (caught) {
            setError(caught instanceof ApiError ? caught.message : "Couldn’t send the report. Try again.");
        } finally {
            setSending(false);
        }
    }

    if (step === "thanked") return <Text size="xs" c="dimmed">Thanks for the feedback.</Text>;
    if (step === "reported") return <Text size="xs" c="dimmed">Thanks, your report was sent.</Text>;

    if (step === "ask") {
        return (
            <Group gap="xs">
                <Text size="xs" c="dimmed">Was this helpful?</Text>
                <Button size="compact-xs" variant="subtle" onClick={() => setStep("thanked")}>Yes</Button>
                <Button size="compact-xs" variant="subtle" color="gray" onClick={() => setStep("form")}>No</Button>
            </Group>
        );
    }

    return (
        <Box component="form" onSubmit={send} pt="xs" style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}>
            <Stack gap="xs">
                <Radio.Group
                    label="Why wasn’t it helpful?"
                    size="xs"
                    value={reason}
                    onChange={(value) => setReason(value as ReportReason)}
                >
                    <Stack gap={6} mt={6}>
                        {REPORT_REASONS.map((option) => (
                            <Radio key={option.value} value={option.value} label={option.label} />
                        ))}
                    </Stack>
                </Radio.Group>
                {needsComment && (
                    <Textarea
                        aria-label="Write the reason"
                        placeholder="Write the reason"
                        size="xs"
                        autosize
                        minRows={2}
                        maxLength={500}
                        value={comment}
                        onChange={(event) => setComment(event.currentTarget.value)}
                        // error={comment.trim() === "" ? "Write the reason." : undefined}
                    />
                )}
                {error && <Text size="xs" c="red">{error}</Text>}
                <Group gap="xs">
                    <Button type="submit" size="compact-sm" disabled={!canSend} loading={sending}>
                        Send report
                    </Button>
                    <Button
                        type="button"
                        size="compact-sm"
                        variant="subtle"
                        color="gray"
                        disabled={sending}
                        onClick={() => {
                            setStep("ask");
                            setReason("");
                            setComment("");
                            setError("");
                        }}
                    >
                        Cancel
                    </Button>
                </Group>
            </Stack>
        </Box>
    );
}

function AnswerBreakdown({
    columns,
    rows,
    collapsed,
    linkStudents,
}: {
    columns: string[];
    rows: (string | number)[][];
    collapsed?: boolean;
    linkStudents: boolean;
}) {
    const studentColumn = linkStudents ? columns.indexOf("Student") : -1;
    const studentIdColumn = linkStudents ? columns.indexOf("Student ID") : -1;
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
                    {rows.map((row, rowIndex) => {
                        const studentId = studentIdColumn >= 0 ? row[studentIdColumn] : undefined;
                        const studentPath = typeof studentId === "string" && studentId.trim()
                            ? `/advising-students/${encodeURIComponent(studentId.trim())}`
                            : null;

                        return (
                            <Table.Tr key={rowIndex}>
                                {row.map((cell, index) => (
                                    <Table.Td key={index} ta={index === 0 ? "left" : "right"}>
                                        {index === studentColumn && studentPath && typeof cell === "string" ? (
                                            <Anchor component={Link} to={studentPath} underline="always">
                                                {cell}
                                            </Anchor>
                                        ) : cell}
                                    </Table.Td>
                                ))}
                            </Table.Tr>
                        );
                    })}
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
