import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import {
    ActionIcon,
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
    Tooltip,
} from "@mantine/core";
// import { IconAdjustmentsHorizontal, IconSearch } from "@tabler/icons-react";
import { IconAdjustmentsHorizontal, IconPrinter, IconSearch } from "@tabler/icons-react";
import { apiRequest } from "../../api/client.ts";
import { AppHeader } from "../../components/AppHeader.tsx";
import { useAuth } from "../../context/AuthContext.tsx";

const issueSections = ["incorrect", "no-metric", "other"] as const;
type Section = (typeof issueSections)[number];
type Period = "all" | "today" | "3d" | "7d" | "30d" | "custom";

type Summary = {
    incorrectQuestions: number;
    noMetricQuestions: number;
    otherQuestions: number;
};

type Submission = {
    id: string;
    question: string;
    answerText: string | null;
    answered: boolean;
    metric: string | null;
    noMetricMatched: boolean;
    reportedIncorrectAt: string | null;
    feedbackReason: string | null;
    feedbackComment: string | null;
    askedByName: string | null;
    askedByRole: string;
    createdAt: string;
};

type Submissions = {
    rows: Submission[];
    total: number;
    pageSize: number;
};

type ReportSubmission = Pick<Submission, "question" | "answerText" | "metric" | "createdAt" | "feedbackComment">;

type IssueReport = {
    generatedAt: Date;
    scope: { role: string; from: string; to: string; search: string };
    sections: Record<Section, ReportSubmission[]>;
};

const emptyFilters = { role: "", from: "", to: "" };
const sectionTitles: Record<Section, string> = {
    incorrect: "Reported incorrect",
    "no-metric": "No metric matched",
    other: "Other",
};
const periodOptions: { value: Period; label: string }[] = [
    { value: "all", label: "All time" },
    { value: "today", label: "Today" },
    { value: "3d", label: "Last 3 days" },
    { value: "7d", label: "Last 7 days" },
    { value: "30d", label: "Last 30 days" },
    { value: "custom", label: "Custom range" },
];
// How many days back the preset starts, counting today as day 1
const periodDays: Record<Exclude<Period, "all" | "custom">, number> = {
    today: 1,
    "3d": 3,
    "7d": 7,
    "30d": 30,
};
const utcTime = new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
});

// YYYY-MM-DD in UTC, `days - 1` days before today (the backend filters in UTC)
function utcStartDate(days: number) {
    return new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
}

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

async function fetchIssueSubmissions(section: Section, query: string): Promise<ReportSubmission[]> {
    const params = new URLSearchParams(query);
    params.set("section", section);

    async function loadPage(page: number) {
        params.set("page", String(page));
        return apiRequest<Submissions>(`/analytics/query-log/submissions?${params.toString()}`);
    }

    const first = await loadPage(1);
    const rows = [...first.rows];
    const totalPages = Math.ceil(first.total / first.pageSize);

    for (let page = 2; page <= totalPages; page += 1) {
        const result = await loadPage(page);
        if (result.total !== first.total || result.pageSize !== first.pageSize) {
            throw new Error("The question log changed during export. Please try again.");
        }
        rows.push(...result.rows);
    }

    if (rows.length !== first.total || new Set(rows.map((row) => row.id)).size !== rows.length) {
        throw new Error("The question log changed during export. Please try again.");
    }

    return rows.map(({ question, answerText, metric, createdAt, feedbackComment }) => ({
        question, answerText, metric, createdAt, feedbackComment,
    }));
}

const reportPrintStyles = `
    .analytics-issues-print { display: none; }
    .analytics-issues-report { overflow-wrap: anywhere; }
    .analytics-issues-report h2 { font-size: 1.5rem; margin: 0 0 0.75rem; }
    .analytics-issues-report h3 { font-size: 1.125rem; margin: 1.5rem 0 0.75rem; }
    .analytics-issues-report h4 { margin: 0 0 0.4rem; font-size: 1rem; }
    .analytics-issues-report p { margin: 0.3rem 0; }
    .analytics-issues-report article { margin: 0.85rem 0; }
    .analytics-issues-report ul { margin: 0.35rem 0; padding-inline-start: 1.5rem; }
    .analytics-issues-report li { margin: 0.4rem 0; }
    .analytics-issues-report .answer-text { white-space: pre-wrap; }

    @media print {
        @page { margin: 15mm; }
        html, body { height: auto !important; overflow: visible !important; margin: 0 !important; }
        body > :not(.analytics-issues-print) { display: none !important; }
        .analytics-issues-print { display: block !important; color: #111; background: #fff; }
        .analytics-issues-print h2, .analytics-issues-print h3, .analytics-issues-print h4 {
            break-after: avoid;
        }
        .analytics-issues-print li { break-inside: avoid; }
    }
`;

function IssuesReport({ report }: { report: IssueReport }) {
    const { scope } = report;
    const filters = [
        scope.role ? `Asked by role: ${scope.role}` : "",
        scope.from ? `From ${scope.from} (UTC)` : "",
        scope.to ? `Through ${scope.to} (UTC)` : "",
        scope.search ? `Search: ${scope.search}` : "",
    ].filter(Boolean);

    return (
        <div className="analytics-issues-report">
            <h2>Ask Your Analytics issue report</h2>
            <p>Exported {utcTime.format(report.generatedAt)} UTC</p>
            <p>{filters.length > 0 ? filters.join(" · ") : "All roles and dates"}</p>
            <p>Includes reported answers plus no-match submissions for questions asked at least twice overall.</p>
            {issueSections.map((section) => {
                const submissions = report.sections[section];
                const byQuestion = new Map<string, ReportSubmission[]>();

                for (const row of submissions) {
                    const entries = byQuestion.get(row.question);
                    if (entries) entries.push(row);
                    else byQuestion.set(row.question, [row]);
                }

                return (
                    <section key={section}>
                        <h3>{sectionTitles[section]} ({byQuestion.size})</h3>
                        {byQuestion.size === 0 && <p>No matching issues.</p>}
                        {Array.from(byQuestion, ([question, attempts]) => (
                            <article key={question}>
                                <h4>{question}</h4>
                                {section !== "no-metric" ? (
                                    <ul>
                                        {attempts.map((attempt, index) => (
                                            <li key={index}>
                                                <time dateTime={attempt.createdAt}>
                                                    {utcTime.format(new Date(attempt.createdAt))} UTC
                                                </time>
                                                <p><strong>Metric used:</strong> {attempt.metric ? <code>{attempt.metric}</code> : "None recorded"}</p>
                                                <p className="answer-text"><strong>Answer:</strong> {attempt.answerText || "Answer text wasn’t saved."}</p>
                                                {section === "other" && attempt.feedbackComment && (
                                                    <p className="answer-text"><strong>Report comment:</strong> {attempt.feedbackComment}</p>
                                                )}
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p>{attempts.length} {attempts.length === 1 ? "submission" : "submissions"} with no metric matched.</p>
                                )}
                            </article>
                        ))}
                    </section>
                );
            })}
        </div>
    );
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
    const [period, setPeriod] = useState<Period>("all");
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [sectionPreference, setSectionPreference] = useState<Section | null>();
    const [page, setPage] = useState(1);
    const [revision, setRevision] = useState(0);
    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [report, setReport] = useState<IssueReport | null>(null);
    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState("");

    useEffect(() => {
        const timer = window.setTimeout(() => {
            setDebouncedSearch(search.trim());
            setPage(1);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [search]);
    const detailsId = useId();
    const filterPanelId = useId();

    // The from/to actually sent to the API: a preset's dates, or the custom inputs
    const effectiveFilters = {
        role: filters.role,
        from:
            period === "custom"
                ? filters.from
                : period === "all"
                  ? ""
                  : utcStartDate(periodDays[period]),
        to: period === "custom" ? filters.to : "",
    };
    const activeFilters = Object.entries(effectiveFilters).filter(([, value]) => value !== "");
    const filterCount = (filters.role ? 1 : 0) + (period !== "all" ? 1 : 0);
    const params = new URLSearchParams(activeFilters);
    if (debouncedSearch) params.set("search", debouncedSearch);
    const query = params.toString();
    const askCountQuery = new URLSearchParams(activeFilters).toString();
    const invalidDates = Boolean(
        effectiveFilters.from && effectiveFilters.to && effectiveFilters.from > effectiveFilters.to,
    );
    const summary = useQuestionLogData<Summary>(
        invalidDates ? null : `/analytics/query-log/summary${query ? `?${query}` : ""}`,
        revision,
    );

    const data = summary?.data;
    const questionCounts = {
        incorrect: data?.incorrectQuestions,
        "no-metric": data?.noMetricQuestions,
        other: data?.otherQuestions,
    };
    const defaultSection = issueSections.find((key) => (questionCounts[key] ?? 0) > 0);
    const section = sectionPreference === undefined ? defaultSection : sectionPreference;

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
            ? `/analytics/query-log${askCountQuery ? `?${askCountQuery}` : ""}`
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

    function changePeriod(next: Period) {
        setPeriod(next);
        // Leaving custom mode drops the typed dates so they can't linger invisibly
        if (next !== "custom") setFilters((current) => ({ ...current, from: "", to: "" }));
        setPage(1);
    }

    function clearFilters() {
        setFilters(emptyFilters);
        setPeriod("all");
        setPage(1);
    }

    function toggleDetails(nextSection: Section) {
        setSectionPreference(section === nextSection ? null : nextSection);
        setPage(1);
    }

    async function prepareExport() {
        const scope = { ...effectiveFilters, search: search.trim() };
        const exportQuery = new URLSearchParams(
            Object.entries(scope).filter(([, value]) => value !== ""),
        ).toString();

        setExporting(true);
        setExportError("");
        try {
            const [incorrect, noMetric, other] = await Promise.all([
                fetchIssueSubmissions("incorrect", exportQuery),
                fetchIssueSubmissions("no-metric", exportQuery),
                fetchIssueSubmissions("other", exportQuery),
            ]);
            setReport({
                generatedAt: new Date(),
                scope,
                sections: { incorrect, "no-metric": noMetric, other },
            });
        } catch (error) {
            setExportError(error instanceof Error ? error.message : "Could not prepare the report.");
        } finally {
            setExporting(false);
        }
    }

    if (report) {
        return (
            <Stack gap="md" pb="xl">
                <Group justify="space-between" gap="sm">
                    <Button variant="default" onClick={() => setReport(null)}>Back to question log</Button>
                    {/* <Button onClick={() => window.print()}>Print / Save as PDF</Button> */}
                    <Tooltip label="Print">
                        <ActionIcon variant="default" size="lg" aria-label="Print report" onClick={() => window.print()}>
                            <IconPrinter size={18} aria-hidden="true" />
                        </ActionIcon>
                    </Tooltip>
                </Group>
                <Paper withBorder p={{ base: "md", sm: "xl" }}>
                    <IssuesReport report={report} />
                </Paper>
                {createPortal(
                    <div className="analytics-issues-print">
                        <style>{reportPrintStyles}</style>
                        <IssuesReport report={report} />
                    </div>,
                    document.body,
                )}
            </Stack>
        );
    }

    const noIssues = data && data.incorrectQuestions === 0 && data.noMetricQuestions === 0 && data.otherQuestions === 0;

    return (
        <Stack w="100%" gap="md" pb="xl">
            <Group gap="sm" align="center">
                <TextInput
                    aria-label="Search questions"
                    placeholder="Search questions"
                    leftSection={<IconSearch size={16} aria-hidden="true" />}
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                    style={{ flex: "1 1 220px" }}
                />
                <Button
                    variant={filtersOpen || filterCount > 0 ? "light" : "default"}
                    leftSection={<IconAdjustmentsHorizontal size={16} aria-hidden="true" />}
                    aria-expanded={filtersOpen}
                    aria-controls={filterPanelId}
                    onClick={() => setFiltersOpen((open) => !open)}
                >
                    {filterCount > 0 ? `Filters (${filterCount})` : "Filters"}
                </Button>
                <Button
                    variant="light"
                    loading={exporting}
                    disabled={invalidDates}
                    onClick={() => void prepareExport()}
                >
                    Print issues 
                </Button>
            </Group>
            {exportError && <Alert color="red" title="Could not export issues">{exportError}</Alert>}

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
                            <Select
                                size="sm"
                                label="Period"
                                data={periodOptions}
                                value={period}
                                onChange={(value) => changePeriod((value as Period | null) ?? "all")}
                                allowDeselect={false}
                            />
                            {period === "custom" && (
                                <>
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
                                </>
                            )}
                        </SimpleGrid>
                        {filterCount > 0 && (
                            <Group justify="flex-end">
                                <Button variant="subtle" size="xs" onClick={clearFilters}>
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
                        Question issues
                    </Text>
                    <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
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
                                description: "Asked at least twice overall",
                                empty: "None missed",
                            },
                            {
                                key: "other",
                                count: data.otherQuestions,
                                description: "Reported with an Other reason",
                                empty: "None reported",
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
                                        {(active || count > 0) && (
                                            <Text size="xs" fw={500} c="brand.9">
                                                {active ? "Hide" : "Show"}
                                            </Text>
                                        )}
                                    </Group>
                                </UnstyledButton>
                            );
                        })}
                    </SimpleGrid>
                    {noIssues && filterCount > 0 && (
                        <Group gap="xs" align="center">
                            <Text size="xs" c="dimmed">
                                No question issues found with these filters.
                            </Text>
                            <Button variant="subtle" size="compact-xs" onClick={clearFilters}>
                                Clear filters
                            </Button>
                        </Group>
                    )}
                </Stack>
            )}

            <Stack id={detailsId} gap="sm" aria-label="Submission details">
                {section && !invalidDates && (
                    <>
                        {submissions?.data && (
                            <Text size="sm" c="dimmed">
                                {submissions.data.total} submission{submissions.data.total === 1 ? "" : "s"}
                            </Text>
                        )}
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
        const alsoIncorrect = row.answered && row.reportedIncorrectAt && row.feedbackReason !== "other" && section !== "incorrect";
        const alsoOther = row.reportedIncorrectAt && row.feedbackReason === "other" && section !== "other";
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
                {answer && (
    <>
        <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>Answer given</Text>
        <Text size="sm" fw={600} style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {answer}
        </Text>
    </>
)}
                {row.metric && (
                    <>
                        <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>Metric used</Text>
                        <Text component="code" size="xs" style={{ justifySelf: "start" }}>
                            {row.metric}
                        </Text>
                    </>
                )}

                {row.feedbackReason === "other" && row.feedbackComment && (
                    <>
                        <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>Report comment</Text>
                        <Text size="sm" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                            {row.feedbackComment}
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

                {(alsoIncorrect || alsoOther || alsoNoMetric) && (
                    <Group gap={6} style={{ gridColumn: "2" }}>
                        {alsoIncorrect && <Badge color="orange" size="xs">Also reported incorrect</Badge>}
                        {alsoOther && <Badge color="orange" size="xs">Also reported as Other</Badge>}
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
