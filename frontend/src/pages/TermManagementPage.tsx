import { useEffect, useState } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Group,
    Loader,
    Modal,
    Paper,
    Select,
    Stack,
    Switch,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import { IconArrowLeft, IconCalendarStats, IconEdit, IconPlus } from "@tabler/icons-react";
import { useNavigate } from "react-router";
import { AppHeader } from "../components/AppHeader.tsx";
import {
    createTerm,
    listTerms,
    updateTerm,
    type Term,
    type TermInput,
    TERM_SEASONS,
} from "../api/terms.ts";
import { ApiError } from "../api/client.ts";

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
    const navigate = useNavigate();
    const [terms, setTerms] = useState<Term[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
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
                setSuccess("Term updated");
            } else {
                await createTerm(formData);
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

    async function confirmActivateTerm() {
        if (!activatingTerm) return;
        setActivationSaving(true);
        setError(null);
        setSuccess(null);
        try {
            await updateTerm(activatingTerm._id, { isActive: true });
            setSuccess(`${activatingTerm.name} is now the active term`);
            setActivatingTerm(null);
            await refresh();
        } catch (err) {
            setError(errorMessage(err, "Could not activate this term"));
        } finally {
            setActivationSaving(false);
        }
    }

    if (error) {
        return <Alert color="red">{error}</Alert>;
    }

    const header = (
        <>
            <AppHeader
                title="Academic terms"
                subtitle="Manage term dates, teaching periods and deadlines"
            />
            <Button
                variant="subtle"
                color="gray"
                leftSection={<IconArrowLeft size={16} />}
                w="fit-content"
                onClick={() => navigate(-1)}
            >
                Back
            </Button>
        </>
    );

    if (!terms) {
        return (
            <Stack gap={24} style={{ flex: 1 }}>
                {header}
                <Box
                    bg="white"
                    p={24}
                    style={{ borderRadius: 24, flex: 1, display: "flex", flexDirection: "column" }}
                >
                    <Center style={{ flex: 1 }}>
                        <Loader color="brand" />
                    </Center>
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
                style={{ borderRadius: 24, flex: 1, display: "flex", flexDirection: "column" }}
            >
                <Stack gap={12} style={{ flex: 1 }}>
                    {success && (
                        <Alert color="green" withCloseButton onClose={() => setSuccess(null)}>
                            {success}
                        </Alert>
                    )}

                    {(() => {
                        const activeTerm = terms.find((term) => term.isActive);
                        if (!activeTerm) {
                            return (
                                <Paper radius="lg" p="lg" withBorder bg="var(--mantine-color-gray-0)">
                                    <Group gap="md">
                                        <IconCalendarStats size={28} />
                                        <Box>
                                            <Text fw={700}>No active term</Text>
                                            <Text fz={13} c="dimmed">
                                                Activate a term to set the teaching period and deadlines globally.
                                            </Text>
                                        </Box>
                                    </Group>
                                </Paper>
                            );
                        }
                        return (
                            <Paper radius="lg" p="lg" withBorder style={{ borderColor: "var(--mantine-color-green-2)", background: "var(--mantine-color-green-0)" }}>
                                <Group justify="space-between" align="flex-start" wrap="wrap">
                                    <Group gap="md" align="flex-start">
                                        <IconCalendarStats size={28} color="var(--mantine-color-green-7)" />
                                        <Box>
                                            <Text fz={12} fw={700} c="green" tt="uppercase">Active term</Text>
                                            <Text fz={20} fw={700}>{activeTerm.name}</Text>
                                            <Text fz={13} c="dimmed">
                                                Teaching: {formatDate(activeTerm.teachingStart)} – {formatDate(activeTerm.teachingEnd)}
                                            </Text>
                                        </Box>
                                    </Group>
                                    <Group gap="lg">
                                        <Box>
                                            <Text fz={12} c="dimmed">Advising deadline</Text>
                                            <Text fw={600}>{formatDate(activeTerm.advisingDeadline)}</Text>
                                        </Box>
                                        <Box>
                                            <Text fz={12} c="dimmed">Swap deadline</Text>
                                            <Text fw={600}>{formatDate(activeTerm.swapDeadline)}</Text>
                                        </Box>
                                    </Group>
                                </Group>
                            </Paper>
                        );
                    })()}

                    <Group justify="space-between">
                        <Text fz={11} fw={600} c="dimmed" tt="uppercase" lts={0.5}>
                            {terms.length} {terms.length === 1 ? "term" : "terms"}
                        </Text>
                        <Button leftSection={<IconPlus size={16} />} onClick={() => openModal()}>
                            Add term
                        </Button>
                    </Group>

                    {terms.length === 0 ? (
                        <Text c="dimmed" fz={14} ta="center" py={24}>
                            No terms yet. Add one to get started.
                        </Text>
                    ) : (
                        <Table.ScrollContainer minWidth={640}>
                            <Table verticalSpacing="sm" highlightOnHover>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Term</Table.Th>
                                        <Table.Th>Dates</Table.Th>
                                        <Table.Th>Deadlines</Table.Th>
                                        <Table.Th>Status</Table.Th>
                                        <Table.Th />
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {terms.map((term) => (
                                        <Table.Tr key={term._id}>
                                            <Table.Td>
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
                                                    color={term.isActive ? "green" : "gray"}
                                                >
                                                    {term.isActive ? "Active" : "Inactive"}
                                                </Badge>
                                            </Table.Td>
                                            <Table.Td>
                                                <Group gap={6} wrap="nowrap" justify="flex-end">
                                                    {!term.isActive && (
                                                        <Button
                                                            size="xs"
                                                            variant="light"
                                                            onClick={() => setActivatingTerm(term)}
                                                        >
                                                            Set as active
                                                        </Button>
                                                    )}
                                                    <ActionIcon
                                                        variant="subtle"
                                                        aria-label={`Edit ${term.name}`}
                                                        onClick={() => openModal(term)}
                                                    >
                                                        <IconEdit size={16} />
                                                    </ActionIcon>
                                                </Group>
                                            </Table.Td>
                                        </Table.Tr>
                                    ))}
                                </Table.Tbody>
                            </Table>
                        </Table.ScrollContainer>
                    )}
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
                        Activate <Text span fw={700}>{activatingTerm?.name}</Text>? The current
                        active term will be deactivated.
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
                radius={24}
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
