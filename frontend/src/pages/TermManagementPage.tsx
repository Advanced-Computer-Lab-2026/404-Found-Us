import { useEffect, useState } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Button,
    Group,
    Modal,
    Select,
    Stack,
    Switch,
    Table,
    Text,
    TextInput,
    VisuallyHidden,
} from "@mantine/core";
import { IconEdit, IconPlus } from "@tabler/icons-react";
import {
    createTerm,
    listTerms,
    updateTerm,
    type Term,
    type TermInput,
    type TermSeason,
    TERM_SEASONS,
} from "../api/terms.ts";
import { ApiError } from "../api/client.ts";
import {
    EmptyState,
    ErrorState,
    LoadingState,
    PageStack,
    Panel,
    TableFrame,
} from "../components/ui/index.tsx";
import { statusColor } from "../components/ui/status.ts";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";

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

type TermFormData = Omit<TermInput, "season"> & { season: TermSeason | "" };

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

function emptyForm(): TermFormData {
    const now = new Date();
    return {
        name: "",
        academicYear: "",
        season: "",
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

function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}

function errorMessage(err: unknown, fallback: string): string {
    return err instanceof ApiError ? err.message : fallback;
}

export function TermManagementPage() {
    const [terms, setTerms] = useState<Term[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [formError, setFormError] = useState<string | null>(null);
    const [opened, setOpened] = useState(false);
    const [editingTerm, setEditingTerm] = useState<Term | null>(null);
    const [saving, setSaving] = useState(false);
    const [formData, setFormData] = useState<TermFormData>(emptyForm);
    const pagination = useListPagination(terms ?? []);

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
                season: matchedSeason ?? "",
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
        if (!formData.season) {
            setFormError("Enter a term name that begins with a valid season.");
            return;
        }

        setSaving(true);
        setFormError(null);
        const payload: TermInput = { ...formData, season: formData.season };
        try {
            if (editingTerm) {
                await updateTerm(editingTerm._id, payload);
                setSuccess("Term updated");
            } else {
                await createTerm(payload);
                setSuccess("Term created");
            }
            setOpened(false);
            await refresh();
        } catch (err) {
            setFormError(errorMessage(err, "Something went wrong"));
        } finally {
            setSaving(false);
        }
    }

    if (error) {
        return (
            <PageStack>
                <ErrorState message={error} />
            </PageStack>
        );
    }

    if (!terms) {
        return (
            <PageStack>
                <LoadingState label="Loading terms…" />
            </PageStack>
        );
    }

    return (
        <PageStack>
            {success && (
                <Alert color="green" withCloseButton onClose={() => setSuccess(null)}>
                    {success}
                </Alert>
            )}

            <Panel
                flush
                title="Terms"
                description={`${terms.length} ${terms.length === 1 ? "term" : "terms"}`}
                actions={
                    <Button
                        color="brand"
                        leftSection={<IconPlus size={16} />}
                        onClick={() => openModal()}
                    >
                        Add term
                    </Button>
                }
            >
                {terms.length === 0 ? (
                    <EmptyState title="No terms yet" description="Add one to get started." />
                ) : (
                    <>
                    <TableFrame>
                        <Table verticalSpacing="sm" highlightOnHover miw={640}>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th pl={20}>Term</Table.Th>
                                    <Table.Th>Dates</Table.Th>
                                    <Table.Th>Deadlines</Table.Th>
                                    <Table.Th>Status</Table.Th>
                                    <Table.Th className="ui-actions-cell" pr={20}>
                                        <VisuallyHidden>Actions</VisuallyHidden>
                                    </Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {pagination.items.map((term) => (
                                    <Table.Tr key={term._id}>
                                        <Table.Td pl={20}>
                                            <Text fz={14} fw={500}>
                                                {term.name}
                                            </Text>
                                            <Text fz={12} c="dimmed">
                                                {term.season} {term.academicYear}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>
                                            <Text fz={13}>
                                                Term: {formatDate(term.termStart)} –{" "}
                                                {formatDate(term.termEnd)}
                                            </Text>
                                            <Text fz={12} c="dimmed">
                                                Teaching: {formatDate(term.teachingStart)} –{" "}
                                                {formatDate(term.teachingEnd)}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>
                                            <Text fz={13}>
                                                Advising: {formatDate(term.advisingDeadline)}
                                            </Text>
                                            <Text fz={12} c="dimmed">
                                                Swap: {formatDate(term.swapDeadline)}
                                            </Text>
                                        </Table.Td>
                                        <Table.Td>
                                            <Badge
                                                variant="light"
                                                color={statusColor(
                                                    term.isActive ? "Active" : "Inactive",
                                                )}
                                            >
                                                {term.isActive ? "Active" : "Inactive"}
                                            </Badge>
                                        </Table.Td>
                                        <Table.Td className="ui-actions-cell" pr={20}>
                                            <ActionIcon
                                                variant="subtle"
                                                color="gray"
                                                aria-label={`Edit ${term.name}`}
                                                onClick={() => openModal(term)}
                                            >
                                                <IconEdit size={16} />
                                            </ActionIcon>
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </TableFrame>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                    </>
                )}
            </Panel>

            <Modal
                opened={opened}
                onClose={() => setOpened(false)}
                title={editingTerm ? "Edit term" : "Add term"}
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

                    <Group grow>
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
                        <Button variant="default" onClick={() => setOpened(false)}>
                            Cancel
                        </Button>
                        <Button color="brand" loading={saving} onClick={() => void handleSubmit()}>
                            Save term
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </PageStack>
    );
}
