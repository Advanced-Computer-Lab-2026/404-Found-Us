import { useMemo, useRef, useState } from "react";
import {
    Alert,
    Box,
    Button,
    Checkbox,
    Group,
    Modal,
    Select,
    SimpleGrid,
    Stack,
    Text,
} from "@mantine/core";
import { IconCalendarEvent } from "@tabler/icons-react";
import {
    createScheduleTemplate,
    termIdOf,
    setScheduleTemplatePublished,
    updateScheduleTemplate,
    type AllocatedSlot,
    type ScheduleTemplate,
} from "../../api/scheduleTemplates.ts";
import type { CourseOfferingWithCourse } from "../../api/offerings.ts";
import type { Term } from "../../api/terms.ts";
import { errorMessage } from "../../utils/errors.ts";
import { showSuccess } from "../../utils/feedback.ts";
import { isOfferingEligible, MAJOR_OPTIONS } from "../../utils/majors.ts";
import { UnsavedChangesGuard } from "../ui/UnsavedChangesGuard.tsx";
import { TemplateTimetable } from "./TemplateTimetable.tsx";
import "./templateEditor.css";
import {
    courseLabel,
    describeTemplate,
    overlaps,
    plural,
    slotText,
    templateName,
    type OfferingsById,
    type TemplateCourse,
} from "./templateDetails.ts";

const SEMESTERS = Array.from({ length: 10 }, (_, index) => String(index + 1));

interface Draft {
    term: string;
    major: string;
    semester: number | null;
    studyGroup: string;
    allocatedSlots: AllocatedSlot[];
}

/** A course that can be chosen, with the chosen courses it overlaps. */
interface CourseRow extends TemplateCourse {
    selected: boolean;
    clashes: string[];
}

/** The lecture, tutorial and lab slots of an offering that a study group attends. */
function slotsOfGroup(offering: CourseOfferingWithCourse, studyGroup: string): AllocatedSlot[] {
    return offering.groups.flatMap((group) =>
        group.tutorials
            .filter((tutorial) => String(tutorial.tutorialNumber) === studyGroup)
            .flatMap((tutorial) =>
                [...group.lectureSlots, ...tutorial.tutorialSlots, ...tutorial.labSlots].map(
                    (slot) => ({ offeringId: offering._id, slotId: slot.id }),
                ),
            ),
    );
}

/** Req 28 and 29: the form that creates a template or changes the courses of one. */
export function TemplateEditor({
    template,
    terms,
    offerings,
    offeringById,
    saving,
    setSaving,
    onCancel,
    onSaved,
    existing = [],
}: {
    /** The template to edit; null creates one. */
    template: ScheduleTemplate | null;
    /**
     * Every template there is, so a new one cannot repeat one: a term, major, semester
     * and study group that already have a template are shown before saving.
     */
    existing?: ScheduleTemplate[];
    terms: Term[];
    offerings: CourseOfferingWithCourse[];
    offeringById: OfferingsById;
    /** Kept by the parent, which must stay open meanwhile. */
    saving: boolean;
    setSaving: (saving: boolean) => void;
    onCancel: () => void;
    /** Called once saved; the parent leaves the form. */
    onSaved: () => Promise<void> | void;
}) {
    const activeTerm = terms.find((item) => item.isActive)?._id ?? "";
    const [draft, setDraft] = useState<Draft>(() =>
        template
            ? {
                  term: termIdOf(template.term),
                  major: template.major,
                  semester: template.semester,
                  studyGroup: template.studyGroup,
                  allocatedSlots: template.allocatedSlots.map(({ offeringId, slotId }) => ({
                      offeringId,
                      slotId,
                  })),
              }
            : {
                  term: activeTerm,
                  major: "",
                  semester: null,
                  studyGroup: "",
                  allocatedSlots: [],
              },
    );
    const [formError, setFormError] = useState<string | null>(null);
    const [previewing, setPreviewing] = useState(false);
    const saved = useRef(false);

    const { term, major, semester, studyGroup, allocatedSlots } = draft;
    const groupsReady = Boolean(term && major && semester !== null);
    const formReady = groupsReady && Boolean(studyGroup);

    /** The term's published offerings, for as much of the group as is chosen so far. */
    const termOfferings = useMemo(() => {
        const season = terms.find((item) => item._id === term)?.season;
        return offerings
            .filter(
                (offering) =>
                    offering.isPublished &&
                    offering.term === term &&
                    (!season ||
                        !offering.course?.offeringSeason ||
                        offering.course.offeringSeason === season) &&
                    offering.eligibleGroups.some(([groupMajor, groupSemester]) =>
                        isOfferingEligible(
                            [[groupMajor, groupSemester]],
                            major || groupMajor,
                            semester ?? Number(groupSemester),
                        ),
                    ),
            )
            .sort((a, b) => courseLabel(a).localeCompare(courseLabel(b)));
    }, [offerings, terms, term, major, semester]);

    const groupOptions = useMemo(() => {
        const groups = new Set(
            termOfferings.flatMap((offering) =>
                offering.groups.flatMap((group) =>
                    group.tutorials.map((tutorial) => String(tutorial.tutorialNumber)),
                ),
            ),
        );
        if (studyGroup) groups.add(studyGroup);
        // A new template cannot use a group that already has one for this term, major and
        // semester.
        const taken = new Set(
            template
                ? []
                : existing
                      .filter(
                          (other) =>
                              termIdOf(other.term) === term &&
                              other.major === major &&
                              other.semester === semester,
                      )
                      .map((other) => other.studyGroup),
        );
        // Only the groups still without a template are offered. A taken group stays only
        // while it is the one picked, so the message under the field can say why.
        return [...groups]
            .filter((group) => !taken.has(group) || group === studyGroup)
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }, [termOfferings, studyGroup, existing, template, term, major, semester]);

    /** A new template that would repeat an existing one (also checked by the server). */
    const duplicate =
        !template &&
        Boolean(studyGroup) &&
        existing.some(
            (other) =>
                termIdOf(other.term) === term &&
                other.major === major &&
                other.semester === semester &&
                other.studyGroup === studyGroup,
        );

    const details = useMemo(
        () => describeTemplate(allocatedSlots, { major, semester }, offeringById),
        [allocatedSlots, major, semester, offeringById],
    );

    /** The courses to choose from, after any chosen one that is no longer among them. */
    const rows = useMemo((): CourseRow[] => {
        const chosen = new Map(details.courses.map((course) => [course.offeringId, course]));
        const listed = termOfferings.filter(
            (offering) =>
                !studyGroup ||
                chosen.has(offering._id) ||
                slotsOfGroup(offering, studyGroup).length > 0,
        );
        const listedIds = new Set(listed.map((offering) => offering._id));
        const courses: TemplateCourse[] = [
            ...details.courses.filter((course) => !listedIds.has(course.offeringId)),
            ...listed.map((offering) => {
                const own = new Set(slotsOfGroup(offering, studyGroup).map(({ slotId }) => slotId));
                return (
                    chosen.get(offering._id) ?? {
                        offeringId: offering._id,
                        offering,
                        slots: offering.slots.filter((slot) => own.has(slot.id)),
                        problem: null,
                    }
                );
            }),
        ];
        return courses.map((course) => {
            const clashes = details.courses
                .filter(
                    (other) =>
                        other.offeringId !== course.offeringId &&
                        other.slots.some((a) => course.slots.some((b) => overlaps(a, b))),
                )
                .map(({ offering }) => offering?.course?.courseCode ?? "another course");
            return { ...course, clashes, selected: chosen.has(course.offeringId) };
        });
    }, [termOfferings, details, studyGroup]);

    const unselected = rows.filter((row) => !row.selected);

    /** These decide which courses are valid, so changing one clears the courses. */
    function changeIdentity(patch: Partial<Draft>) {
        setFormError(null);
        setDraft((current) => ({ ...current, ...patch, allocatedSlots: [] }));
    }

    function addCourses(added: CourseRow[]) {
        setFormError(null);
        setDraft((current) => ({
            ...current,
            allocatedSlots: [
                ...current.allocatedSlots,
                ...added.flatMap(({ offering }) =>
                    offering ? slotsOfGroup(offering, current.studyGroup) : [],
                ),
            ],
        }));
    }

    function removeCourse(offeringId: string) {
        setFormError(null);
        setDraft((current) => ({
            ...current,
            allocatedSlots: current.allocatedSlots.filter((slot) => slot.offeringId !== offeringId),
        }));
    }

    /**
     * A published template must have its semester's credit hours; the server refuses an
     * edit that leaves it short. Unpublished, it may be saved and published again later.
     */
    const [belowMinimum, setBelowMinimum] = useState<string | null>(null);

    async function unpublishAndSave() {
        if (!template) return;
        setSaving(true);
        setFormError(null);
        try {
            await setScheduleTemplatePublished(template._id, false);
            await updateScheduleTemplate(template._id, { allocatedSlots });
            showSuccess(
                "Template unpublished and saved",
                "Publish it again once it has the semester's credit hours.",
            );
            setBelowMinimum(null);
            saved.current = true;
            await onSaved();
        } catch (err) {
            setFormError(errorMessage(err, "Something went wrong"));
            setSaving(false);
        }
    }

    async function save() {
        if (semester === null || !formReady) return;
        setSaving(true);
        setFormError(null);
        setBelowMinimum(null);
        try {
            if (template) {
                // Req 29: only the slots can change; the rest identifies the template.
                await updateScheduleTemplate(template._id, { allocatedSlots });
                showSuccess("Template updated");
            } else {
                await createScheduleTemplate({ term, major, semester, studyGroup, allocatedSlots });
                showSuccess("Template created", "Publish it to assign students.");
            }
            saved.current = true;
            await onSaved();
        } catch (err) {
            const message = errorMessage(err, "Something went wrong");
            if (template?.isPublished && /credit hours less than required/i.test(message)) {
                setBelowMinimum(message);
            } else {
                setFormError(message);
            }
            setSaving(false);
        }
    }

    const students = template?.assignedStudentCount ?? 0;

    /** Why the template cannot be saved yet, next to the button it disables. */
    let blocker: string | null = null;
    if (duplicate) blocker = "This group already has a template";
    else if (details.problemCount > 0) blocker = "Remove the courses marked in red";
    else if (details.conflictSlotIds.size > 0) blocker = "Resolve the overlapping courses";

    return (
        <div className="template-editor">
            {!template && (
                <UnsavedChangesGuard
                    when={term !== activeTerm || Boolean(major) || semester !== null}
                    allow={saved}
                    what="template"
                />
            )}

            {template ? (
                <Text fz="sm" c="dimmed">
                    Semester {semester} · {terms.find((item) => item._id === term)?.name}
                </Text>
            ) : (
                <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing={12}>
                    <Select
                        label="Academic term"
                        placeholder="Pick a term"
                        allowDeselect={false}
                        data={terms.map((item) => ({ value: item._id, label: item.name }))}
                        value={term || null}
                        onChange={(value) => changeIdentity({ term: value ?? "", studyGroup: "" })}
                    />
                    <Select
                        label="Major"
                        placeholder="Pick a major"
                        allowDeselect={false}
                        data={MAJOR_OPTIONS}
                        value={major || null}
                        onChange={(value) => changeIdentity({ major: value ?? "", studyGroup: "" })}
                    />
                    <Select
                        label="Semester"
                        placeholder="Pick a semester"
                        allowDeselect={false}
                        data={SEMESTERS}
                        value={semester === null ? null : String(semester)}
                        onChange={(value) =>
                            changeIdentity({
                                semester: value ? Number(value) : null,
                                studyGroup: "",
                            })
                        }
                    />
                    <Select
                        label="Study group"
                        placeholder={groupsReady ? "Pick a group" : "Pick the others first"}
                        allowDeselect={false}
                        disabled={!groupsReady}
                        data={groupOptions}
                        value={studyGroup || null}
                        nothingFoundMessage="No published offerings for this major and semester"
                        onChange={(value) => changeIdentity({ studyGroup: value ?? "" })}
                        error={
                            duplicate
                                ? "A template with this term, major, semester and study group already exists"
                                : undefined
                        }
                    />
                </SimpleGrid>
            )}

            {students > 0 && (
                <Alert color="orange">
                    {plural(students, "student")} in this group will see your changes in their
                    schedule as soon as you save.
                </Alert>
            )}

            <Group justify="space-between" gap={8} mih={32}>
                <Text fw={600} fz="sm">
                    Courses
                    {details.courses.length > 0 && ` (${details.courses.length} selected)`}
                </Text>
                {formReady && unselected.length > 1 && (
                    <Button
                        size="xs"
                        variant="light"
                        disabled={saving}
                        onClick={() => addCourses(unselected)}
                    >
                        Select all
                    </Button>
                )}
            </Group>

            <div className="template-editor-courses">
                <Stack gap={8} className="template-editor-scroll">
                    {rows.map((row) => {
                        const { offeringId, offering, slots, problem, clashes, selected } = row;
                        const warning =
                            problem ??
                            (clashes.length > 0 ? `Overlaps ${clashes.join(", ")}` : null);
                        return (
                            <Checkbox.Card
                                key={offeringId}
                                checked={selected}
                                disabled={!formReady || saving}
                                radius="md"
                                px={16}
                                py={10}
                                onChange={(checked) =>
                                    checked ? addCourses([row]) : removeCourse(offeringId)
                                }
                                style={
                                    selected && warning
                                        ? { borderColor: "var(--mantine-color-red-5)" }
                                        : undefined
                                }
                            >
                                <Group gap={14} wrap="nowrap">
                                    <Checkbox.Indicator disabled={!formReady} />
                                    <Group flex={1} justify="space-between" gap="2px 16px">
                                        <Box miw={0}>
                                            <Text
                                                fw={600}
                                                fz="sm"
                                                c={formReady ? undefined : "dimmed"}
                                            >
                                                {offering
                                                    ? courseLabel(offering)
                                                    : "Removed offering"}
                                            </Text>
                                            <Text fz="xs" c="dimmed">
                                                {offering?.course?.creditHours ?? 0} credit hours
                                                {offering?.course?.courseType &&
                                                    ` · ${offering.course.courseType}`}
                                            </Text>
                                        </Box>
                                        <Box>
                                            <Text fz="xs" c="dimmed">
                                                {slots.map(slotText).join(" · ")}
                                            </Text>
                                            {warning && (
                                                <Text
                                                    fz="xs"
                                                    fw={600}
                                                    c={selected ? "red" : "orange.9"}
                                                >
                                                    {warning}
                                                </Text>
                                            )}
                                        </Box>
                                    </Group>
                                </Group>
                            </Checkbox.Card>
                        );
                    })}
                    {rows.length === 0 && (
                        <Text fz="sm" c="dimmed" ta="center" py={24}>
                            {term
                                ? "No published courses match these choices."
                                : "Pick a term to see its courses."}
                        </Text>
                    )}
                </Stack>
            </div>

            {/* Too few credit hours to stay published: offer to unpublish it */}
            {belowMinimum && (
                <Alert color="orange" title="Not enough credit hours to stay published">
                    <Text fz="sm">{belowMinimum}</Text>
                    {students > 0 ? (
                        <Text fz="sm" mt={8}>
                            To unpublish it, first reassign its{" "}
                            {plural(students, "student")} to another group.
                        </Text>
                    ) : (
                        <Group gap={8} mt={12}>
                            <Button
                                size="xs"
                                color="orange"
                                loading={saving}
                                onClick={() => void unpublishAndSave()}
                            >
                                Unpublish and save
                            </Button>
                            <Button
                                size="xs"
                                variant="default"
                                disabled={saving}
                                onClick={() => setBelowMinimum(null)}
                            >
                                Keep editing
                            </Button>
                        </Group>
                    )}
                </Alert>
            )}

            {formError && (
                <Alert color="red" style={{ whiteSpace: "pre-line" }}>
                    {formError}
                </Alert>
            )}

            <Group justify="space-between" gap={12}>
                <Button
                    variant="default"
                    leftSection={<IconCalendarEvent size={16} />}
                    disabled={details.meetings.length === 0}
                    onClick={() => setPreviewing(true)}
                >
                    Preview timetable
                </Button>
                <Group gap={12}>
                    {blocker && (
                        <Text fz="xs" c="red">
                            {blocker}
                        </Text>
                    )}
                    <Button variant="subtle" disabled={saving} onClick={onCancel}>
                        Cancel
                    </Button>
                    <Button
                        loading={saving}
                        disabled={!formReady || allocatedSlots.length === 0 || blocker !== null}
                        onClick={() => void save()}
                    >
                        {template ? "Save changes" : "Create template"}
                    </Button>
                </Group>
            </Group>

            <Modal
                opened={previewing}
                onClose={() => setPreviewing(false)}
                size="min(1180px, 96vw)"
                yOffset={24}
                title={`Timetable · ${templateName({ major, studyGroup })}`}
            >
                <TemplateTimetable details={details} />
            </Modal>
        </div>
    );
}
