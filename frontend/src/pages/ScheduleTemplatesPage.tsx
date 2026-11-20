import { useEffect, useMemo, useState } from "react";
import {
    ActionIcon, Alert, Badge, Box, Button, Center, Group, Loader, Modal,
    NumberInput, Paper, ScrollArea, Select, Stack, Switch, Table, Text, Tooltip,
} from "@mantine/core";
import {
    IconAlertTriangle,
    IconEdit,
    IconPlus,
    IconTrash,
    IconUserPlus,
} from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import {
    assignStudentToTemplate,
    createScheduleTemplate,
    getScheduleTemplates,
    setScheduleTemplatePublished,
    termIdOf,
    termNameOf,
    updateScheduleTemplate,
    type ScheduleTemplate,
    type ScheduleTemplateRequest,
} from "../api/scheduleTemplates.ts";
import { getOfferings, type CourseOfferingWithCourse } from "../api/offerings.ts";
import { listTerms, type Term } from "../api/terms.ts";
import { getStudents, type StudentDirectoryEntry } from "../api/students.ts";
import { ApiError } from "../api/client.ts";

const MAJORS = ["CS", "DMET"];

type DraftSlot = { offeringId: string; slotId: string };
type Draft = Omit<ScheduleTemplateRequest, "allocatedSlots" | "semester"> & {
    semester: number | string;
    allocatedSlots: DraftSlot[];
};

const emptyDraft = (): Draft => ({
    term: "",
    major: "",
    semester: 1,
    studyGroup: "",
    allocatedSlots: [],
});

function errorMessage(err: unknown, fallback: string) {
    return err instanceof ApiError ? err.message : fallback;
}

/* ------------------------------------------------------------------ */
/* Small helpers for reading offering / course data                    */
/* ------------------------------------------------------------------ */

const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
};

const isPublished = (o: unknown) => (o as any).isPublished === true;
const courseOf = (o: unknown): any => (o as any).course ?? {};
const offeringTermId = (o: unknown) => String((o as any).term?._id ?? (o as any).term);

function courseLabel(o: unknown) {
    const c = courseOf(o);
    return `${c.courseCode} – ${c.courseName}`;
}

function slotText(s: any) {
    return `${s.type} · ${s.day} ${s.startTime}–${s.endTime}${s.room ? ` · ${s.room}` : ""}`;
}

/** Winter / Spring / Summer, read from term.season if it exists, otherwise from the term name. */
function seasonOfTerm(term?: Term): string | null {
    if (!term) return null;
    const source = String((term as any).season ?? term.name ?? "");
    const match = source.match(/winter|spring|summer/i);
    return match ? match[0].toLowerCase() : null;
}

/** "Common" courses belong to every major; otherwise the faculty must equal the major. */
function facultyMatchesMajor(faculty: unknown, major: string) {
    const f = String(faculty ?? "")
        .trim()
        .toLowerCase();
    return !f || f === "common" || f === major.toLowerCase();
}

export function ScheduleTemplatesPage() {
    const [templates, setTemplates] = useState<ScheduleTemplate[] | null>(null);
    const [terms, setTerms] = useState<Term[]>([]);
    const [offerings, setOfferings] = useState<CourseOfferingWithCourse[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [publishError, setPublishError] = useState<string | null>(null);
    const [publishingTemplateId, setPublishingTemplateId] = useState<string | null>(null);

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
    const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
    const [assignableStudents, setAssignableStudents] = useState<StudentDirectoryEntry[]>([]);
    const [loadingAssignableStudents, setLoadingAssignableStudents] = useState(false);
    const [assignSaving, setAssignSaving] = useState(false);
    const [assignError, setAssignError] = useState<string | null>(null);

    const refresh = () =>
        getScheduleTemplates()
            .then(setTemplates)
            .catch((e) => setError(errorMessage(e, "Something went wrong")));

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

    useEffect(() => {
        if (!assignTemplate) {
            setAssignableStudents([]);
            return;
        }

        let cancelled = false;
        setLoadingAssignableStudents(true);
        getStudents(undefined, {
            studentType: "Normal",
            major: assignTemplate.major,
            currentSemester: assignTemplate.semester,
            accountStatus: "active",
        })
            .then((students) => {
                if (!cancelled) {
                    setAssignableStudents(
                        students.sort((a, b) => a.fullName.localeCompare(b.fullName)),
                    );
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setAssignError(errorMessage(err, "Unable to load matching students"));
                }
            })
            .finally(() => {
                if (!cancelled) setLoadingAssignableStudents(false);
            });

        return () => {
            cancelled = true;
        };
    }, [assignTemplate]);

    const offeringById = useMemo(() => new Map(offerings.map((o) => [o._id, o])), [offerings]);
    const termOptions = terms.map((t) => ({ value: t._id, label: t.name }));

    /* ---------------- what the form currently describes ---------------- */

    const semesterNum =
        typeof draft.semester === "number" && Number.isInteger(draft.semester)
            ? draft.semester
            : null;
    const selectedTerm = terms.find((t) => t._id === draft.term);
    const season = seasonOfTerm(selectedTerm);
    const formReady =
        !!draft.term &&
        !!draft.major &&
        !!draft.studyGroup &&
        semesterNum !== null &&
        semesterNum >= 1 &&
        semesterNum <= 10;

    /** Study groups that exist in the chosen term (taken from published offerings' eligibleGroups). */
    const groupOptions = useMemo(() => {
        const groups = new Set<string>();
        offerings
            .filter((o) => isPublished(o) && offeringTermId(o) === draft.term)
            .forEach((o) =>
                o.groups.forEach((group) =>
                    group.tutorials.forEach((tutorial) =>
                        groups.add(String(tutorial.tutorialNumber)),
                    ),
                ),
            );
        if (draft.studyGroup) groups.add(draft.studyGroup);
        return [...groups].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }, [offerings, draft.term, draft.studyGroup]);

    /** Offerings the Coordinator is allowed to add right now. */
    const eligibleOfferings = useMemo(() => {
        if (!formReady) return [];
        const alreadyAdded = new Set(draft.allocatedSlots.map((s) => s.offeringId));
        return offerings.filter((o) => {
            const c = courseOf(o);
            return (
                isPublished(o) &&
                offeringTermId(o) === draft.term &&
                !alreadyAdded.has(o._id) &&
                c.recommendedSemester === semesterNum &&
                facultyMatchesMajor(c.faculty, draft.major) &&
                (!season ||
                    !c.offeringSeason ||
                    String(c.offeringSeason).toLowerCase().includes(season)) &&
                o.groups.some((group) =>
                    group.tutorials.some(
                        (tutorial) => String(tutorial.tutorialNumber) === draft.studyGroup,
                    ),
                )
            );
        });
    }, [
        offerings,
        formReady,
        draft.term,
        draft.major,
        draft.studyGroup,
        draft.allocatedSlots,
        semesterNum,
        season,
    ]);

    /** The slots in the draft, grouped by course so each course shows as one card. */
    const selectedCourses = useMemo(() => {
        const byOffering = new Map<string, string[]>();
        draft.allocatedSlots.forEach((s) =>
            byOffering.set(s.offeringId, [...(byOffering.get(s.offeringId) ?? []), s.slotId]),
        );
        return [...byOffering].map(([offeringId, slotIds]) => ({
            offeringId,
            slotIds,
            offering: offeringById.get(offeringId),
        }));
    }, [draft.allocatedSlots, offeringById]);

    /** Slot ids that overlap another slot on the same day. */
    const conflictSlotIds = useMemo(() => {
        const resolved = draft.allocatedSlots
            .map((s) => offeringById.get(s.offeringId)?.slots.find((x) => x.id === s.slotId))
            .filter(Boolean) as any[];
        const found = new Set<string>();
        resolved.forEach((a, i) =>
            resolved.forEach((b, j) => {
                if (j <= i || a.day !== b.day) return;
                if (
                    toMin(a.startTime) < toMin(b.endTime) &&
                    toMin(a.endTime) > toMin(b.startTime)
                ) {
                    found.add(a.id);
                    found.add(b.id);
                }
            }),
        );
        return found;
    }, [draft.allocatedSlots, offeringById]);

    /** Courses that were saved earlier but are no longer valid (unpublished, deleted, slot gone). */
    const problemCount = selectedCourses.filter(
        (c) =>
            !c.offering ||
            !isPublished(c.offering) ||
            c.slotIds.some((id) => !c.offering!.slots.some((s) => s.id === id)),
    ).length;

    /* ---------------------------- actions ---------------------------- */

    function openModal(template?: ScheduleTemplate) {
        setFormError(null);
        setEditing(template ?? null);
        setDraft(
            template
                ? {
                      term: termIdOf(template.term),
                      major: template.major,
                      semester: template.semester,
                      studyGroup: template.studyGroup,
                      allocatedSlots: template.allocatedSlots.map((s) => ({ ...s })),
                  }
                : emptyDraft(),
        );
        setOpened(true);
    }

    /** Term / major / semester / group decide which courses are valid, so changing them clears the courses. */
    function changeIdentity(patch: Partial<Draft>) {
        setDraft((d) => ({ ...d, ...patch, allocatedSlots: [] }));
    }

    /** Adding a course adds ALL of its lecture/tutorial/lab slots that belong to the selected study group. */
    function addCourse(offeringId: string | null) {
        if (!offeringId) return;
        const offering = offeringById.get(offeringId);
        if (!offering) return;
        const selected = offering.groups.flatMap((group) =>
            group.tutorials
                .filter((tutorial) => String(tutorial.tutorialNumber) === draft.studyGroup)
                .flatMap((tutorial) => [
                    ...group.lectureSlots,
                    ...tutorial.tutorialSlots,
                    ...tutorial.labSlots,
                ]),
        );
        const newSlots = selected.map((s) => ({ offeringId: offering._id, slotId: s.id }));
        setDraft((d) => ({ ...d, allocatedSlots: [...d.allocatedSlots, ...newSlots] }));
    }

    function removeCourse(offeringId: string) {
        setDraft((d) => ({
            ...d,
            allocatedSlots: d.allocatedSlots.filter((s) => s.offeringId !== offeringId),
        }));
    }

    async function handleSubmit() {
        if (!editing) {
            if (!draft.term || !draft.major || !draft.studyGroup.trim()) {
                setFormError("Term, major and study group are required");
                return;
            }
            if (semesterNum === null || semesterNum < 1 || semesterNum > 10) {
                setFormError("Semester must be a whole number between 1 and 10");
                return;
            }
        }
        if (draft.allocatedSlots.length === 0) {
            setFormError("Add at least one course to the template");
            return;
        }
        setSaving(true);
        setFormError(null);
        try {
            if (editing) {
                // Req 29: only the slots can change; term/major/semester/group identify the template
                await updateScheduleTemplate(editing._id, { allocatedSlots: draft.allocatedSlots });
                setSuccess("Template updated");
            } else {
                const request: ScheduleTemplateRequest = {
                    ...draft,
                    semester: semesterNum as number,
                };
                await createScheduleTemplate(request);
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
        if (!assignTemplate || !selectedStudentId) return;
        setAssignSaving(true);
        setAssignError(null);
        try {
            const res = await assignStudentToTemplate({
                studentId: selectedStudentId,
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

    async function handlePublishToggle(template: ScheduleTemplate, isPublished: boolean) {
        setPublishError(null);
        setPublishingTemplateId(template._id);
        try {
            await setScheduleTemplatePublished(template._id, isPublished);
            setSuccess(isPublished ? "Template published" : "Template unpublished");
            await refresh();
        } catch (err) {
            setPublishError(errorMessage(err, "Unable to update template publication status"));
        } finally {
            setPublishingTemplateId(null);
        }
    }

    /* ----------------------------- render ----------------------------- */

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
                <Box className="coordinator-surface" bg="white" p={24} style={{ borderRadius: 24, flex: 1, display: "flex" }}>
                    <Center style={{ flex: 1 }}>
                        <Loader color="brand" />
                    </Center>
                </Box>
            </Stack>
        );
    }

    const visible = templates.filter(
        (t) =>
            (!termFilter || termIdOf(t.term) === termFilter) &&
            (!majorFilter || t.major === majorFilter),
    );

    const courseCount = (t: ScheduleTemplate) =>
        new Set(t.allocatedSlots.map((s) => s.offeringId)).size;

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            {header}

            <Box
                className="coordinator-surface"
                bg="white"
                p={24}
                style={{ borderRadius: 24, flex: 1, display: "flex", flexDirection: "column" }}
            >
                <Stack gap={16} style={{ flex: 1 }}>
                    {success && (
                        <Alert color="green" withCloseButton onClose={() => setSuccess(null)}>
                            {success}
                        </Alert>
                    )}
                    {publishError && (
                        <Alert color="red" withCloseButton onClose={() => setPublishError(null)}>
                            {publishError}
                        </Alert>
                    )}

                    <Group justify="space-between" align="flex-end">
                        <Group gap={12}>
                            <Select
                                label="Term"
                                placeholder="All terms"
                                clearable
                                w={200}
                                data={termOptions}
                                value={termFilter}
                                onChange={setTermFilter}
                            />
                            <Select
                                label="Major"
                                placeholder="All majors"
                                clearable
                                w={140}
                                data={MAJORS}
                                value={majorFilter}
                                onChange={setMajorFilter}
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
                        <Table.ScrollContainer minWidth={760}>
                            <Table verticalSpacing="sm" highlightOnHover>
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Template</Table.Th>
                                        <Table.Th>Details</Table.Th>
                                        <Table.Th>Content</Table.Th>
                                        <Table.Th>Publication</Table.Th>
                                        <Table.Th>Actions</Table.Th>
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {visible.map((t) => (
                                        <Table.Tr key={t._id}>
                                            <Table.Td>
                                                <Text fz={14} fw={500}>
                                                    {t.major} – {t.studyGroup}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td>
                                                <Text fz={13}>Semester {t.semester}</Text>
                                                <Text fz={12} c="dimmed">
                                                    {termNameOf(t.term)}
                                                </Text>
                                            </Table.Td>
                                            <Table.Td>
                                                <Group gap={6}>
                                                    <Badge variant="light">
                                                        {courseCount(t)} courses
                                                    </Badge>
                                                    <Badge variant="light" color="gray">
                                                        {t.allocatedSlots.length} slots
                                                    </Badge>
                                                </Group>
                                            </Table.Td>
                                            <Table.Td>
                                                <Stack gap={4}>
                                                    <Badge
                                                        color={t.isPublished ? "green" : "gray"}
                                                        variant="light"
                                                        w="fit-content"
                                                    >
                                                        {t.isPublished
                                                            ? "Published"
                                                            : "Unpublished"}
                                                    </Badge>
                                                    <Switch
                                                        size="sm"
                                                        aria-label={`${t.isPublished ? "Unpublish" : "Publish"} ${t.major} ${t.studyGroup} template`}
                                                        checked={t.isPublished}
                                                        disabled={publishingTemplateId === t._id}
                                                        onChange={(event) =>
                                                            void handlePublishToggle(
                                                                t,
                                                                event.currentTarget.checked,
                                                            )
                                                        }
                                                    />
                                                </Stack>
                                            </Table.Td>
                                            <Table.Td>
                                                <Group gap={4}>
                                                    <Tooltip label="Edit courses">
                                                        <ActionIcon
                                                            variant="subtle"
                                                            onClick={() => openModal(t)}
                                                        >
                                                            <IconEdit size={16} />
                                                        </ActionIcon>
                                                    </Tooltip>
                                                    <Tooltip label="Assign a student">
                                                        <ActionIcon
                                                            variant="subtle"
                                                            color="blue"
                                                            disabled={!t.isPublished}
                                                            onClick={() => {
                                                                setSelectedStudentId(null);
                                                                setAssignableStudents([]);
                                                                setAssignError(null);
                                                                setAssignTemplate(t);
                                                            }}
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
                opened={opened}
                onClose={() => setOpened(false)}
                radius={24}
                centered
                size="xl"
                title={editing ? `Edit ${editing.major} – ${editing.studyGroup}` : "Add template"}
            >
                <Stack gap={12}>
                    {editing && (
                        <Text fz={12} c="dimmed">
                            Term, major, semester and study group identify this template and can't
                            be changed. You can add or remove courses below.
                        </Text>
                    )}

                    <Group grow align="flex-start">
                        <Select
                            label="Academic term"
                            placeholder="Pick one"
                            data={termOptions}
                            value={draft.term || null}
                            disabled={!!editing}
                            onChange={(val) => changeIdentity({ term: val ?? "", studyGroup: "" })}
                        />
                        <Select
                            label="Major"
                            placeholder="Pick one"
                            data={MAJORS}
                            value={draft.major || null}
                            disabled={!!editing}
                            onChange={(val) => changeIdentity({ major: val ?? "" })}
                        />
                    </Group>
                    <Group grow align="flex-start">
                        <NumberInput
                            label="Semester"
                            min={1}
                            max={10}
                            clampBehavior="none"
                            allowDecimal={false}
                            value={draft.semester}
                            disabled={!!editing}
                            onChange={(value) => changeIdentity({ semester: value })}
                        />
                        <Select
                            label="Study group"
                            placeholder={draft.term ? "Pick a group" : "Pick a term first"}
                            data={groupOptions}
                            value={draft.studyGroup || null}
                            disabled={!!editing || !draft.term}
                            nothingFoundMessage="No groups found in this term"
                            onChange={(val) => changeIdentity({ studyGroup: val ?? "" })}
                        />
                    </Group>

                    <Text fw={600} mt={8}>
                        Courses ({selectedCourses.length}) · {draft.allocatedSlots.length} slots
                    </Text>

                    <Select
                        searchable
                        label="Add a course"
                        placeholder={
                            formReady
                                ? "Search by course name or code"
                                : "Fill in the fields above first"
                        }
                        nothingFoundMessage="No matching course"
                        disabled={!formReady}
                        data={eligibleOfferings.map((o) => ({
                            value: o._id,
                            label: courseLabel(o),
                        }))}
                        value={null}
                        onChange={addCourse}
                        description={
                            formReady
                                ? `Published ${draft.major} courses for semester ${semesterNum}${season ? `, ${season}` : ""}, with slots for ${draft.studyGroup}. Adding a course adds its lecture, tutorial and lab for that group.`
                                : undefined
                        }
                    />
                    {formReady && eligibleOfferings.length === 0 && (
                        <Text fz={12} c="dimmed">
                            No more courses to add: none are published for this term, major,
                            semester and group (or they were all added already).
                        </Text>
                    )}

                    <ScrollArea.Autosize mah={360}>
                        <Stack gap={10}>
                            {selectedCourses.map(({ offeringId, slotIds, offering }) => {
                                const course = offering ? courseOf(offering) : null;
                                const hasConflict = slotIds.some((id) => conflictSlotIds.has(id));
                                const unpublished = !!offering && !isPublished(offering);
                                return (
                                    <Paper
                                        key={offeringId}
                                        withBorder
                                        radius="lg"
                                        p={12}
                                        style={
                                            hasConflict
                                                ? { borderColor: "var(--mantine-color-red-5)" }
                                                : undefined
                                        }
                                    >
                                        <Group
                                            justify="space-between"
                                            wrap="nowrap"
                                            align="flex-start"
                                        >
                                            <Box>
                                                <Group gap={8}>
                                                    <Text fw={600} fz={14}>
                                                        {offering
                                                            ? courseLabel(offering)
                                                            : "Offering no longer exists"}
                                                    </Text>
                                                    {unpublished && (
                                                        <Badge color="red" variant="light">
                                                            Unpublished
                                                        </Badge>
                                                    )}
                                                </Group>
                                                {course && (
                                                    <Text fz={12} c="dimmed">
                                                        {course.creditHours} credit hours ·{" "}
                                                        {course.courseType}
                                                    </Text>
                                                )}
                                            </Box>
                                            <ActionIcon
                                                color="red"
                                                variant="subtle"
                                                aria-label="Remove course"
                                                onClick={() => removeCourse(offeringId)}
                                            >
                                                <IconTrash size={16} />
                                            </ActionIcon>
                                        </Group>

                                        <Stack gap={2} mt={8}>
                                            {slotIds.map((id) => {
                                                const slot = offering?.slots.find(
                                                    (s) => s.id === id,
                                                );
                                                return (
                                                    <Text
                                                        key={id}
                                                        fz={12}
                                                        c={
                                                            !slot || conflictSlotIds.has(id)
                                                                ? "red"
                                                                : "dimmed"
                                                        }
                                                    >
                                                        {slot
                                                            ? slotText(slot)
                                                            : "This slot no longer exists"}
                                                    </Text>
                                                );
                                            })}
                                        </Stack>

                                        {hasConflict && (
                                            <Group gap={6} mt={6}>
                                                <IconAlertTriangle
                                                    size={14}
                                                    color="var(--mantine-color-red-6)"
                                                />
                                                <Text fz={12} c="red">
                                                    Overlaps another slot on the same day
                                                </Text>
                                            </Group>
                                        )}
                                    </Paper>
                                );
                            })}
                        </Stack>
                    </ScrollArea.Autosize>

                    {problemCount > 0 && (
                        <Alert color="orange">
                            {problemCount} course(s) are unpublished or no longer exist. Remove them
                            to save.
                        </Alert>
                    )}
                    {formError && (
                        <Alert color="red" style={{ whiteSpace: "pre-line" }}>
                            {formError}
                        </Alert>
                    )}

                    <Group justify="flex-end" mt={8}>
                        <Button variant="subtle" onClick={() => setOpened(false)}>
                            Cancel
                        </Button>
                        <Button
                            loading={saving}
                            disabled={conflictSlotIds.size > 0 || problemCount > 0}
                            onClick={() => void handleSubmit()}
                        >
                            {editing ? "Save changes" : "Create template"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            {/* ---------- Assign ---------- */}
            <Modal
                opened={!!assignTemplate}
                onClose={() => setAssignTemplate(null)}
                radius={24}
                centered
                title="Assign student to template"
            >
                <Stack gap={12}>
                    {assignTemplate && (
                        <Text fz={13} c="dimmed">
                            {assignTemplate.major} – {assignTemplate.studyGroup} · Semester{" "}
                            {assignTemplate.semester} · {termNameOf(assignTemplate.term)}
                        </Text>
                    )}
                    <Select
                        label="Student"
                        placeholder={
                            loadingAssignableStudents
                                ? "Loading students..."
                                : "Search by student name"
                        }
                        description={
                            assignTemplate
                                ? `Active Normal Students in ${assignTemplate.major}, semester ${assignTemplate.semester}`
                                : undefined
                        }
                        data={assignableStudents.map((student) => ({
                            value: student.studentId,
                            label: `${student.fullName} · ${student.studentId}`,
                        }))}
                        value={selectedStudentId}
                        onChange={setSelectedStudentId}
                        searchable
                        nothingFoundMessage="No matching students"
                        disabled={loadingAssignableStudents || assignableStudents.length === 0}
                        data-autofocus
                    />

                    {assignError && (
                        <Alert color="red" style={{ whiteSpace: "pre-line" }}>
                            {assignError}
                        </Alert>
                    )}

                    <Group justify="flex-end" mt={8}>
                        <Button variant="subtle" onClick={() => setAssignTemplate(null)}>
                            Cancel
                        </Button>
                        <Button
                            loading={assignSaving}
                            disabled={!selectedStudentId || loadingAssignableStudents}
                            onClick={() => void handleAssign()}
                        >
                            Assign student
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
