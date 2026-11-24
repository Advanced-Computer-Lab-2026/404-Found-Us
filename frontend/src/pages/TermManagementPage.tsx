import { useEffect, useState } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Modal,
    Paper,
    Select,
    Stack,
    Switch,
    Text,
    TextInput,
} from "@mantine/core";
import { IconCalendarStats, IconEdit, IconPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import {
    createTerm,
    listTerms,
    updateTerm,
    type Term,
    type TermInput,
    TERM_SEASONS,
} from "../api/terms.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDate } from "../utils/format.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import { showError, showSuccess } from "../utils/feedback.ts";

type DateField =
    "termStart" | "termEnd" | "teachingStart" | "teachingEnd" | "advisingDeadline" | "swapDeadline";

const DATE_ROWS: { field: DateField; label: string }[][] = [
    [
        { field: "termStart", label: "Term start" },
        { field: "termEnd", label: "Term end" },
    ],
    [
        { field: "teachingStart", label: "Teaching start" },
        { field: "teachingEnd", label: "Teaching end" },
    ],
    [
        { field: "advisingDeadline", label: "Advising deadline" },
        { field: "swapDeadline", label: "Swap deadline" },
    ],
];

const SORTED_SEASONS = [...TERM_SEASONS].sort((a, b) => b.length - a.length);

function extractSeason(termName: string): (typeof TERM_SEASONS)[number] | null {
    const trimmed = termName.trim().toLowerCase();
    for (const season of SORTED_SEASONS) {
        if (trimmed.startsWith(season.toLowerCase())) {
            return season;
        }
    }
    return null;
}

function inferAcademicYear(season: string, yearStr: string): string | null {
    const year = parseInt(yearStr, 10);
    if (isNaN(year) || year < 2000 || year > 2100) return null;
    if (season === "Winter") {
        return `${year}/${year + 1}`;
    }
    return `${year - 1}/${year}`;
}

function emptyForm(): TermInput {
    const now = new Date();
    return {
        name: "",
        academicYear: "",
        season: "" as any,
        termStart: now,
        termEnd: now,
        teachingStart: now,
        teachingEnd: now,
        advisingDeadline: now,
        swapDeadline: now,
        isActive: false,
    };
}

function toInputValue(value: string | Date): string {
    const date = new Date(value);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function fromInputValue(value: string): Date {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d);
}

const DEFAULT_FILTERS = { search: "" };

/** Whether every word of the search is in the term's name, season or academic year. */
function matchesSearch(term: Term, search: string): boolean {
    const text = `${term.name} ${term.season} ${term.academicYear}`.toLowerCase();
    return search
        .toLowerCase()
        .split(/\s+/)
        .every((word) => text.includes(word));
}

export function TermManagementPage() {
    const { filters, setFilters, clear, active } = useFilterParams(DEFAULT_FILTERS);
    const [terms, setTerms] = useState<Term[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [formError, setFormError] = useState<string | null>(null);
    const [opened, setOpened] = useState(false);
    const [editingTerm, setEditingTerm] = useState<Term | null>(null);
    const [saving, setSaving] = useState(false);
    const [formData, setFormData] = useState<TermInput>(emptyForm);
    const [activatingTerm, setActivatingTerm] = useState<Term | null>(null);
    const [activationSaving, setActivationSaving] = useState(false);

    function refresh() {
        return listTerms()
            .then((res) => setTerms(res))
            .catch((err) => setError(errorMessage(err, "Something went wrong")));
    }

    useEffect(() => {
        void refresh();
    }, []);

    function openModal(term?: Term) {
        setFormError(null);
        if (term) {
            setEditingTerm(term);
            setFormData({
                name: term.name,
                academicYear: term.academicYear,
                season: term.season,
                termStart: new Date(term.termStart),
                termEnd: new Date(term.termEnd),
                teachingStart: new Date(term.teachingStart),
                teachingEnd: new Date(term.teachingEnd),
                advisingDeadline: new Date(term.advisingDeadline),
                swapDeadline: new Date(term.swapDeadline),
                isActive: term.isActive,
            });
        } else {
            setEditingTerm(null);
            setFormData(emptyForm());
        }
        setOpened(true);
    }

    function handleNameChange(newName: string) {
        const matchedSeason = extractSeason(newName);
        const yearMatch = newName.match(/\b(20\d{2})\b/);

        setFormData((prev) => {
            let academicYear = prev.academicYear;
            if (!academicYear && matchedSeason && yearMatch) {
                const inferred = inferAcademicYear(matchedSeason, yearMatch[1]);
                if (inferred) academicYear = inferred;
            }

            return {
                ...prev,
                name: newName,
                season: (matchedSeason ?? "") as any,
                academicYear,
            };
        });
    }

    function handleNameBlur() {
        const matchedSeason = extractSeason(formData.name);
        if (matchedSeason) {
            const rest = formData.name.trim().slice(matchedSeason.length).trim();
            if (rest) {
                setFormData((prev) => ({
                    ...prev,
                    name: `${matchedSeason} ${rest}`,
                }));
            }
        }
    }

    async function handleSubmit() {
        setSaving(true);
        setFormError(null);
        try {
            if (editingTerm) {
                await updateTerm(editingTerm._id, formData);
                showSuccess("Term updated");
            } else {
                await createTerm(formData);
                showSuccess("Term created");
            }
            setOpened(false);
            await refresh();
        } catch (err) {
            setFormError(errorMessage(err, "Something went wrong"));
        } finally {
            setSaving(false);
        }
    }

    async function confirmActivateTerm() {
        if (!activatingTerm) return;
        setActivationSaving(true);
        setError(null);
        try {
            await updateTerm(activatingTerm._id, { isActive: true });
            showSuccess("Active term changed", `${activatingTerm.name} is now the active term.`);
            setActivatingTerm(null);
            await refresh();
        } catch (err) {
            showError("Could not activate this term", errorMessage(err));
        } finally {
            setActivationSaving(false);
        }
    }

    const header = (
        <AppHeader
            title="Academic terms"
            subtitle="Manage term dates, teaching periods and deadlines"
        />
    );

    if (error) {
        return (
            <Stack gap={24}>
                {header}
                <ErrorState
                    message={error}
                    onRetry={() => {
                        setError(null);
                        void refresh();
                    }}
                />
            </Stack>
        );
    }

    if (!terms) {
        return (
            <Stack gap={24} style={{ flex: 1 }}>
                {header}
                <Box
                    bg="white"
                    p={24}
                    style={{ borderRadius: 16, flex: 1, display: "flex", flexDirection: "column" }}
                >
                    <LoadingState variant="list" />
                </Box>
            </Stack>
        );
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            {header}

            <Box
                bg="white"
                p={24}
                style={{ borderRadius: 16, flex: 1, display: "flex", flexDirection: "column" }}
            >
                <Stack gap={28} style={{ flex: 1 }}>
                    {(() => {
                        const activeTerm = terms.find((term) => term.isActive);
                        if (!activeTerm) {
                            return (
                                <Paper p="lg" withBorder bg="var(--mantine-color-gray-0)">
                                    <Group gap="md">
                                        <IconCalendarStats size={28} />
                                        <Box>
                                            <Text fw={700}>No active term</Text>
                                            <Text fz="xs" c="dimmed">
                                                Activate a term to set the teaching period and
                                                deadlines globally.
                                            </Text>
                                        </Box>
                                    </Group>
                                </Paper>
                            );
                        }
                        return (
                            <Paper
                                p="lg"
                                withBorder
                                style={{
                                    borderColor: "var(--mantine-color-green-2)",
                                    background: "var(--mantine-color-green-0)",
                                }}
                            >
                                <Group justify="space-between" gap="lg">
                                    <Group gap="md" align="flex-start">
                                        <IconCalendarStats
                                            size={28}
                                            color="var(--mantine-color-green-7)"
                                        />
                                        <Box>
                                            <Text fz="xxs" fw={700} c="green" tt="uppercase">
                                                Active term
                                            </Text>
                                            <Text fz="lg" fw={700}>
                                                {activeTerm.name}
                                            </Text>
                                            <Text fz="xs" c="dimmed">
                                                Teaching: {formatDate(activeTerm.teachingStart)} –{" "}
                                                {formatDate(activeTerm.teachingEnd)}
                                            </Text>
                                        </Box>
                                    </Group>
                                    <Group gap={32}>
                                        <Box>
                                            <Text fz="xs" c="dimmed">
                                                Advising deadline
                                            </Text>
                                            <Text fw={600}>
                                                {formatDate(activeTerm.advisingDeadline)}
                                            </Text>
                                        </Box>
                                        <Box>
                                            <Text fz="xs" c="dimmed">
                                                Swap deadline
                                            </Text>
                                            <Text fw={600}>
                                                {formatDate(activeTerm.swapDeadline)}
                                            </Text>
                                        </Box>
                                        <Button
                                            color="green.8"
                                            leftSection={<IconEdit size={16} />}
                                            onClick={() => openModal(activeTerm)}
                                        >
                                            Edit active term
                                        </Button>
                                    </Group>
                                </Group>
                            </Paper>
                        );
                    })()}

                    <Stack gap={12}>
                       

                        <FilterBar
                            search={filters.search}
                            onSearch={(search) => setFilters({ search })}
                            searchPlaceholder="Term name, season or academic year"
                            active={active}
                            onClear={clear}
                            actions={
                                <Button
                                    leftSection={<IconPlus size={16} />}
                                    onClick={() => openModal()}
                                >
                                    Add term
                                </Button>
                            }
                        />

                        <DataTable<Term>
                            rows={terms.filter((term) => matchesSearch(term, filters.search))}
                            resetKey={filters.search}
                            rowKey={(term) => term._id}
                            pageSize={10}
                            minWidth={720}
                            noun="term"
                            empty={
                                active
                                    ? {
                                          title: "No terms match your search",
                                          text: "Try another name, season or academic year.",
                                      }
                                    : { title: "No terms yet", text: "Add one to get started." }
                            }
                            columns={[
                                {
                                    key: "term",
                                    header: "Term",
                                    render: (term) => (
                                        <>
                                            <Text fz="sm" fw={600}>
                                                {term.name}
                                            </Text>
                                            <Text fz="xs" c="dimmed">
                                                {term.season} {term.academicYear}
                                            </Text>
                                        </>
                                    ),
                                },
                                {
                                    key: "dates",
                                    header: "Dates",
                                    render: (term) => (
                                        <>
                                            <Text fz="sm">
                                                Term: {formatDate(term.termStart)} –{" "}
                                                {formatDate(term.termEnd)}
                                            </Text>
                                            <Text fz="xs" c="dimmed">
                                                Teaching: {formatDate(term.teachingStart)} –{" "}
                                                {formatDate(term.teachingEnd)}
                                            </Text>
                                        </>
                                    ),
                                },
                                {
                                    key: "deadlines",
                                    header: "Deadlines",
                                    render: (term) => (
                                        <>
                                            <Text fz="sm">
                                                Advising: {formatDate(term.advisingDeadline)}
                                            </Text>
                                            <Text fz="xs" c="dimmed">
                                                Swap: {formatDate(term.swapDeadline)}
                                            </Text>
                                        </>
                                    ),
                                },
                                {
                                    key: "status",
                                    header: "Status",
                                    render: (term) =>
                                        // A past or future term is not a problem, so it is not red.
                                        term.isActive ? (
                                            <StatusBadge status="Active" />
                                        ) : (
                                            <Badge variant="light" color="gray">
                                                Inactive
                                            </Badge>
                                        ),
                                },
                                {
                                    key: "actions",
                                    header: "Actions",
                                    render: (term) => (
                                        <Group gap={6} wrap="nowrap">
                                            <ActionIcon
                                                variant="subtle"
                                                aria-label={`Edit ${term.name}`}
                                                onClick={() => openModal(term)}
                                            >
                                                <IconEdit size={16} />
                                            </ActionIcon>
                                            {!term.isActive && (
                                                <Button
                                                    size="xs"
                                                    variant="light"
                                                    onClick={() => setActivatingTerm(term)}
                                                >
                                                    Set as active
                                                </Button>
                                            )}
                                        </Group>
                                    ),
                                },
                            ]}
                        />
                    </Stack>
                </Stack>
            </Box>

            <Modal
                opened={activatingTerm !== null}
                onClose={() => setActivatingTerm(null)}
                title="Set active term?"
                radius="lg"
                centered
            >
                <Stack gap="md">
                    <Text>
                        Activate{" "}
                        <Text span fw={700}>
                            {activatingTerm?.name}
                        </Text>
                        ? The current active term will be deactivated.
                    </Text>
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setActivatingTerm(null)}>
                            Cancel
                        </Button>
                        <Button
                            color="green"
                            loading={activationSaving}
                            onClick={() => void confirmActivateTerm()}
                        >
                            Set as active
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            <Modal
                opened={opened}
                onClose={() => setOpened(false)}
                title={editingTerm ? "Edit term" : "Add term"}
                radius="lg"
                centered
            >
                <Stack gap={12}>
                    <TextInput
                        label="Term name"
                        placeholder="e.g. Spring 2025"
                        description="Format: Season followed by year (e.g. Spring 2025, Winter 2026)"
                        value={formData.name}
                        onChange={(e) => handleNameChange(e.currentTarget.value)}
                        onBlur={handleNameBlur}
                    />

                    <Group grow align="flex-end">
                        <TextInput
                            label="Academic Year"
                            placeholder="e.g. 2025/2026"
                            value={formData.academicYear}
                            onChange={(e) =>
                                setFormData({ ...formData, academicYear: e.currentTarget.value })
                            }
                        />
                        <Select
                            label="Season"
                            placeholder="Auto-matched from term name"
                            description="Automatically matched from term name"
                            data={TERM_SEASONS}
                            value={formData.season || null}
                            disabled
                        />
                    </Group>

                    {DATE_ROWS.map((row, i) => (
                        <Group key={i} grow>
                            {row.map(({ field, label }) => (
                                <TextInput
                                    key={field}
                                    type="date"
                                    label={label}
                                    value={toInputValue(formData[field])}
                                    onChange={(e) => {
                                        const val = e.currentTarget.value;
                                        if (!val) return;
                                        setFormData((prev) => ({
                                            ...prev,
                                            [field]: fromInputValue(val),
                                        }));
                                    }}
                                />
                            ))}
                        </Group>
                    ))}

                    <Switch
                        label="Mark as active term"
                        description="Activating this term will deactivate the current active term."
                        checked={formData.isActive}
                        onChange={(e) =>
                            setFormData({ ...formData, isActive: e.currentTarget.checked })
                        }
                    />

                    {formError && (
                        <Alert color="red" style={{ whiteSpace: "pre-line" }}>
                            {formError}
                        </Alert>
                    )}

                    <Group justify="flex-end" mt={12}>
                        <Button variant="subtle" onClick={() => setOpened(false)}>
                            Cancel
                        </Button>
                        <Button loading={saving} onClick={() => void handleSubmit()}>
                            Save term
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
