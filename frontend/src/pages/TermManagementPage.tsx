import { useEffect, useState, type ReactNode } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    Divider,
    Group,
    Modal,
    ScrollArea,
    Select,
    SimpleGrid,
    Stack,
    Switch,
    Text,
    TextInput,
} from "@mantine/core";
import { IconAlarm, IconCalendarStats, IconEdit, IconPlus } from "@tabler/icons-react";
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

type DateSection = {
    title: string;
    highlight?: boolean;
    fields: { field: DateField; label: string }[];
};

// Shown side by side on wide screens, so start dates line up across both periods.
const PERIOD_SECTIONS: DateSection[] = [
    {
        title: "Term period",
        fields: [
            { field: "termStart", label: "Term start" },
            { field: "termEnd", label: "Term end" },
        ],
    },
    {
        title: "Teaching period",
        fields: [
            { field: "teachingStart", label: "Teaching start" },
            { field: "teachingEnd", label: "Teaching end" },
        ],
    },
];

// Full width and highlighted, so it stays the most noticeable section.
const DEADLINE_SECTION: DateSection = {
    title: "Deadlines",
    highlight: true,
    fields: [
        { field: "advisingDeadline", label: "Advising deadline" },
        { field: "swapDeadline", label: "Swap deadline" },
    ],
};

const DEADLINE_LABEL_STYLES = {
    label: { color: "var(--mantine-color-red-7)", fontWeight: 700 },
};

// A titled group of related fields. Highlighted sections use red plus an alarm
// icon, so the emphasis does not rely on color alone.
function FormSection({
    title,
    highlight = false,
    children,
}: {
    title: string;
    highlight?: boolean;
    children: ReactNode;
}) {
    return (
        <Stack gap="sm">
            <Divider
                labelPosition="left"
                color={highlight ? "red.3" : undefined}
                label={
                    <Group gap={6} wrap="nowrap">
                        {highlight && (
                            <IconAlarm size={14} color="var(--mantine-color-red-7)" aria-hidden />
                        )}
                        <Text size="xs" fw={700} tt="uppercase" c={highlight ? "red.7" : "dimmed"}>
                            {title}
                        </Text>
                    </Group>
                }
            />
            {children}
        </Stack>
    );
}

// A deadline column heading: the red alarm marks the column once, instead of
// painting every row (past terms included) red.
function DeadlineHeader({ label }: { label: string }) {
    return (
        <Group gap={4} wrap="nowrap" justify="center">
            <IconAlarm size={14} color="var(--mantine-color-red-7)" aria-hidden />
            {label}
        </Group>
    );
}

/** "23 Oct – 31 Dec 2026"; the year is written once when both dates share it. */
function formatRange(start: string, end: string): string {
    if (new Date(start).getFullYear() !== new Date(end).getFullYear()) {
        return `${formatDate(start)} – ${formatDate(end)}`;
    }
    const startText = new Date(start).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
    });
    return `${startText} – ${formatDate(end)}`;
}

const SORTED_SEASONS =[...TERM_SEASONS].sort((a, b) => b.length - a.length);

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
                <LoadingState variant="list" />
            </Stack>
        );
    }

    function renderDateSection({ title, highlight, fields }: DateSection) {
        return (
            <FormSection key={title} title={title} highlight={highlight}>
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    {fields.map(({ field, label }) => (
                        <TextInput
                            key={field}
                            type="date"
                            label={label}
                            styles={highlight ? DEADLINE_LABEL_STYLES : undefined}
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
                </SimpleGrid>
            </FormSection>
        );
    }

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            {header}

            <Stack gap={24} style={{ flex: 1 }}>
                {/* The active term is pinned as the table's first row, so it only needs a notice when there is none. */}
                {!terms.some((term) => term.isActive) && (
                    <Alert
                        color="orange"
                        icon={<IconCalendarStats size={18} />}
                        title="No active term"
                    >
                        Activate a term to set the teaching period and deadlines globally.
                    </Alert>
                )}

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
                        // The active term is always pinned as the first row.
                        rows={terms
                            .filter((term) => matchesSearch(term, filters.search))
                            .sort((a, b) => Number(b.isActive) - Number(a.isActive))}
                        resetKey={filters.search}
                        rowKey={(term) => term._id}
                        pageSize={10}
                        minWidth={1000}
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
                                key: "termPeriod",
                                header: "Term period",
                                nowrap: true,
                                render: (term) => (
                                    <Text fz="sm">{formatRange(term.termStart, term.termEnd)}</Text>
                                ),
                            },
                            {
                                key: "teachingPeriod",
                                header: "Teaching period",
                                nowrap: true,
                                render: (term) => (
                                    <Text fz="sm">
                                        {formatRange(term.teachingStart, term.teachingEnd)}
                                    </Text>
                                ),
                            },
                            {
                                key: "advisingDeadline",
                                header: <DeadlineHeader label="Advising deadline" />,
                                nowrap: true,
                                render: (term) => (
                                    <Text fz="sm">{formatDate(term.advisingDeadline)}</Text>
                                ),
                            },
                            {
                                key: "swapDeadline",
                                header: <DeadlineHeader label="Swap deadline" />,
                                nowrap: true,
                                render: (term) => (
                                    <Text fz="sm">{formatDate(term.swapDeadline)}</Text>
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
                                    // A fixed-width block centred under the heading. Inside it the
                                    // buttons start at the left (index.css centres groups in cells),
                                    // so the pencil sits in the same place with or without "Set as active".
                                    <Box w={140} mx="auto">
                                        <Group
                                            gap={6}
                                            wrap="nowrap"
                                            style={{ justifyContent: "flex-start" }}
                                        >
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
                                    </Box>
                                ),
                            },
                        ]}
                    />
                </Stack>
            </Stack>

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
                size="xl"
                radius="lg"
                centered
                yOffset="2dvh"
                scrollAreaComponent={ScrollArea.Autosize}
            >
                <Stack gap="md">
                    <FormSection title="Term details">
                        <TextInput
                            label="Term name"
                            placeholder="e.g. Spring 2025"
                            description="e.g. Spring 2025 — the season is filled in automatically"
                            value={formData.name}
                            onChange={(e) => handleNameChange(e.currentTarget.value)}
                            onBlur={handleNameBlur}
                        />
                        <SimpleGrid cols={{ base: 1, sm: 2 }}>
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
                                data={TERM_SEASONS}
                                value={formData.season || null}
                                disabled
                            />
                        </SimpleGrid>
                    </FormSection>

                    <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl">
                        {PERIOD_SECTIONS.map(renderDateSection)}
                    </SimpleGrid>
                    {renderDateSection(DEADLINE_SECTION)}

                    {formError && (
                        <Alert color="red" style={{ whiteSpace: "pre-line" }}>
                            {formError}
                        </Alert>
                    )}

                    <Group justify="space-between" align="center" mt={4}>
                        <Switch
                            label="Mark as active term"
                            description="Deactivates the current active term"
                            checked={formData.isActive}
                            onChange={(e) =>
                                setFormData({ ...formData, isActive: e.currentTarget.checked })
                            }
                        />
                        <Group gap="sm">
                            <Button variant="subtle" onClick={() => setOpened(false)}>
                                Cancel
                            </Button>
                            <Button loading={saving} onClick={() => void handleSubmit()}>
                                Save term
                            </Button>
                        </Group>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
