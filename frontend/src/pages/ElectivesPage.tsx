import { useNavigate } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Grid,
    Group,
    Select,
    Stack,
    Switch,
    Text,
    UnstyledButton,
} from "@mantine/core";
import { IconClipboardList, IconSparkles } from "@tabler/icons-react";
import { useElectiveChoices } from "../components/electives/ElectiveChoices.tsx";
import { AppHeader } from "../components/AppHeader.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { EmptyState, ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import { ElectiveAttributes, MatchScore } from "../components/electives/ElectiveParts.tsx";
import {
    ASSESSMENT_OPTIONS,
    TEACHING_OPTIONS,
    WORKLOAD_OPTIONS,
} from "../components/electives/electiveLabels.ts";
import {
    getElectiveWindow,
    listElectives,
    type Elective,
    type ElectiveFilters,
    type ElectiveWindow,
} from "../api/electives.ts";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { formatDate } from "../utils/format.ts";

const DEFAULT_FILTERS: ElectiveFilters = {
    search: "",
    topic: "",
    teaching: "",
    assessment: "",
    workload: "",
    recommended: "",
};

/** When the window is, and what the student is asked to do in it. */
function windowSummary(window: ElectiveWindow): string {
    const count = window.electivesRequired ?? 2;
    const choose = `You choose ${count} elective${count === 1 ? "" : "s"} for ${window.termName ?? "this term"}.`;
    switch (window.status) {
        case "open":
            return `${choose} Selection closes on ${formatDate(window.closesAt)}.`;
        case "upcoming":
            return `${choose} Selection opens on ${formatDate(window.opensAt)}.`;
        case "closed":
            return `Elective selection closed on ${formatDate(window.closesAt)}.`;
        default:
            return "Elective selection is not set up for this term yet.";
    }
}

function ElectiveCard({
    elective,
    onOpen,
    action,
}: {
    elective: Elective;
    onOpen: () => void;
    /** Req 136: adding the elective to the student's ranked choices. */
    action?: React.ReactNode;
}) {
    // The title is the link and stretches over the whole card (electives.css),
    // so the Add button can sit on the card without nesting buttons.
    return (
        <div className="elective-card" data-full={elective.isFull || undefined}>
            <Text className="elective-rank" fz="lg">
                {elective.rank ? `#${elective.rank}` : "–"}
            </Text>
            <Stack gap={10} miw={0}>
                <Box>
                    <Group gap={8} wrap="wrap">
                        <UnstyledButton
                            className="elective-card-open"
                            onClick={onOpen}
                            aria-label={`Open ${elective.courseCode} ${elective.courseName}`}
                        >
                            <Text fw={650} fz="md">
                                {elective.courseName}
                            </Text>
                        </UnstyledButton>
                        {elective.recommended && (
                            <Badge
                                color="green"
                                variant="light"
                                leftSection={<IconSparkles size={12} />}
                            >
                                Recommended
                            </Badge>
                        )}
                    </Group>
                    <Text fz="sm" c="dimmed">
                        {elective.courseCode} · {elective.creditHours} credit hours
                    </Text>
                </Box>
                <ElectiveAttributes elective={elective} />
            </Stack>
            <div className="elective-card-side">
                <MatchScore score={elective.score} />
                {/* Seat numbers stay off the card; only a full course says so. */}
                {elective.isFull && (
                    <Badge color="red" variant="light">
                        Full
                    </Badge>
                )}
                {action && <div className="elective-card-action">{action}</div>}
            </div>
        </div>
    );
}

/** Req 132-134: the electives the student may take, best match first. */
export function ElectivesPage() {
    const navigate = useNavigate();
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);
    const list = useLoad(() => listElectives(applied), appliedKey);
    const windowInfo = useLoad(() => getElectiveWindow());
    // Req 136-137: ranking and submitting choices, beside the list.
    const choices = useElectiveChoices();

    const header = <AppHeader title="Electives" />;
    if (list.error && !list.data) {
        return (
            <Stack gap={16}>
                {header}
                <ErrorState message={list.error} onRetry={list.reload} />
            </Stack>
        );
    }
    if (!list.data) {
        return (
            <Stack gap={16}>
                {header}
                <LoadingState />
            </Stack>
        );
    }

    const { electives, topics, total, surveyUsed } = list.data;
    const survey = windowInfo.data?.survey?.status;
    const canTakeSurvey = list.data.window.status === "open";

    return (
        <Stack gap={16}>
            {header}
            <Text c="dimmed">{windowSummary(list.data.window)}</Text>

            {!surveyUsed && canTakeSurvey && (
                <Alert
                    color="brand"
                    variant="light"
                    icon={<IconClipboardList size={18} />}
                    title={
                        survey === "draft"
                            ? "Finish your survey for better suggestions"
                            : "Take the survey for better suggestions"
                    }
                >
                    <Stack gap={10} align="flex-start">
                        <Text fz="sm">
                            These suggestions use your academic record so far. Tell us how you like
                            to learn and what interests you, and they will fit you better.
                        </Text>
                        <Button size="xs" onClick={() => navigate("/electives/survey")}>
                            {survey === "draft" ? "Continue the survey" : "Take the survey"}
                        </Button>
                    </Stack>
                </Alert>
            )}

            <Grid gap={16} align="flex-start">
                {/* The choices come first on small screens, beside the list on wide ones. */}
                {choices.panel && (
                    <Grid.Col
                        span={{ base: 12, lg: 4 }}
                        order={{ base: 1, lg: 2 }}
                        className="elective-choices-column"
                    >
                        {choices.panel}
                    </Grid.Col>
                )}
                <Grid.Col
                    span={{ base: 12, lg: choices.panel ? 8 : 12 }}
                    order={{ base: 2, lg: 1 }}
                >
                    <Stack gap={16}>
                        <FilterBar
                            search={filters.search}
                            onSearch={(search) => setFilters({ search })}
                            searchPlaceholder="Search by course code or name"
                            filterCount={filterCount}
                            active={active}
                            onClear={clear}
                            summary={`${electives.length} of ${total} electives`}
                            actions={
                                surveyUsed && canTakeSurvey ? (
                                    <Button
                                        variant="default"
                                        leftSection={<IconClipboardList size={16} />}
                                        onClick={() => navigate("/electives/survey")}
                                    >
                                        My survey answers
                                    </Button>
                                ) : undefined
                            }
                        >
                            <Select
                                label="Topic"
                                placeholder="Any topic"
                                data={topics}
                                value={filters.topic || null}
                                onChange={(topic) => setFilters({ topic })}
                                clearable
                            />
                            <Select
                                label="Teaching style"
                                placeholder="Any style"
                                data={TEACHING_OPTIONS}
                                value={filters.teaching || null}
                                onChange={(teaching) => setFilters({ teaching })}
                                clearable
                            />
                            <Select
                                label="Assessment"
                                placeholder="Any assessment"
                                data={ASSESSMENT_OPTIONS}
                                value={filters.assessment || null}
                                onChange={(assessment) => setFilters({ assessment })}
                                clearable
                            />
                            <Select
                                label="Workload"
                                placeholder="Any workload"
                                data={WORKLOAD_OPTIONS}
                                value={filters.workload || null}
                                onChange={(workload) => setFilters({ workload })}
                                clearable
                            />
                            <Switch
                                label="Recommended only"
                                checked={filters.recommended === "true"}
                                onChange={(event) =>
                                    setFilters({
                                        recommended: event.currentTarget.checked ? "true" : "",
                                    })
                                }
                                mt={24}
                            />
                        </FilterBar>

                        {electives.length === 0 ? (
                            <EmptyState
                                framed
                                title={
                                    total === 0
                                        ? "No electives available to you"
                                        : "No electives match"
                                }
                                text={
                                    total === 0
                                        ? "There are no published electives this term that you have not taken and meet the prerequisites for."
                                        : "Try clearing a filter or searching for something else."
                                }
                                action={
                                    total > 0 ? (
                                        <Button variant="default" onClick={clear}>
                                            Clear filters
                                        </Button>
                                    ) : undefined
                                }
                            />
                        ) : (
                            <Stack gap={10} aria-busy={list.loading}>
                                {electives.map((elective) => (
                                    <ElectiveCard
                                        key={elective.courseCode}
                                        elective={elective}
                                        action={choices.actionFor(elective.courseCode)}
                                        onOpen={() =>
                                            navigate(
                                                `/electives/${encodeURIComponent(elective.courseCode)}`,
                                            )
                                        }
                                    />
                                ))}
                            </Stack>
                        )}
                    </Stack>
                </Grid.Col>
            </Grid>
            {choices.modals}
        </Stack>
    );
}
