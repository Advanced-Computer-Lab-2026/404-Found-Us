import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
    ActionIcon,
    Alert,
    Box,
    Button,
    Group,
    Menu,
    Modal,
    Select,
    Stack,
    Switch,
    Text,
    Tooltip,
} from "@mantine/core";
import { IconCalendarEvent, IconEdit, IconPlus, IconUsers } from "@tabler/icons-react";
import { useNavigate, useSearchParams } from "react-router";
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
import type { CourseOfferingWithCourse } from "../api/offerings.ts";
import { listTerms, type Term } from "../api/terms.ts";
import { loadTemplateOfferings } from "../components/scheduleTemplates/loadTemplateOfferings.ts";
import { TemplatePreviewModal } from "../components/scheduleTemplates/TemplatePreviewModal.tsx";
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
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { errorMessage } from "../utils/errors.ts";
// import { showSuccess } from "../utils/feedback.ts";
import { showSuccess, showWarning } from "../utils/feedback.ts";
import { MAJOR_OPTIONS } from "../utils/majors.ts";

const DEFAULT_FILTERS = {
    search: "",
    term: "",
    major: "",
    semester: "",
    group: "",
    status: "",
};

type Dialog = { kind: "preview" | "edit" | "students"; templateId: string };

/** Controls inside a row that opens something: using them does not open the row. */
function RowControls({ children }: { children: ReactNode }) {
    return (
        <Box onClick={(event) => event.stopPropagation()} style={{ cursor: "default" }}>
            {children}
        </Box>
    );
}

/** Req 28-30: the Coordinator's standard schedule templates for normal students. */

/**
 * The template's name takes 25% of the table and the five other columns share the rest
 * equally, so the columns spread evenly at any width instead of the name taking it all.
 */
const NAME_WIDTH = "25%";
const COLUMN_WIDTH = "15%";

export function ScheduleTemplatesPage() {
    const navigate = useNavigate();
    const [templates, setTemplates] = useState<ScheduleTemplate[] | null>(null);
    const [terms, setTerms] = useState<Term[]>([]);
    const [offerings, setOfferings] = useState<CourseOfferingWithCourse[]>([]);
    const [requirements, setRequirements] = useState<CreditRequirements>({});
    const [error, setError] = useState<string | null>(null);
    const { filters, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);

    const [dialog, setDialog] = useState<Dialog | null>(null);
    // The template whose "move the students first" dialog is open, kept in the URL
    // (?unpublish=…): moving its students returns here with the dialog open again.
    const [params, setParams] = useSearchParams();
    const unpublishId = params.get("unpublish");
    const blockedUnpublish = templates?.find((item) => item._id === unpublishId) ?? null;
    function setBlockedUnpublish(template: ScheduleTemplate | null) {
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                if (template) next.set("unpublish", template._id);
                else next.delete("unpublish");
                return next;
            },
            { replace: true },
        );
    }
    const [publishingId, setPublishingId] = useState<string | null>(null);
    const [publishError, setPublishError] = useState<string | null>(null);

    /** Seats live on the offerings, so they are read again together with the templates. */
    const reload = useCallback(
        () =>
            Promise.all([
                getScheduleTemplates(),
                listTerms(),
                loadTemplateOfferings(),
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

    /**
     * The switch flips at once and the request runs behind it. Only this template changes,
     * so nothing else is reloaded; if the server refuses, the switch flips back and the
     * reason is shown, and the templates are read again in case students were assigned.
     */
    async function setPublished(template: ScheduleTemplate, isPublished: boolean) {
        setPublishError(null);
        setPublishingId(template._id);
        const setOne = (published: boolean) =>
            setTemplates(
                (current) =>
                    current?.map((item) =>
                        item._id === template._id ? { ...item, isPublished: published } : item,
                    ) ?? current,
            );
        setOne(isPublished);
        try {
            await setScheduleTemplatePublished(template._id, isPublished);
            showSuccess(isPublished ? "Template published" : "Template unpublished");
        } catch (err) {
            setOne(!isPublished);
            setPublishError(
                `${templateName(template)}: ${errorMessage(err, "Unable to update template publication status")}`,
            );
            void getScheduleTemplates()
                .then(setTemplates)
                .catch(() => undefined);
        } finally {
            setPublishingId(null);
        }
    }

    function togglePublished(template: ScheduleTemplate, isPublished: boolean) {
        // A click while this template's request is still running is ignored, rather than
        // disabling the switch (which shows a "not allowed" cursor).
        if (publishingId === template._id) return;
        if (!isPublished && template.assignedStudentCount) setBlockedUnpublish(template);
        // else void setPublished(template, isPublished);
        else {
            // The backend refuses it too; this says why before the request is sent.
            const details = detailsById.get(template._id);
            const required = details ? requiredCreditHours(details, template.semester, requirements) : null;
            if (isPublished && details && required !== null && details.creditHours < required) {
                showWarning(
                    "Credit hours not met yet",
                    `${templateName(template)} has ${details.creditHours} of the ${required} credit hours semester ${template.semester} needs. Add courses, then publish it.`,
                );
                return;
            }
            void setPublished(template, isPublished);
        }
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

    // Looked up by id, so an open dialog shows the template as last loaded.
    const openTemplate = dialog
        ? templates.find((template) => template._id === dialog.templateId)
        : undefined;
    const openDetails = openTemplate ? detailsById.get(openTemplate._id) : undefined;
    const closeDialog = () => setDialog(null);
    /** The published groups this template's students could be moved to. */
    const otherGroups = (template: ScheduleTemplate) =>
        templates.filter(
            (other) =>
                other._id !== template._id &&
                other.isPublished &&
                termIdOf(other.term) === termIdOf(template.term) &&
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
                    actions={
                        <Button
                            size="xs"
                            leftSection={<IconPlus size={16} />}
                            onClick={() => void navigate("/schedule-templates/new")}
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
                    minWidth={640}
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
                            width: NAME_WIDTH,
                            render: (template) => {
                                const problems = detailsById.get(template._id)?.problemCount ?? 0;
                                return (
                                    <>
                                        <Text fz="sm" fw={600}>
                                            {templateName(template)}
                                        </Text>
                                        {problems > 0 && (
                                            <Text fz="xs" c="red">
                                                {plural(problems, "course")} can&apos;t be scheduled
                                            </Text>
                                        )}
                                    </>
                                );
                            },
                        },
                        // Semester and term in their own columns, so the name stands alone
                        {
                            key: "semester",
                            header: "Semester",
                            width: COLUMN_WIDTH,
                            render: (template) => template.semester,
                        },
                        {
                            key: "term",
                            header: "Term",
                            width: COLUMN_WIDTH,
                            nowrap: true,
                            render: (template) => termNameOf(template.term),
                        },
                        // The template's credit hours against its semester's requirement
                        // (a published template must meet it); bachelor templates have none.
                        {
                            key: "credits",
                            header: "Credit hours",
                            width: COLUMN_WIDTH,
                            nowrap: true,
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
                                    <Text
                                        fz="sm"
                                        fw={short ? 600 : undefined}
                                        c={short ? "red.8" : undefined}
                                    >
                                        {details.creditHours}
                                        {required !== null && (
                                            <Text span inherit c={short ? "red.8" : "dimmed"}>
                                                {" "}
                                                / {required}
                                            </Text>
                                        )}
                                    </Text>
                                );
                            },
                        },
                        // The switch carries its own label, in a fixed-width box aligned to
                        // its left, so every row's switch and word start in the same place.
                        {
                            key: "publication",
                            header: "Publication",
                            width: COLUMN_WIDTH,
                            render: (template) => (
                                <RowControls>
                                    <Box w={130} mx="auto">
                                        <Switch
                                            size="sm"
                                            label={
                                                template.isPublished ? "Published" : "Unpublished"
                                            }
                                            aria-label={`${template.isPublished ? "Unpublish" : "Publish"} ${templateName(template)} template`}
                                            checked={template.isPublished}
                                            onChange={(event) =>
                                                togglePublished(
                                                    template,
                                                    event.currentTarget.checked,
                                                )
                                            }
                                        />
                                    </Box>
                                </RowControls>
                            ),
                        },
                        {
                            key: "actions",
                            header: "Actions",
                            width: COLUMN_WIDTH,
                            render: (template) => (
                                <RowControls>
                                    <Group gap={4} wrap="nowrap" justify="center">
                                        <Tooltip label="Edit courses">
                                            <ActionIcon
                                                variant="subtle"
                                                aria-label={`Edit courses of ${templateName(template)}`}
                                                onClick={() =>
                                                    navigate(
                                                        `/schedule-templates/${template._id}/edit`,
                                                    )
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
                                                        navigate(
                                                            `/schedule-templates/${template._id}/students`,
                                                        )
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
                    onEdit={() => navigate(`/schedule-templates/${openTemplate._id}/edit`)}
                    onStudents={() => navigate(`/schedule-templates/${openTemplate._id}/students`)}
                />
            )}

            {/* Req 30: a student's schedule comes from their group's template, so a template
                with students cannot be unpublished until they are moved to another group. */}
            <Modal
                opened={!!blockedUnpublish}
                onClose={() => setBlockedUnpublish(null)}
                title={
                    (blockedUnpublish?.assignedStudentCount ?? 0) > 0
                        ? "Move the students first"
                        : "Ready to unpublish"
                }
            >
                {blockedUnpublish &&
                    (() => {
                        const count = blockedUnpublish.assignedStudentCount ?? 0;
                        const groups = otherGroups(blockedUnpublish);
                        if (count === 0) {
                            return (
                                <Stack gap={16}>
                                    <Text fz="sm">
                                        {templateName(blockedUnpublish)} has no students now.
                                    </Text>
                                    <Group justify="flex-end">
                                        <Button
                                            variant="default"
                                            onClick={() => setBlockedUnpublish(null)}
                                        >
                                            Close
                                        </Button>
                                        <Button
                                            onClick={() => {
                                                setBlockedUnpublish(null);
                                                void setPublished(blockedUnpublish, false);
                                            }}
                                        >
                                            Unpublish
                                        </Button>
                                    </Group>
                                </Stack>
                            );
                        }
                        return (
                            <Stack gap={16}>
                                <Text fz="sm">
                                    {templateName(blockedUnpublish)} has{" "}
                                    <Text span inherit fw={700}>
                                        {plural(count, "student")}
                                    </Text>
                                    .
                                </Text>
                                {groups.length === 0 && (
                                    <Text fz="sm" c="dimmed">
                                        Publish another group for this major and semester first.
                                    </Text>
                                )}
                                <Group justify="flex-end">
                                    <Button
                                        variant="default"
                                        onClick={() => setBlockedUnpublish(null)}
                                    >
                                        Close
                                    </Button>
                                    {groups.length > 0 && (
                                        <Menu position="bottom-end" withinPortal>
                                            <Menu.Target>
                                                <Button>Move to…</Button>
                                            </Menu.Target>
                                            <Menu.Dropdown>
                                                {groups.map((group) => (
                                                    <Menu.Item
                                                        key={group._id}
                                                        onClick={() => {
                                                            setBlockedUnpublish(null);
                                                            navigate(
                                                                `/schedule-templates/${group._id}/students?from=${blockedUnpublish._id}`,
                                                            );
                                                        }}
                                                    >
                                                        {groupLabel(group.studyGroup)}
                                                    </Menu.Item>
                                                ))}
                                            </Menu.Dropdown>
                                        </Menu>
                                    )}
                                </Group>
                            </Stack>
                        );
                    })()}
            </Modal>
        </Stack>
    );
}
