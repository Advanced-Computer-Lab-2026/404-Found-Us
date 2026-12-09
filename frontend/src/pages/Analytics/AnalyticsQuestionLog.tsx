import { useEffect, useId, useState } from "react";
import {
    Alert,
    Badge,
    Button,
    Divider,
    Group,
    Loader,
    Pagination,
    Paper,
    Select,
    SimpleGrid,
    Stack,
    Text,
    TextInput,
    UnstyledButton,
    Box,
} from "@mantine/core";
import { IconAdjustmentsHorizontal, IconSearch } from "@tabler/icons-react";
import { apiRequest } from "../../api/client.ts";
import { AppHeader } from "../../components/AppHeader.tsx";
import { useAuth } from "../../context/AuthContext.tsx";

type Section = "incorrect" | "no-metric";

type Summary = {
    incorrectQuestions: number;
    noMetricQuestions: number;
};

type Submission = {
    id: string;
    question: string;
    answerText: string | null;
    answered: boolean;
    metric: string | null;
    noMetricMatched: boolean;
    reportedIncorrectAt: string | null;
    askedByName: string | null;
    askedByRole: string;
    createdAt: string;
};

type Submissions = {
    rows: Submission[];
    total: number;
    pageSize: number;
};

const emptyFilters = { role: "", from: "", to: "" };
const sectionTitles: Record<Section, string> = {
    incorrect: "Reported incorrect",
    "no-metric": "No metric matched",
};
const utcTime = new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
});

function useQuestionLogData<T>(path: string | null, revision: number) {
    const [result, setResult] = useState<{ key: string; data?: T; error?: string } | null>(null);
    const key = `${revision}:${path}`;

    useEffect(() => {
        if (!path) return;
        let ignore = false;

        void apiRequest<T>(path).then(
            (data) => {
                if (!ignore) setResult({ key, data });
            },
            (error: unknown) => {
                if (!ignore) {
                    setResult({
                        key,
                        error: error instanceof Error ? error.message : "Could not load the question log.",
                    });
                }
            },
        );

        return () => {
            ignore = true;
        };
    }, [key, path]);

    return path && result?.key === key ? result : null;
}

export function AnalyticsQuestionLogPage() {
    const { user } = useAuth();

    return (
        <Stack w="100%" gap="lg">
            <AppHeader title="Question log" />
            {user?.role === "Administrator" ? (
                <AnalyticsQuestionLog />
            ) : (
                <Alert color="red">Only administrators can view the question log.</Alert>
            )}
        </Stack>
    );
}

export function AnalyticsQuestionLog() {
    const [filters, setFilters] = useState(emptyFilters);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [section, setSection] = useState<Section | null>(null);
    const [page, setPage] = useState(1);
    const [revision, setRevision] = useState(0);
    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedSearch(search.trim());
            setPage(1);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [search]);
    const detailsId = useId();
    const filterPanelId = useId();

    const activeFilters = Object.entries(filters).filter(([, value]) => value !== "");
    const params = new URLSearchParams(activeFilters);
    if (debouncedSearch) params.set("search", debouncedSearch);
    const query = params.toString();
    const repeatCountQuery = new URLSearchParams(activeFilters).toString();
    const invalidDates = Boolean(filters.from && filters.to && filters.from > filters.to);
    const summary = useQuestionLogData<Summary>(
        invalidDates ? null : `/analytics/query-log/summary${query ? `?${query}` : ""}`,
        revision,
    );

    if (section) {
        params.set("section", section);
        params.set("page", String(page));
    }
    const submissions = useQuestionLogData<Submissions>(
        section && !invalidDates ? `/analytics/query-log/submissions?${params.toString()}` : null,
        revision,
    );
    const groups = useQuestionLogData<{ rows: { question: string; timesAsked: number }[] }>(
        section && !invalidDates
            ? `/analytics/query-log${repeatCountQuery ? `?${repeatCountQuery}` : ""}`
            : null,
        revision,
    );
    const timesAsked = new Map(groups?.data?.rows.map((row) => [row.question, row.timesAsked]));
    const submissionsByQuestion = new Map<string, Submission[]>();
    for (const row of submissions?.data?.rows ?? []) {
        const questionRows = submissionsByQuestion.get(row.question);
        if (questionRows) questionRows.push(row);
        else submissionsByQuestion.set(row.question, [row]);
    }

    function changeFilter(filter: keyof typeof emptyFilters, value: string) {
        setFilters((current) => ({ ...current, [filter]: value }));
        setPage(1);
    }

    function toggleDetails(nextSection: Section) {
        setSection((current) => (current === nextSection ? null : nextSection));
        setPage(1);
    }

    const data = summary?.data;

    return (
       <Stack w="100%" gap="md" pb="xl">
            <Group gap="sm" align="center" wrap="nowrap">
                <TextInput
                    aria-label="Search questions"
                    placeholder="Search questions"
                    leftSection={<IconSearch size={16} aria-hidden="true" />}
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                    style={{ flex: 1 }}
                />
                <Button
                    variant={filtersOpen || activeFilters.length > 0 ? "light" : "default"}
                    leftSection={<IconAdjustmentsHorizontal size={16} aria-hidden="true" />}
                    aria-expanded={filtersOpen}
                    aria-controls={filterPanelId}
                    onClick={() => setFiltersOpen((open) => !open)}
                >
                    {activeFilters.length > 0 ? `Filters (${activeFilters.length})` : "Filters"}
                </Button>
            </Group>

            <div id={filterPanelId} hidden={!filtersOpen}>
                <Paper withBorder p="sm">
                    <Stack gap="xs">
                        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
                            <Select
                                size="sm"
                                label="Asked by role"
                                placeholder="All roles"
                                data={["Administrator", "Coordinator", "Advisor"]}
                                value={filters.role || null}
                                onChange={(role) => changeFilter("role", role ?? "")}
                                clearable
                            />
                            <TextInput
                                size="sm"
                                type="date"
                                label="From (UTC)"
                                value={filters.from}
                                onChange={(event) => changeFilter("from", event.currentTarget.value)}
                            />
                            <TextInput
                                size="sm"
                                type="date"
                                label="To (UTC)"
                                value={filters.to}
                                onChange={(event) => changeFilter("to", event.currentTarget.value)}
                            />
                        </SimpleGrid>
                        {activeFilters.length > 0 && (
                            <Group justify="flex-end">
                                <Button
                                    variant="subtle"
                                    size="xs"
                                    onClick={() => {
                                        setFilters(emptyFilters);
                                        setPage(1);
                                    }}
                                >
                                    Clear filters
                                </Button>
                            </Group>
                        )}
                    </Stack>
                </Paper>
            </div>

            {invalidDates ? (
                <Alert color="orange">The start date must be on or before the end date.</Alert>
            ) : summary?.error ? (
                <Alert color="red" title="Could not load the summary">
                    <Stack align="flex-start" gap="xs">
                        <Text size="sm">{summary.error}</Text>
                        <Button variant="light" size="xs" onClick={() => setRevision((current) => current + 1)}>
                            Try again
                        </Button>
                    </Stack>
                </Alert>
            ) : !data ? (
                <Group gap="xs" role="status">
                    <Loader size="sm" />
                    <Text size="sm">Loading summary…</Text>
                </Group>
            ) : (
                <Stack gap={6}>
                    <Text component="h2" size="sm" fw={600}>
                        Repeated questions
                        <Text component="span" size="sm" c="dimmed" fw={400}>
                            {" "}
                            – asked at least twice within the current filters
                        </Text>
                    </Text>
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                        {([
                            {
                                key: "incorrect",
                                count: data.incorrectQuestions,
                                description: "Someone reported the answer was wrong",
                                empty: "None reported",
                            },
                            {
                                key: "no-metric",
                                count: data.noMetricQuestions,
                                description: "Couldn’t match a supported metric",
                                empty: "None missed",
                            },
                        ] as const).map(({ key, count, description, empty }) => {
                            const active = section === key;
                            const disabled = count === 0 && !active;

                            return (
                                <UnstyledButton
                                    key={key}
                                    disabled={disabled}
                                    aria-label={`${active ? "Hide" : "Show"} details for ${sectionTitles[key]}`}
                                    aria-expanded={active}
                                    aria-controls={detailsId}
                                    onClick={() => toggleDetails(key)}
                                    px="md"
                                    py="xs"
                                    style={{
                                        borderRadius: "var(--mantine-radius-md)",
                                        border: `1px solid ${
                                            active
                                                ? "var(--mantine-color-brand-5)"
                                                : "var(--mantine-color-default-border)"
                                        }`,
                                        background: active
                                            ? "var(--mantine-color-brand-0)"
                                            : disabled
                                              ? "var(--mantine-color-default-hover)"
                                              : "transparent",
                                        opacity: disabled ? 0.7 : 1,
                                        cursor: disabled ? "default" : "pointer",
                                    }}
                                >
                                    <Group gap="sm" wrap="nowrap" align="center">
                                        <Text fw={700} size="xl" c={count > 0 ? "brand.9" : "dimmed"} lh={1}>
                                            {count}
                                        </Text>
                                        <Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
                                            <Text component="h3" size="sm" fw={600}>
                                                {sectionTitles[key]}
                                            </Text>
                                            <Text size="xs" c="dimmed" truncate>
                                                {count > 0 ? description : empty}
                                            </Text>
                                        </Stack>
                                        {count > 0 && (
                                            <Text size="xs" fw={500} c="brand.9">
                                                {active ? "Hide" : "Show"}
                                            </Text>
                                        )}
                                    </Group>
                                </UnstyledButton>
                            );
                        })}
                    </SimpleGrid>
                </Stack>
            )}

            <Stack id={detailsId} gap="sm" aria-label="Submission details">
                {section && !invalidDates && (
                    <>
                        <Group justify="space-between" align="center">
                            <Text component="h2" size="sm" fw={600}>
                                {sectionTitles[section]}
                                {submissions?.data && (
                                    <Text component="span" size="sm" c="dimmed" fw={400}>
                                        {" "}
                                        – {submissions.data.total} submission{submissions.data.total === 1 ? "" : "s"}
                                    </Text>
                                )}
                            </Text>
                            <Button variant="subtle" size="compact-xs" onClick={() => setSection(null)}>
                                Close
                            </Button>
                        </Group>
                        {submissions?.error ? (
                            <Alert color="red" title="Could not load submissions">
                                <Stack align="flex-start" gap="xs">
                                    <Text size="sm">{submissions.error}</Text>
                                    <Button size="xs" variant="light" onClick={() => setRevision((current) => current + 1)}>
                                        Try again
                                    </Button>
                                </Stack>
                            </Alert>
                        ) : !submissions?.data ? (
                            <Group gap="xs" role="status">
                                <Loader size="sm" />
                                <Text size="sm">Loading submissions…</Text>
                            </Group>
                        ) : submissions.data.rows.length === 0 ? (
                            <Text size="sm" c="dimmed">
                                No matching submissions.
                            </Text>
                        ) : (
                            <>
                                {/* One container for the whole list; questions are separated by dividers, not nested cards */}
                                <Paper withBorder>
                                    {Array.from(submissionsByQuestion, ([question, questionRows], index) => {
                                        const count = timesAsked.get(question);

                                        return (
                                            <div key={question}>
                                                {index > 0 && <Divider />}
                                                <Stack gap="xs" p="md">
                                                    <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
                                                        <Text component="h3" size="sm" fw={600} style={{ overflowWrap: "anywhere" }}>
                                                            {question}
                                                        </Text>
                                                        {count !== undefined && (
                                                            <Badge variant="light" size="sm" style={{ flexShrink: 0 }}>
                                                                Asked {count}×
                                                            </Badge>
                                                        )}
                                                    </Group>
                                                    <Stack gap="xs">
                                                      <Stack gap="sm">
    {questionRows.map((row) => {
        const alsoIncorrect = row.reportedIncorrectAt && section !== "incorrect";
        const alsoNoMetric = row.noMetricMatched && section !== "no-metric";
        const answer = row.answerText || (row.answered ? "Answer text wasn’t saved." : null);

        return (
            <Box
                key={row.id}
                p="sm"
                style={{
                    background: "var(--mantine-color-default-hover)",
                    border: "1px solid var(--mantine-color-default-border)",
                    borderRadius: "var(--mantine-radius-md)",
                    display: "grid",
                    gridTemplateColumns: "100px 1fr",
                    columnGap: "var(--mantine-spacing-sm)",
                    rowGap: 6,
                    alignItems: "baseline",
                }}
            >
                <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>Answer given</Text>
                {answer ? (
                    <Text size="sm" fw={600} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                        {answer}
                    </Text>
                ) : (
                    <Text size="sm" fw={500} c="orange.8">
                        None, couldn’t match a metric
                    </Text>
                )}

                {row.metric && (
                    <>
                        <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>Metric used</Text>
                        <Text component="code" size="xs" style={{ justifySelf: "start" }}>
                            {row.metric}
                        </Text>
                    </>
                )}

                <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>Asked by</Text>
                <Text size="sm">
                    <Text component="span" size="sm" fw={500}>
                        {row.askedByName ?? "An unknown user"}
                    </Text>
                    <Text component="span" size="sm" c="dimmed">
                        {" "}· {row.askedByRole} ·{" "}
                        <time dateTime={row.createdAt}>
                            {utcTime.format(new Date(row.createdAt))} UTC
                        </time>
                    </Text>
                </Text>

                {(alsoIncorrect || alsoNoMetric) && (
                    <Group gap={6} style={{ gridColumn: "2" }}>
                        {alsoIncorrect && <Badge color="orange" size="xs">Also reported incorrect</Badge>}
                        {alsoNoMetric && <Badge color="orange" size="xs">Also no metric matched</Badge>}
                    </Group>
                )}
            </Box>
        );
    })}
</Stack>
                                                    </Stack>
                                                </Stack>
                                            </div>
                                        );
                                    })}
                                </Paper>
                                {submissions.data.total > submissions.data.pageSize && (
                                    <Pagination
                                        value={page}
                                        onChange={setPage}
                                        total={Math.ceil(submissions.data.total / submissions.data.pageSize)}
                                        size="sm"
                                    />
                                )}
                            </>
                        )}
                    </>
                )}
            </Stack>
        </Stack>
    );
}