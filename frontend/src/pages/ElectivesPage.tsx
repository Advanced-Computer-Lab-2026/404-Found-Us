import { useRef } from "react";
import { useNavigate } from "react-router";
import {
    Badge,
    Box,
    Button,
    Group,
    Select,
    Stack,
    Switch,
    Text,
    Tooltip,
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
        <div className="elective-card" data-full={elective.isFull || undefined} role="listitem">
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
                        {/* Seat numbers stay off the card; only a full course says so. */}
                        {elective.isFull && (
                            <Badge color="red" variant="light">
                                Full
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
    // Req 136-137: ranking and submitting choices, above the catalog.
    const choices = useElectiveChoices();
    const choicesRef = useRef<HTMLElement>(null);

    const header = <AppHeader title="Electives" titleSize={27} />;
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
        <Stack gap={16} className="electives-workspace">
            {header}
            <Text c="dimmed">{windowSummary(list.data.window)}</Text>

            {choices.panel && (
                <section
                    ref={choicesRef}
                    className="elective-choices-panel"
                    aria-label="My elective choices"
                    tabIndex={-1}
                >
                    {choices.panel}
                </section>
            )}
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
                        <Group gap={8}>
                            {choices.panel && (
                                <Button
                                    variant="default"
                                    leftSection={<IconClipboardList size={16} />}
                                    onClick={() => {
                                        choicesRef.current?.focus({ preventScroll: true });
                                        choicesRef.current?.scrollIntoView({ block: "start" });
                                    }}
                                >
                                    My choices
                                </Button>
                            )}
                            {canTakeSurvey ? (
                                surveyUsed ? (
                                    <Button
                                        variant="default"
                                        leftSection={<IconClipboardList size={16} />}
                                        onClick={() => navigate("/electives/survey")}
                                    >
                                        My survey answers
                                    </Button>
                                ) : (
                                    // Beside the search: the survey, with why it is worth taking under it.
                                    <Stack gap={4} align="center">
                                        <Tooltip
                                            label="A 2-minute survey about how you like to learn and what interests you. Your answers make these suggestions fit you better."
                                            multiline
                                            w={260}
                                            withArrow
                                        >
                                            <Button
                                                leftSection={<IconClipboardList size={16} />}
                                                onClick={() => navigate("/electives/survey")}
                                            >
                                                {survey === "draft"
                                                    ? "Continue survey"
                                                    : "Take the survey"}
                                            </Button>
                                        </Tooltip>
                                        <Text fz="xs" c="dimmed" lh={1.2}>
                                            For personalized suggestions
                                        </Text>
                                    </Stack>
                                )
                            ) : null}
                        </Group>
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
                        title={total === 0 ? "No electives available to you" : "No electives match"}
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
                    <div
                        className="elective-catalog"
                        aria-busy={list.loading}
                        role="list"
                        aria-label="Available electives"
                    >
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
                    </div>
                )}
            </Stack>
            {choices.modals}
        </Stack>
    );
}
