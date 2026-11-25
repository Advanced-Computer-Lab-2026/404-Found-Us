import { useMemo, useState } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    Flex,
    Group,
    Modal,
    Paper,
    ScrollArea,
    Select,
    SimpleGrid,
    Stack,
    Text,
} from "@mantine/core";
import { IconCalendarPlus, IconTrash } from "@tabler/icons-react";
import {
    createScheduleTemplate,
    termIdOf,
    updateScheduleTemplate,
    type AllocatedSlot,
    type CreditRequirements,
    type ScheduleTemplate,
} from "../../api/scheduleTemplates.ts";
import type { CourseOfferingWithCourse } from "../../api/offerings.ts";
import type { Term } from "../../api/terms.ts";
import { errorMessage } from "../../utils/errors.ts";
import { showSuccess } from "../../utils/feedback.ts";
import { isOfferingEligible, MAJOR_OPTIONS, majorLabel } from "../../utils/majors.ts";
import { EmptyState } from "../ui/PageStates.tsx";
import { CreditHours } from "./CreditHours.tsx";
import { TemplateTimetable } from "./TemplateTimetable.tsx";
import {
    courseLabel,
    describeTemplate,
    plural,
    requiredCreditHours,
    slotText,
    templateName,
    type OfferingsById,
} from "./templateDetails.ts";

const SEMESTERS = Array.from({ length: 10 }, (_, index) => String(index + 1));

interface Draft {
    term: string;
    major: string;
    semester: number | null;
    studyGroup: string;
    allocatedSlots: AllocatedSlot[];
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

/** Req 28 and 29: creating a template, or changing the courses of an existing one. */
export function TemplateEditorModal({
    template,
    terms,
    offerings,
    offeringById,
    requirements,
    onClose,
    onSaved,
}: {
    /** The template to edit; null creates one. */
    template: ScheduleTemplate | null;
    terms: Term[];
    offerings: CourseOfferingWithCourse[];
    offeringById: OfferingsById;
    requirements: CreditRequirements;
    onClose: () => void;
    onSaved: () => Promise<void>;
}) {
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
                  term: terms.find((term) => term.isActive)?._id ?? "",
                  major: "",
                  semester: null,
                  studyGroup: "",
                  allocatedSlots: [],
              },
    );
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    const { term, major, semester, studyGroup, allocatedSlots } = draft;
    const groupsReady = Boolean(term && major && semester !== null);
    const formReady = groupsReady && Boolean(studyGroup);
    const season = terms.find((item) => item._id === term)?.season;

    /** Published offerings of the chosen term that are open to the chosen major and semester. */
    const termOfferings = useMemo(
        () =>
            semester === null
                ? []
                : offerings.filter(
                      (offering) =>
                          offering.isPublished &&
                          offering.term === term &&
                          isOfferingEligible(offering.eligibleGroups, major, semester),
                  ),
        [offerings, term, major, semester],
    );

    const groupOptions = useMemo(() => {
        const groups = new Set(
            termOfferings.flatMap((offering) =>
                offering.groups.flatMap((group) =>
                    group.tutorials.map((tutorial) => String(tutorial.tutorialNumber)),
                ),
            ),
        );
        if (studyGroup) groups.add(studyGroup);
        return [...groups].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }, [termOfferings, studyGroup]);

    const available = useMemo(() => {
        const added = new Set(allocatedSlots.map((slot) => slot.offeringId));
        return termOfferings.filter(
            (offering) =>
                !added.has(offering._id) &&
                (!season ||
                    !offering.course?.offeringSeason ||
                    offering.course.offeringSeason === season) &&
                slotsOfGroup(offering, studyGroup).length > 0,
        );
    }, [termOfferings, allocatedSlots, season, studyGroup]);

    const details = useMemo(
        () => describeTemplate(allocatedSlots, { major, semester }, offeringById),
        [allocatedSlots, major, semester, offeringById],
    );
    const required = requiredCreditHours(details, semester, requirements);

    /** These decide which courses are valid, so changing one clears the courses. */
    function changeIdentity(patch: Partial<Draft>) {
        setDraft((current) => ({ ...current, ...patch, allocatedSlots: [] }));
    }

    function addCourses(added: CourseOfferingWithCourse[]) {
        setFormError(null);
        setDraft((current) => ({
            ...current,
            allocatedSlots: [
                ...current.allocatedSlots,
                ...added.flatMap((offering) => slotsOfGroup(offering, current.studyGroup)),
            ],
        }));
    }

    function removeCourse(offeringId: string) {
        setDraft((current) => ({
            ...current,
            allocatedSlots: current.allocatedSlots.filter((slot) => slot.offeringId !== offeringId),
        }));
    }

    async function save() {
        if (semester === null || !formReady) return;
        setSaving(true);
        setFormError(null);
        try {
            if (template) {
                // Req 29: only the slots can change; the rest identifies the template.
                await updateScheduleTemplate(template._id, { allocatedSlots });
                showSuccess("Template updated");
            } else {
                await createScheduleTemplate({ term, major, semester, studyGroup, allocatedSlots });
                showSuccess("Template created", "Publish it to assign students.");
            }
            await onSaved();
            onClose();
        } catch (err) {
            setFormError(errorMessage(err, "Something went wrong"));
            setSaving(false);
        }
    }

    const students = template?.assignedStudentCount ?? 0;
    const hasConflict = details.conflictSlotIds.size > 0;

    /** Why the template cannot be saved yet, next to the button it disables. */
    let blocker: string | null = null;
    if (!formReady) blocker = "Choose a term, major, semester and study group";
    else if (allocatedSlots.length === 0) blocker = "Add at least one course";
    else if (details.problemCount > 0) blocker = "Remove the courses marked in red";
    else if (hasConflict) blocker = "Resolve the overlapping sessions";

    return (
        <Modal
            opened
            onClose={saving ? () => undefined : onClose}
            closeOnClickOutside={false}
            size="min(1320px, 97vw)"
            title={template ? `Edit ${templateName(template)}` : "Add template"}
        >
            <Stack gap={16}>
                {template ? (
                    <Text fz="sm" c="dimmed">
                        Semester {template.semester} ·{" "}
                        {terms.find((item) => item._id === term)?.name}. Term, major, semester and
                        study group identify a template and can&apos;t be changed.
                    </Text>
                ) : (
                    <SimpleGrid cols={{ base: 1, xs: 2, md: 4 }} spacing={12}>
                        <Select
                            label="Academic term"
                            placeholder="Pick a term"
                            allowDeselect={false}
                            data={terms.map((item) => ({ value: item._id, label: item.name }))}
                            value={term || null}
                            onChange={(value) =>
                                changeIdentity({ term: value ?? "", studyGroup: "" })
                            }
                        />
                        <Select
                            label="Major"
                            placeholder="Pick a major"
                            allowDeselect={false}
                            data={MAJOR_OPTIONS}
                            value={major || null}
                            onChange={(value) =>
                                changeIdentity({ major: value ?? "", studyGroup: "" })
                            }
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
                        />
                    </SimpleGrid>
                )}

                {students > 0 && (
                    <Alert color="orange">
                        {plural(students, "student")} in this group will see your changes in their
                        schedule as soon as you save.
                    </Alert>
                )}

                <Flex gap={20} direction={{ base: "column", md: "row" }} align="stretch">
                    <Stack gap={14} w={{ base: "100%", md: 360 }} style={{ flexShrink: 0 }}>
                        <CreditHours
                            total={details.creditHours}
                            required={required}
                            isBachelor={details.isBachelor}
                        />
                        <Group gap={8} align="flex-end" wrap="nowrap">
                            <Select
                                label="Add a course"
                                searchable
                                flex={1}
                                placeholder={
                                    formReady
                                        ? "Search by name or code"
                                        : "Choose the group above first"
                                }
                                nothingFoundMessage="No matching course"
                                disabled={!formReady || available.length === 0}
                                data={available.map((offering) => ({
                                    value: offering._id,
                                    label: courseLabel(offering),
                                }))}
                                value={null}
                                onChange={(value) => {
                                    const offering = value ? offeringById.get(value) : undefined;
                                    if (offering) addCourses([offering]);
                                }}
                            />
                            {formReady && available.length > 1 && (
                                <Button variant="light" onClick={() => addCourses(available)}>
                                    Add all {available.length}
                                </Button>
                            )}
                        </Group>
                        <Text fz="xs" c="dimmed">
                            {!formReady
                                ? "Only published offerings open to the chosen major and semester are listed."
                                : available.length > 0
                                  ? "Adding a course adds its lecture, tutorial and lab for this group."
                                  : details.courses.length > 0
                                    ? "No other published courses are available for this group."
                                    : `No published offerings are open to ${majorLabel(major)} semester ${semester} in this term.`}
                        </Text>

                        <ScrollArea.Autosize mah={400} type="auto" offsetScrollbars>
                            <Stack gap={8}>
                                {details.courses.map(({ offeringId, offering, slots, problem }) => {
                                    const clashes = slots.some((slot) =>
                                        details.conflictSlotIds.has(slot.id),
                                    );
                                    return (
                                        <Paper
                                            key={offeringId}
                                            withBorder
                                            radius="md"
                                            p={12}
                                            style={
                                                problem || clashes
                                                    ? {
                                                          borderColor: "var(--mantine-color-red-5)",
                                                      }
                                                    : undefined
                                            }
                                        >
                                            <Group
                                                justify="space-between"
                                                align="flex-start"
                                                wrap="nowrap"
                                                gap={8}
                                            >
                                                <Box miw={0}>
                                                    <Text fw={600} fz="sm">
                                                        {offering
                                                            ? courseLabel(offering)
                                                            : "Removed offering"}
                                                    </Text>
                                                    <Text fz="xs" c="dimmed">
                                                        {offering?.course?.creditHours ?? 0} credit
                                                        hours
                                                        {offering?.course?.courseType &&
                                                            ` · ${offering.course.courseType}`}
                                                    </Text>
                                                </Box>
                                                <ActionIcon
                                                    color="red"
                                                    variant="subtle"
                                                    aria-label={`Remove ${offering?.course?.courseCode ?? "course"}`}
                                                    onClick={() => removeCourse(offeringId)}
                                                >
                                                    <IconTrash size={16} />
                                                </ActionIcon>
                                            </Group>
                                            {(problem || clashes) && (
                                                <Group gap={6} mt={4}>
                                                    {problem && (
                                                        <Badge color="red" variant="light">
                                                            {problem}
                                                        </Badge>
                                                    )}
                                                    {clashes && (
                                                        <Badge color="red" variant="light">
                                                            Overlaps
                                                        </Badge>
                                                    )}
                                                </Group>
                                            )}
                                            <Stack gap={2} mt={6}>
                                                {slots.map((slot) => (
                                                    <Text
                                                        key={slot.id}
                                                        fz="xs"
                                                        c={
                                                            details.conflictSlotIds.has(slot.id)
                                                                ? "red"
                                                                : "dimmed"
                                                        }
                                                    >
                                                        {slotText(slot)}
                                                    </Text>
                                                ))}
                                            </Stack>
                                        </Paper>
                                    );
                                })}
                            </Stack>
                        </ScrollArea.Autosize>
                    </Stack>

                    <Box flex={1} miw={0}>
                        {details.meetings.length > 0 ? (
                            <TemplateTimetable details={details} />
                        ) : (
                            <EmptyState
                                framed
                                icon={<IconCalendarPlus size={24} />}
                                title="The timetable appears here"
                                text="Choose a group and add courses to see the week your students will have."
                            />
                        )}
                    </Box>
                </Flex>

                {formError && (
                    <Alert color="red" style={{ whiteSpace: "pre-line" }}>
                        {formError}
                    </Alert>
                )}

                {/* Stays in sight while a long template scrolls behind it. */}
                <Group
                    justify="flex-end"
                    gap={12}
                    py={12}
                    mb={-16}
                    style={{
                        position: "sticky",
                        bottom: 0,
                        zIndex: 1,
                        background: "var(--mantine-color-body)",
                        borderTop: "1px solid var(--mantine-color-gray-2)",
                    }}
                >
                    {blocker && (
                        <Text fz="xs" c="dimmed">
                            {blocker}
                        </Text>
                    )}
                    <Button variant="subtle" disabled={saving} onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        loading={saving}
                        disabled={blocker !== null}
                        onClick={() => void save()}
                    >
                        {template ? "Save changes" : "Create template"}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
