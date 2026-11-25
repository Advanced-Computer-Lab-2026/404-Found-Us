import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Modal,
    Select,
    Stack,
    Switch,
    Text,
    Tooltip,
} from "@mantine/core";
import { IconCalendarEvent, IconEdit, IconPlus, IconUsers } from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import {
    getCreditRequirements,
    getScheduleTemplates,
    setScheduleTemplatePublished,
    termIdOf,
    termNameOf,
    type CreditRequirements,
    type ScheduleTemplate,
} from "../api/scheduleTemplates.ts";
import { getOfferings, type CourseOfferingWithCourse } from "../api/offerings.ts";
import { listTerms, type Term } from "../api/terms.ts";
import { TemplateEditorModal } from "../components/scheduleTemplates/TemplateEditorModal.tsx";
import { TemplatePreviewModal } from "../components/scheduleTemplates/TemplatePreviewModal.tsx";
import { TemplateStudentsModal } from "../components/scheduleTemplates/TemplateStudentsModal.tsx";
import {
    describeTemplate,
    groupLabel,
    plural,
    requiredCreditHours,
    templateName,
} from "../components/scheduleTemplates/templateDetails.ts";
import { DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { ErrorState, LoadingState } from "../components/ui/PageStates.tsx";
import { StatusBadge } from "../components/ui/StatusBadge.tsx";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { errorMessage } from "../utils/errors.ts";
import { showSuccess } from "../utils/feedback.ts";
import { MAJOR_OPTIONS } from "../utils/majors.ts";

const DEFAULT_FILTERS = {
    search: "",
    term: "",
    major: "",
    semester: "",
    group: "",
    status: "",
};

const COURSES_SHOWN = 3;

type Dialog = { kind: "create" } | { kind: "preview" | "edit" | "students"; templateId: string };

/** Controls inside a row that opens something: using them does not open the row. */
function RowControls({ children }: { children: ReactNode }) {
    return (
        <Box onClick={(event) => event.stopPropagation()} style={{ cursor: "default" }}>
            {children}
        </Box>
    );
}

/** Req 28-30: the Coordinator's standard schedule templates for normal students. */
export function ScheduleTemplatesPage() {
    const [templates, setTemplates] = useState<ScheduleTemplate[] | null>(null);
    const [terms, setTerms] = useState<Term[]>([]);
    const [offerings, setOfferings] = useState<CourseOfferingWithCourse[]>([]);
    const [requirements, setRequirements] = useState<CreditRequirements>({});
    const [error, setError] = useState<string | null>(null);
    const { filters, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);

    const [dialog, setDialog] = useState<Dialog | null>(null);
    const [blockedUnpublish, setBlockedUnpublish] = useState<ScheduleTemplate | null>(null);
    const [publishingId, setPublishingId] = useState<string | null>(null);
    const [publishError, setPublishError] = useState<string | null>(null);

    /** Seats live on the offerings, so they are read again together with the templates. */
    const reload = useCallback(
        () =>
            Promise.all([
                getScheduleTemplates(),
                listTerms(),
                getOfferings({ populateCourse: true }),
                getCreditRequirements(),
            ])
                .then(([nextTemplates, nextTerms, nextOfferings, nextRequirements]) => {
                    setTemplates(nextTemplates);
                    setTerms(nextTerms);
                    setOfferings(nextOfferings);
                    setRequirements(nextRequirements);
                    setError(null);
                })
                .catch((err: unknown) => setError(errorMessage(err, "Something went wrong"))),
        [],
    );

    useEffect(() => {
        void reload();
    }, [reload]);

    const offeringById = useMemo(
        () => new Map(offerings.map((offering) => [offering._id, offering])),
        [offerings],
    );
    const detailsById = useMemo(
        () =>
            new Map(
                (templates ?? []).map((template) => [
                    template._id,
                    describeTemplate(template.allocatedSlots, template, offeringById),
                ]),
            ),
        [templates, offeringById],
    );

    async function setPublished(template: ScheduleTemplate, isPublished: boolean) {
        setPublishError(null);
        setPublishingId(template._id);
        try {
            await setScheduleTemplatePublished(template._id, isPublished);
            showSuccess(isPublished ? "Template published" : "Template unpublished");
        } catch (err) {
            setPublishError(
                `${templateName(template)}: ${errorMessage(err, "Unable to update template publication status")}`,
            );
        } finally {
            // Also after a failure: students may have been assigned since the list loaded.
            await reload();
            setPublishingId(null);
        }
    }

    function togglePublished(template: ScheduleTemplate, isPublished: boolean) {
        if (!isPublished && template.assignedStudentCount) setBlockedUnpublish(template);
        else void setPublished(template, isPublished);
    }

    const header = (
        <AppHeader
            title="Schedule templates"
            subtitle="Create and manage standard schedule templates for normal students"
        />
    );

    if (error && !templates) {
        return (
            <Stack gap={24}>
                {header}
                <ErrorState message={error} onRetry={() => void reload()} />
            </Stack>
        );
    }

    if (!templates) {
        return (
            <Stack gap={24} style={{ flex: 1 }}>
                {header}
                <LoadingState variant="list" />
            </Stack>
        );
    }

    const search = filters.search.trim().toLowerCase();
    const visible = templates.filter((template) => {
        const courses = detailsById.get(template._id)?.courses ?? [];
        const text = [
            templateName(template),
            `semester ${template.semester}`,
            termNameOf(template.term),
            ...courses.flatMap(({ offering }) => [
                offering?.course?.courseCode ?? "",
                offering?.course?.courseName ?? "",
            ]),
        ]
            .join(" ")
            .toLowerCase();
        return (
            (!search || text.includes(search)) &&
            (!filters.term || termIdOf(template.term) === filters.term) &&
            (!filters.major || template.major === filters.major) &&
            (!filters.semester || String(template.semester) === filters.semester) &&
            (!filters.group || template.studyGroup === filters.group) &&
            (!filters.status || (filters.status === "published") === template.isPublished)
        );
    });

    const groupOptions = [...new Set(templates.map((template) => template.studyGroup))]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        .map((group) => ({ value: group, label: groupLabel(group) }));
    const semesterOptions = [...new Set(templates.map((template) => template.semester))]
        .sort((a, b) => a - b)
        .map((semester) => ({ value: String(semester), label: `Semester ${semester}` }));

    const publishedCount = visible.filter((template) => template.isPublished).length;
    const studentCount = visible.reduce(
        (total, template) => total + (template.assignedStudentCount ?? 0),
        0,
    );

    // Looked up by id, so an open dialog shows the template as last loaded.
    const openTemplate =
        dialog && dialog.kind !== "create"
            ? (templates.find((template) => template._id === dialog.templateId) ?? null)
            : null;
    const openDetails = openTemplate ? detailsById.get(openTemplate._id) : undefined;
    const closeDialog = () => setDialog(null);
    /** Whether the template's students have another group they could be reassigned to. */
    const hasOtherGroup = (template: ScheduleTemplate) =>
        templates.some(
            (other) =>
                other._id !== template._id &&
                other.isPublished &&
                other.major === template.major &&
                other.semester === template.semester,
        );

    return (
        <Stack gap={24} style={{ flex: 1 }}>
            {header}

            <Stack gap={16} style={{ flex: 1 }}>
                {error && <ErrorState message={error} onRetry={() => void reload()} />}
                {publishError && (
                    <Alert color="red" withCloseButton onClose={() => setPublishError(null)}>
                        {publishError}
                    </Alert>
                )}

                <FilterBar
                    search={filters.search}
                    onSearch={(value) => setFilters({ search: value })}
                    searchPlaceholder="Search by group, term or course"
                    filterCount={filterCount}
                    active={active}
                    onClear={clear}
                    summary={`${plural(visible.length, "template")} · ${publishedCount} published · ${plural(studentCount, "student")} assigned`}
                    actions={
                        <Button
                            size="xs"
                            leftSection={<IconPlus size={16} />}
                            onClick={() => setDialog({ kind: "create" })}
                        >
                            Add template
                        </Button>
                    }
                >
                    <Select
                        label="Term"
                        placeholder="All terms"
                        clearable
                        data={terms.map((term) => ({ value: term._id, label: term.name }))}
                        value={filters.term || null}
                        onChange={(term) => setFilters({ term })}
                    />
                    <Select
                        label="Major"
                        placeholder="All majors"
                        clearable
                        data={MAJOR_OPTIONS}
                        value={filters.major || null}
                        onChange={(major) => setFilters({ major })}
                    />
                    <Select
                        label="Semester"
                        placeholder="All semesters"
                        clearable
                        data={semesterOptions}
                        value={filters.semester || null}
                        onChange={(semester) => setFilters({ semester })}
                    />
                    <Select
                        label="Study group"
                        placeholder="All groups"
                        clearable
                        data={groupOptions}
                        value={filters.group || null}
                        onChange={(group) => setFilters({ group })}
                    />
                    <Select
                        label="Publication"
                        placeholder="All"
                        clearable
                        data={[
                            { value: "published", label: "Published" },
                            { value: "unpublished", label: "Unpublished" },
                        ]}
                        value={filters.status || null}
                        onChange={(status) => setFilters({ status })}
                    />
                </FilterBar>

                <DataTable<ScheduleTemplate>
                    rows={visible}
                    rowKey={(template) => template._id}
                    noun="template"
                    pageSize={10}
                    resetKey={appliedKey}
                    minWidth={980}
                    onRowClick={(template) =>
                        setDialog({ kind: "preview", templateId: template._id })
                    }
                    rowLabel={(template) => `Open the timetable of ${templateName(template)}`}
                    empty={
                        active
                            ? {
                                  title: "No templates match these filters",
                                  text: "Clear a filter to see more.",
                              }
                            : {
                                  title: "No templates yet",
                                  text: "Add one to give a study group its timetable.",
                                  icon: <IconCalendarEvent size={24} />,
                              }
                    }
                    columns={[
                        {
                            key: "template",
                            header: "Template",
                            align: "left",
                            render: (template) => (
                                <>
                                    <Text fz="sm" fw={600}>
                                        {templateName(template)}
                                    </Text>
                                    <Text fz="xs" c="dimmed">
                                        Semester {template.semester} · {termNameOf(template.term)}
                                    </Text>
                                </>
                            ),
                        },
                        {
                            key: "courses",
                            header: "Courses",
                            align: "left",
                            render: (template) => {
                                const courses = detailsById.get(template._id)?.courses ?? [];
                                const hidden = courses.slice(COURSES_SHOWN);
                                const code = (course: (typeof courses)[number]) =>
                                    course.offering?.course?.courseCode ?? "Removed";
                                return (
                                    <Group gap={4} style={{ justifyContent: "flex-start" }}>
                                        {courses.slice(0, COURSES_SHOWN).map((course) => (
                                            <Badge
                                                key={course.offeringId}
                                                variant="light"
                                                color={course.problem ? "red" : "brand"}
                                                radius="sm"
                                                tt="none"
                                                title={course.problem ?? undefined}
                                            >
                                                {code(course)}
                                            </Badge>
                                        ))}
                                        {hidden.length > 0 && (
                                            <Tooltip label={hidden.map(code).join(", ")}>
                                                <Badge
                                                    variant="light"
                                                    color={
                                                        hidden.some((course) => course.problem)
                                                            ? "red"
                                                            : "gray"
                                                    }
                                                    radius="sm"
                                                >
                                                    +{hidden.length}
                                                </Badge>
                                            </Tooltip>
                                        )}
                                    </Group>
                                );
                            },
                        },
                        {
                            key: "credit",
                            header: "Credit hours",
                            render: (template) => {
                                const details = detailsById.get(template._id);
                                if (!details) return "—";
                                const required = requiredCreditHours(
                                    details,
                                    template.semester,
                                    requirements,
                                );
                                const short = required !== null && details.creditHours < required;
                                return (
                                    <>
                                        <Text fz="sm">{details.creditHours}</Text>
                                        {short && (
                                            <Text fz="xs" c="orange.9">
                                                {required} needed
                                            </Text>
                                        )}
                                    </>
                                );
                            },
                        },
                        {
                            key: "students",
                            header: "Students",
                            render: (template) => {
                                const seatsLeft = detailsById.get(template._id)?.seatsLeft;
                                return (
                                    <>
                                        <Text fz="sm">{template.assignedStudentCount ?? 0}</Text>
                                        {seatsLeft !== null && seatsLeft !== undefined && (
                                            <Text fz="xs" c={seatsLeft > 0 ? "dimmed" : "orange.9"}>
                                                {seatsLeft > 0
                                                    ? `${plural(seatsLeft, "seat")} left`
                                                    : "Full"}
                                            </Text>
                                        )}
                                    </>
                                );
                            },
                        },
                        {
                            key: "publication",
                            header: "Publication",
                            render: (template) => (
                                <RowControls>
                                    <Group gap={10} wrap="nowrap" justify="center">
                                        <Switch
                                            size="sm"
                                            aria-label={`${template.isPublished ? "Unpublish" : "Publish"} ${templateName(template)} template`}
                                            checked={template.isPublished}
                                            disabled={publishingId === template._id}
                                            onChange={(event) =>
                                                togglePublished(
                                                    template,
                                                    event.currentTarget.checked,
                                                )
                                            }
                                        />
                                        <StatusBadge
                                            status={
                                                template.isPublished ? "Published" : "Unpublished"
                                            }
                                        />
                                    </Group>
                                </RowControls>
                            ),
                        },
                        {
                            key: "actions",
                            header: "Actions",
                            render: (template) => (
                                <RowControls>
                                    <Group gap={4} wrap="nowrap" justify="center">
                                        <Tooltip label="Edit courses">
                                            <ActionIcon
                                                variant="subtle"
                                                aria-label={`Edit courses of ${templateName(template)}`}
                                                onClick={() =>
                                                    setDialog({
                                                        kind: "edit",
                                                        templateId: template._id,
                                                    })
                                                }
                                            >
                                                <IconEdit size={16} />
                                            </ActionIcon>
                                        </Tooltip>
                                        <Tooltip
                                            label={
                                                template.isPublished
                                                    ? "View and assign students"
                                                    : "Publish it to assign students"
                                            }
                                        >
                                            {/* A disabled button has no hover of its own. */}
                                            <span>
                                                <ActionIcon
                                                    variant="subtle"
                                                    aria-label={`View and assign students of ${templateName(template)}`}
                                                    disabled={!template.isPublished}
                                                    onClick={() =>
                                                        setDialog({
                                                            kind: "students",
                                                            templateId: template._id,
                                                        })
                                                    }
                                                >
                                                    <IconUsers size={16} />
                                                </ActionIcon>
                                            </span>
                                        </Tooltip>
                                    </Group>
                                </RowControls>
                            ),
                        },
                    ]}
                />
            </Stack>

            {dialog?.kind === "preview" && openTemplate && openDetails && (
                <TemplatePreviewModal
                    template={openTemplate}
                    details={openDetails}
                    required={requiredCreditHours(openDetails, openTemplate.semester, requirements)}
                    onClose={closeDialog}
                    onEdit={() => setDialog({ kind: "edit", templateId: openTemplate._id })}
                    onStudents={() => setDialog({ kind: "students", templateId: openTemplate._id })}
                />
            )}

            {(dialog?.kind === "create" || (dialog?.kind === "edit" && openTemplate)) && (
                <TemplateEditorModal
                    key={openTemplate?._id ?? "new"}
                    template={openTemplate}
                    terms={terms}
                    offerings={offerings}
                    offeringById={offeringById}
                    requirements={requirements}
                    onClose={closeDialog}
                    onSaved={reload}
                />
            )}

            {dialog?.kind === "students" && openTemplate && (
                <TemplateStudentsModal
                    key={openTemplate._id}
                    template={openTemplate}
                    seatsLeft={openDetails?.seatsLeft ?? null}
                    onClose={closeDialog}
                    onChanged={reload}
                />
            )}

            <Modal
                opened={!!blockedUnpublish}
                onClose={() => setBlockedUnpublish(null)}
                title="Reassign the students first"
            >
                {blockedUnpublish && (
                    <Stack gap={16}>
                        <Text fz="sm">
                            {templateName(blockedUnpublish)} can&apos;t be unpublished while it has{" "}
                            <Text span inherit fw={700}>
                                {plural(blockedUnpublish.assignedStudentCount ?? 0, "student")}
                            </Text>
                            , because their schedules come from it.
                        </Text>
                        <Text fz="sm" c="dimmed">
                            {hasOtherGroup(blockedUnpublish)
                                ? "Open the students of another published group in the same major and semester, and assign them there. Then unpublish this one."
                                : "No other group in this major and semester is published. Publish one, assign the students there, then unpublish this one."}
                        </Text>
                        <Group justify="flex-end">
                            <Button variant="default" onClick={() => setBlockedUnpublish(null)}>
                                Close
                            </Button>
                            <Button
                                onClick={() => {
                                    setDialog({
                                        kind: "students",
                                        templateId: blockedUnpublish._id,
                                    });
                                    setBlockedUnpublish(null);
                                }}
                            >
                                See the students
                            </Button>
                        </Group>
                    </Stack>
                )}
            </Modal>
        </Stack>
    );
}
