import { useEffect, useMemo, useState } from "react";
import {
    ActionIcon, Alert, Badge, Box, Button, Center, Chip, Group, Loader, Modal,
    NumberInput, Paper, ScrollArea, Select, Stack, Table, Text, TextInput, Tooltip,
} from "@mantine/core";
import { IconAlertTriangle, IconEdit, IconPlus, IconTrash, IconUserPlus } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import {
    assignStudentToTemplate, createScheduleTemplate, getScheduleTemplates,
    termIdOf, termNameOf, updateScheduleTemplate,
    type ScheduleTemplate, type ScheduleTemplateRequest,
} from "../api/scheduleTemplates.ts";
import { getOfferings, type CourseOfferingWithCourse } from "../api/offerings.ts";
import { listTerms, type Term } from "../api/terms.ts";
import { ApiError } from "../api/client.ts";

const MAJORS = ["CS", "DMET"];

type DraftSlot = { offeringId: string; slotId: string };
type Draft = Omit<ScheduleTemplateRequest, "allocatedSlots" | "semester"> & {
    semester: number | string;
    allocatedSlots: DraftSlot[];
};

const emptyDraft = (): Draft => ({ term: "", major: "", semester: 1, studyGroup: "", allocatedSlots: [] });

function errorMessage(err: unknown, fallback: string) {
    return err instanceof ApiError ? err.message : fallback;
}

function offeringLabel(o: CourseOfferingWithCourse) {
    const type = o.slots[0]?.type;
    return `${o.course.courseCode} – ${o.course.courseName}${type ? ` (${type})` : ""}`;
}
function slotLabel(s: any) {
    return `${s.day} ${s.startTime}–${s.endTime}${s.groupNumber != null ? ` · Group ${s.groupNumber}` : ""}`;
}
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

export function ScheduleTemplatesPage() {
    const [templates, setTemplates] = useState<ScheduleTemplate[] | null>(null);
    const [terms, setTerms] = useState<Term[]>([]);
    const [offerings, setOfferings] = useState<CourseOfferingWithCourse[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    // filters
    const [termFilter, setTermFilter] = useState<string | null>(null);
    const [majorFilter, setMajorFilter] = useState<string | null>(null);

    // create/edit modal
    const [opened, setOpened] = useState(false);
    const [editing, setEditing] = useState<ScheduleTemplate | null>(null);
    const [draft, setDraft] = useState<Draft>(emptyDraft());
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    // assign modal
    const [assignTemplate, setAssignTemplate] = useState<ScheduleTemplate | null>(null);
    const [universityId, setUniversityId] = useState("");
    const [assignSaving, setAssignSaving] = useState(false);
    const [assignError, setAssignError] = useState<string | null>(null);

    const refresh = () =>
        getScheduleTemplates().then(setTemplates).catch((e) => setError(errorMessage(e, "Something went wrong")));

    useEffect(() => {
        void Promise.all([
            refresh(),
            listTerms().then(setTerms),
            getOfferings({ populateCourse: true }).then(setOfferings),
        ]).catch((e) => setError(errorMessage(e, "Something went wrong")));
    }, []);

    useEffect(() => {
        if (!success) return;
        const timeout = window.setTimeout(() => setSuccess(null), 3000);
        return () => window.clearTimeout(timeout);
    }, [success]);

    const offeringById = useMemo(() => new Map(offerings.map((o) => [o._id, o])), [offerings]);
    const termOptions = terms.map((t) => ({ value: t._id, label: t.name }));

    // offerings that belong to the term selected in the form
    const offeringOptions = useMemo(
        () => offerings
            .filter((o) => !draft.term || String((o as any).term?._id ?? o.term) === draft.term)
            .map((o) => ({ value: o._id, label: offeringLabel(o) })),
        [offerings, draft.term],
    );

    /* ---- conflicts inside the draft (same day + overlapping time) ---- */
    const conflicts = useMemo(() => {
        const found = new Set<number>();
        const resolved = draft.allocatedSlots.map((s) =>
            offeringById.get(s.offeringId)?.slots.find((x) => x.id === s.slotId));
        resolved.forEach((a, i) => resolved.forEach((b, j) => {
            if (j <= i || !a || !b || a.day !== b.day) return;
            if (toMin(a.startTime) < toMin(b.endTime) && toMin(a.endTime) > toMin(b.startTime)) {
                found.add(i); found.add(j);
            }
        }));
        return found;
    }, [draft.allocatedSlots, offeringById]);

    function openModal(template?: ScheduleTemplate) {
        setFormError(null);
        setEditing(template ?? null);
        setDraft(template ? {
            term: termIdOf(template.term),
            major: template.major,
            semester: template.semester,
            studyGroup: template.studyGroup,
            allocatedSlots: template.allocatedSlots.map((s) => ({ ...s })),
        } : emptyDraft());
        setOpened(true);
    }

    function patchSlot(idx: number, patch: Partial<DraftSlot>) {
        setDraft((d) => ({
            ...d,
            allocatedSlots: d.allocatedSlots.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
        }));
    }

    async function handleSubmit() {
        if (!draft.term || !draft.major || !draft.studyGroup.trim()) {
            setFormError("Term, major and study group are required");
            return;
        }
        if (
            typeof draft.semester !== "number" ||
            !Number.isInteger(draft.semester) ||
            draft.semester < 1 ||
            draft.semester > 10
        ) {
            setFormError("Semester must be a whole number between 1 and 10");
            return;
        }
        if (draft.allocatedSlots.some((s) => !s.offeringId || !s.slotId)) {
            setFormError("Pick an offering and a time slot for every row, or remove the empty ones");
            return;
        }
        setSaving(true);
        setFormError(null);
        const templateRequest: ScheduleTemplateRequest = {
            ...draft,
            semester: draft.semester,
        };
        try {
            if (editing) {
                await updateScheduleTemplate(editing._id, templateRequest);
                setSuccess("Template updated");
            } else {
                await createScheduleTemplate(templateRequest);
                setSuccess("Template created");
            }
            setOpened(false);
            await refresh();
        } catch (err) {
            setFormError(errorMessage(err, "Something went wrong"));
        } finally {
            setSaving(false);
        }
    }

    async function handleAssign() {
        if (!assignTemplate) return;
        setAssignSaving(true);
        setAssignError(null);
        try {
            const res = await assignStudentToTemplate({
                studentId: universityId.trim(),
                scheduleId: assignTemplate._id,
            });
            setSuccess(res.message);
            setAssignTemplate(null);
        } catch (err) {
            setAssignError(errorMessage(err, "Assignment failed"));
        } finally {
            setAssignSaving(false);
        }
    }

    const header = (
        <AppHeader
            title="Schedule Templates"
            subtitle="Create and manage standard schedule templates for normal students"
        />
    );

    if (error) return <Alert color="red">{error}</Alert>;

    if (!templates) {
        return (
            <Stack gap={24} style={{ flex: 1 }}>
                {header}
                <Box bg="white" p={24} style={{ borderRadius: 24, flex: 1, display: "flex" }}>
                    <Center style={{ flex: 1 }}><Loader color="brand" /></Center>
                </Box>
            </Stack>
        );
    }

    const visible = templates.filter(
        (t) => (!termFilter || termIdOf(t.term) === termFilter) && (!majorFilter || t.major === majorFilter),
    );

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            {header}

            <Box bg="white" p={24} style={{ borderRadius: 24, flex: 1, display: "flex", flexDirection: "column" }}>
                <Stack gap={16} style={{ flex: 1 }}>
                    {success && (
                        <Alert color="green" withCloseButton onClose={() => setSuccess(null)}>{success}</Alert>
                    )}

                    <Group justify="space-between" align="flex-end">
                        <Group gap={12}>
                            <Select
                                label="Term" placeholder="All terms" clearable w={200}
                                data={termOptions} value={termFilter} onChange={setTermFilter}
                            />
                            <Select
                                label="Major" placeholder="All majors" clearable w={140}
                                data={MAJORS} value={majorFilter} onChange={setMajorFilter}
                            />
                        </Group>
                        <Button leftSection={<IconPlus size={16} />} onClick={() => openModal()}>
                            Add template
                        </Button>
                    </Group>

                    {visible.length === 0 ? (
                        <Text c="dimmed" fz={14} ta="center" py={24}>
                            {templates.length === 0
                                ? "No templates yet. Add one to get started."
                                : "No templates match these filters."}
                        </Text>
                    ) : (
                        <Table.ScrollContainer minWidth={640}>
                            <Table verticalSpacing="sm" highlightOnHover>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Template</Table.Th>
                                        <Table.Th>Details</Table.Th>
                                        <Table.Th>Slots</Table.Th>
                                        <Table.Th>Actions</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {visible.map((t) => (
                                        <Table.Tr key={t._id}>
                                            <Table.Td>
                                                <Text fz={14} fw={500}>{t.major} – {t.studyGroup}</Text>
                                            </Table.Td>
                                            <Table.Td>
                                                <Text fz={13}>Semester {t.semester}</Text>
                                                <Text fz={12} c="dimmed">{termNameOf(t.term)}</Text>
                                            </Table.Td>
                                            <Table.Td>
                                                <Badge variant="light">{t.allocatedSlots.length} slots</Badge>
                                            </Table.Td>
                                            <Table.Td>
                                                <Group gap={4}>
                                                    <Tooltip label="Edit template">
                                                        <ActionIcon variant="subtle" onClick={() => openModal(t)}>
                                                            <IconEdit size={16} />
                                                        </ActionIcon>
                                                    </Tooltip>
                                                    <Tooltip label="Assign a student">
                                                        <ActionIcon
                                                            variant="subtle" color="blue"
                                                            onClick={() => { setUniversityId(""); setAssignError(null); setAssignTemplate(t); }}
                                                        >
                                                            <IconUserPlus size={16} />
                                                        </ActionIcon>
                                                    </Tooltip>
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

            {/* ---------- Create / edit ---------- */}
            <Modal
                opened={opened} onClose={() => setOpened(false)} radius={24} centered size="xl"
                title={editing ? `Edit ${editing.major} – ${editing.studyGroup}` : "Add template"}
            >
                <Stack gap={12}>
                    <Group grow align="flex-start">
                        <Select
                            label="Academic term" placeholder="Pick one" data={termOptions} value={draft.term}
                            onChange={(val) => setDraft({ ...draft, term: val ?? "" })}
                        />
                        <Select
                            label="Major" placeholder="Pick one" data={MAJORS} value={draft.major || null}
                            onChange={(val) => setDraft({ ...draft, major: val ?? "" })}
                        />
                    </Group>
                    <Group grow align="flex-start">
                        <NumberInput
                            label="Semester" min={1} max={10} clampBehavior="none" allowDecimal={false} value={draft.semester}
                            onChange={(value) => setDraft({ ...draft, semester: value })}
                        />
                        <TextInput
                            label="Study group" placeholder="e.g. Group A" value={draft.studyGroup}
                            onChange={(e) => setDraft({ ...draft, studyGroup: e.currentTarget.value })}
                        />
                    </Group>

                    <Group justify="space-between" mt={8}>
                        <Text fw={600}>Allocated slots ({draft.allocatedSlots.length})</Text>
                        <Button
                            size="xs" variant="light" leftSection={<IconPlus size={14} />}
                            disabled={!draft.term}
                            onClick={() => setDraft({ ...draft, allocatedSlots: [...draft.allocatedSlots, { offeringId: "", slotId: "" }] })}
                        >
                            Add slot
                        </Button>
                    </Group>
                    {!draft.term && <Text fz={12} c="dimmed">Pick a term first to see its offerings.</Text>}

                    <ScrollArea.Autosize mah={360}>
                        <Stack gap={10}>
                            {draft.allocatedSlots.map((slot, idx) => {
                                const offering = offeringById.get(slot.offeringId);
                                const takenElsewhere = new Set(
                                    draft.allocatedSlots.filter((_, i) => i !== idx).map((s) => s.slotId),
                                );
                                return (
                                    <Paper key={idx} withBorder radius="lg" p={12}
                                        style={conflicts.has(idx) ? { borderColor: "var(--mantine-color-red-5)" } : undefined}>
                                        <Stack gap={8}>
                                            <Group wrap="nowrap" align="flex-end">
                                                <Select
                                                    style={{ flex: 1 }} searchable label="Offering"
                                                    placeholder="Search by course name or code"
                                                    nothingFoundMessage="No offerings in this term"
                                                    data={offeringOptions} value={slot.offeringId || null}
                                                    onChange={(val) => patchSlot(idx, { offeringId: val ?? "", slotId: "" })}
                                                />
                                                <ActionIcon
                                                    color="red" variant="subtle" size="lg" aria-label="Remove slot"
                                                    onClick={() => setDraft({
                                                        ...draft,
                                                        allocatedSlots: draft.allocatedSlots.filter((_, i) => i !== idx),
                                                    })}
                                                >
                                                    <IconTrash size={16} />
                                                </ActionIcon>
                                            </Group>

                                            {offering && (
                                                <Box>
                                                    <Text fz={12} c="dimmed" mb={4}>Choose a time slot</Text>
                                                    <Chip.Group
                                                        value={slot.slotId}
                                                        onChange={(v) => patchSlot(idx, { slotId: String(v) })}
                                                    >
                                                        <Group gap={6}>
                                                            {offering.slots.map((s) => (
                                                                <Chip
                                                                    key={s.id} value={s.id} size="xs"
                                                                    disabled={takenElsewhere.has(s.id)}
                                                                >
                                                                    {slotLabel(s)}
                                                                </Chip>
                                                            ))}
                                                        </Group>
                                                    </Chip.Group>
                                                </Box>
                                            )}

                                            {conflicts.has(idx) && (
                                                <Group gap={6}>
                                                    <IconAlertTriangle size={14} color="var(--mantine-color-red-6)" />
                                                    <Text fz={12} c="red">Overlaps another slot on the same day</Text>
                                                </Group>
                                            )}
                                        </Stack>
                                    </Paper>
                                );
                            })}
                        </Stack>
                    </ScrollArea.Autosize>

                    {formError && <Alert color="red" style={{ whiteSpace: "pre-line" }}>{formError}</Alert>}

                    <Group justify="flex-end" mt={8}>
                        <Button variant="subtle" onClick={() => setOpened(false)}>Cancel</Button>
                        <Button loading={saving} disabled={conflicts.size > 0} onClick={() => void handleSubmit()}>
                            {editing ? "Save changes" : "Create template"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            {/* ---------- Assign ---------- */}
            <Modal
                opened={!!assignTemplate} onClose={() => setAssignTemplate(null)} radius={24} centered
                title="Assign student to template"
            >
                <Stack gap={12}>
                    {assignTemplate && (
                        <Text fz={13} c="dimmed">
                            {assignTemplate.major} – {assignTemplate.studyGroup} · Semester {assignTemplate.semester} · {termNameOf(assignTemplate.term)}
                        </Text>
                    )}
                    <TextInput
                        label="University student ID" placeholder="e.g. 58-1234" data-autofocus
                        value={universityId}
                        onChange={(e) => setUniversityId(e.currentTarget.value)}
                    />
                    {assignError && <Alert color="red" style={{ whiteSpace: "pre-line" }}>{assignError}</Alert>}
                    <Group justify="flex-end" mt={8}>
                        <Button variant="subtle" onClick={() => setAssignTemplate(null)}>Cancel</Button>
                        <Button loading={assignSaving} disabled={!universityId.trim()} onClick={() => void handleAssign()}>
                            Assign student
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
