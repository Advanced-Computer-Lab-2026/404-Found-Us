import "./courseCatalogue.css";
import { useState } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Modal,
    MultiSelect,
    NumberInput,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import {
    IconBook2,
    IconBuilding,
    IconClockHour4,
    IconEdit,
    IconFlower,
    IconPlus,
    IconSnowflake,
    IconStairs,
    IconSun,
    IconTrash,
    IconUpload,
    IconX,
} from "@tabler/icons-react";
import { AppHeader } from "../components/AppHeader.tsx";
import {
    createCourse,
    deleteCourse,
    listCourses,
    updateCourse,
    importCourses,
    ImportApiError,
    type Course,
    type CourseInput,
    type CourseType,
    type OfferingSeason,
    type ImportError,
} from "../api/courses.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { errorMessage } from "../utils/errors.ts";
import { DataTable, type DataColumn } from "../components/ui/DataTable.tsx";
import { FilterBar } from "../components/ui/FilterBar.tsx";
import { SCHEDULE_SESSION_STYLES } from "../components/scheduleSessionStyles.ts";
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { showSuccess } from "../utils/feedback.ts";
import { Paged } from "../components/ui/Paged.tsx";

const COURSE_TYPES: { value: CourseType; label: string }[] = [
    { value: "core", label: "Core" },
    { value: "elective", label: "Elective" },
    { value: "huma", label: "Humanities (Huma)" },
];

/**
 * Each course type's colour in the course dialog's header: soft tints from a different
 * part of the wheel than the schedule's lecture (blue), tutorial (orange) and lab (green),
 * so a course type is never read as a kind of session.
 */
const TYPE_COLOR: Record<string, string> = {
    core: "violet",
    elective: "pink",
    huma: "grape",
    project: "cyan",
};

/** Each season's icon and colour in the course dialog. */
const SEASON_LOOK: Record<string, { icon: typeof IconSun; color: string }> = {
    Winter: { icon: IconSnowflake, color: "blue" },
    Spring: { icon: IconFlower, color: "green" },
    Summer: { icon: IconSun, color: "yellow" },
};

const OFFERING_SEASONS: { value: OfferingSeason; label: string }[] = [
    { value: "Winter", label: "Winter" },
    { value: "Spring", label: "Spring" },
    { value: "Summer", label: "Summer" },
];

function emptyForm(): CourseInput {
    return {
        courseCode: "",
        courseName: "",
        creditHours: 3,
        lectureHours: 2,
        tutorialHours: 1,
        labHours: 0,
        courseType: "core",
        faculty: "MET",
        recommendedSemester: 1,
        offeringSeason: "Winter",
        prerequisites: [],
    };
}

const DEFAULT_FILTERS = { search: "", faculty: "", type: "", season: "" };

/** Every column but the course name has this width, so the table is even. */
const COLUMN_WIDTH = 112;

export function CourseCataloguePage() {
    const { user } = useAuth();
    const isAdmin = user?.role === "Administrator";

    const [error, setError] = useState<string | null>(null);
    const { filters, applied, appliedKey, setFilters, clear, active, filterCount } =
        useFilterParams(DEFAULT_FILTERS);
    const {
        data: courses,
        error: loadError,
        reload,
    } = useLoad(
        () =>
            listCourses({
                search: applied.search || undefined,
                faculty: applied.faculty || undefined,
                courseType: applied.type || undefined,
                offeringSeason: applied.season || undefined,
            }),
        appliedKey,
        { fallback: "Failed to load courses." },
    );

    const [viewedCourse, setViewedCourse] = useState<Course | null>(null);

    // Modal & Form state
    const [opened, setOpened] = useState(false);
    const [editingCourse, setEditingCourse] = useState<Course | null>(null);
    // An edit started from the course dialog goes back to that dialog when cancelled.
    const [editFromDialog, setEditFromDialog] = useState(false);
    const [formData, setFormData] = useState<CourseInput>(emptyForm);
    const [formError, setFormError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    // Delete modal
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [courseToDelete, setCourseToDelete] = useState<Course | null>(null);
    // A delete started from the course dialog goes back to that dialog when cancelled.
    const [deleteFromDialog, setDeleteFromDialog] = useState(false);
    const [deleting, setDeleting] = useState(false);

    // Import state
    const [importLoading, setImportLoading] = useState(false);
    const [importErrors, setImportErrors] = useState<ImportError[] | null>(null);
    const [importModalOpen, setImportModalOpen] = useState(false);

    function updateHours(
        field: "lectureHours" | "tutorialHours" | "labHours",
        value: number | string,
    ) {
        const sanitized = Math.max(0, Number(value) || 0);
        setFormData((prev) => {
            const next = {
                ...prev,
                [field]: sanitized,
            };
            if (next.courseType !== "project")
                next.creditHours =
                    (Number(next.lectureHours) || 0) +
                    (Number(next.tutorialHours) || 0) +
                    (Number(next.labHours) || 0);
            return next;
        });
    }

    function openAddModal() {
        setFormError(null);
        setEditingCourse(null);
        setFormData(emptyForm());
        setOpened(true);
    }

    function openEditModal(course: Course) {
        setFormError(null);
        setEditingCourse(course);
        const lec = course.lectureHours ?? 0;
        const tut = course.tutorialHours ?? 0;
        const lab = course.labHours ?? 0;
        const sum = lec + tut + lab;
        const initialLecture =
            course.courseType !== "project" && sum === 0 && course.creditHours > 0
                ? course.creditHours
                : lec;
        const totalCredits =
            course.courseType === "project" ? course.creditHours : initialLecture + tut + lab;

        setFormData({
            courseCode: course.courseCode,
            courseName: course.courseName,
            creditHours: totalCredits,
            lectureHours: initialLecture,
            tutorialHours: tut,
            labHours: lab,
            courseType: course.courseType,
            faculty: course.faculty,
            recommendedSemester: course.recommendedSemester,
            offeringSeason: course.offeringSeason,
            prerequisites: [...course.prerequisites],
        });
        setOpened(true);
    }

    // Cancelling an edit returns to the course dialog it was started from, if any.
    function cancelEdit() {
        setOpened(false);
        if (editFromDialog && editingCourse) setViewedCourse(editingCourse);
        setEditFromDialog(false);
    }

    // Cancelling a delete returns to the course dialog it was started from, if any.
    function cancelDelete() {
        setDeleteModalOpen(false);
        if (deleteFromDialog && courseToDelete) setViewedCourse(courseToDelete);
        setDeleteFromDialog(false);
    }

    function openDeleteModal(course: Course) {
        setCourseToDelete(course);
        setDeleteModalOpen(true);
    }

    async function handleSubmit() {
        setSaving(true);
        setFormError(null);

        const lectureHours = Math.max(0, Number(formData.lectureHours) || 0);
        const tutorialHours = Math.max(0, Number(formData.tutorialHours) || 0);
        const labHours = Math.max(0, Number(formData.labHours) || 0);
        const creditHours =
            formData.courseType === "project"
                ? formData.creditHours
                : lectureHours + tutorialHours + labHours;

        const payload: CourseInput = {
            ...formData,
            lectureHours,
            tutorialHours,
            labHours,
            creditHours,
            prerequisites: [...new Set(formData.prerequisites)],
        };

        try {
            if (editingCourse) {
                await updateCourse(editingCourse._id, payload);
                showSuccess("Course updated", `${payload.courseCode} was saved.`);
            } else {
                await createCourse(payload);
                showSuccess("Course created", `${payload.courseCode} is in the catalogue.`);
            }
            setOpened(false);
            setEditFromDialog(false);
            reload();
        } catch (err) {
            setFormError(errorMessage(err, "Failed to save course."));
        } finally {
            setSaving(false);
        }
    }

    async function handleDeleteConfirm() {
        if (!courseToDelete) return;
        setDeleting(true);
        try {
            await deleteCourse(courseToDelete._id);
            showSuccess("Course deleted", `${courseToDelete.courseCode} was removed.`);
            setDeleteModalOpen(false);
            setCourseToDelete(null);
            setDeleteFromDialog(false);
            reload();
        } catch (err) {
            setError(errorMessage(err, "Failed to delete course."));
        } finally {
            setDeleting(false);
        }
    }

    async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0];
        if (!file) return;

        setImportLoading(true);
        setImportErrors(null);
        try {
            const result = await importCourses(file);
            showSuccess(
                "Import complete",
                `${result.summary.created} created, ${result.summary.updated} updated.`,
            );
            setImportModalOpen(false);
            reload();
        } catch (err) {
            if (err instanceof ImportApiError && Array.isArray(err.details)) {
                setImportErrors(err.details as ImportError[]);
            } else if (err instanceof ImportApiError && typeof err.details === "string") {
                setError(`${err.message}. ${err.details}`);
            } else {
                setError(errorMessage(err, "An error occurred during import."));
            }
        } finally {
            setImportLoading(false);
            event.target.value = "";
        }
    }

    // Req 19: the whole row opens the course. Req 20 and 21: the Administrator also edits
    // and deletes from the row.
    const actionsColumn: DataColumn<Course> = {
        key: "actions",
        header: "Actions",
        width: COLUMN_WIDTH,
        render: (course) => (
            <Group
                gap={4}
                wrap="nowrap"
                justify="center"
                onClick={(event) => event.stopPropagation()}
            >
                {isAdmin && (
                    <>
                        <ActionIcon
                            variant="subtle"
                            onClick={() => openEditModal(course)}
                            aria-label={`Edit ${course.courseCode}`}
                        >
                            <IconEdit size={16} />
                        </ActionIcon>
                        <ActionIcon
                            variant="subtle"
                            color="red"
                            onClick={() => openDeleteModal(course)}
                            aria-label={`Delete ${course.courseCode}`}
                        >
                            <IconTrash size={16} />
                        </ActionIcon>
                    </>
                )}
            </Group>
        ),
    };

    return (
        <Stack gap={24}>
            <AppHeader
                title="Course catalogue"
                subtitle="Baseline course registry and curriculum catalogue"
            />

            {error && (
                <Alert color="red" withCloseButton onClose={() => setError(null)}>
                    {error}
                </Alert>
            )}

            <FilterBar
                search={filters.search}
                onSearch={(search) => setFilters({ search })}
                searchPlaceholder="Course code or name"
                filterCount={filterCount}
                active={active}
                onClear={clear}
                actions={
                    isAdmin && (
                        <>
                            <Button
                                size="xs"
                                variant="default"
                                leftSection={<IconUpload size={16} />}
                                onClick={() => setImportModalOpen(true)}
                            >
                                Import CSV
                            </Button>
                            <Button
                                size="xs"
                                leftSection={<IconPlus size={16} />}
                                onClick={openAddModal}
                            >
                                Add course
                            </Button>
                        </>
                    )
                }
            >
                <Select
                    label="Faculty"
                    placeholder="All faculties"
                    clearable
                    data={["MET", "DMET", "General"]}
                    value={filters.faculty || null}
                    onChange={(faculty) => setFilters({ faculty })}
                />
                <Select
                    label="Course type"
                    placeholder="All types"
                    clearable
                    data={COURSE_TYPES}
                    value={filters.type || null}
                    onChange={(type) => setFilters({ type })}
                />
                <Select
                    label="Season"
                    placeholder="All seasons"
                    clearable
                    data={OFFERING_SEASONS}
                    value={filters.season || null}
                    onChange={(season) => setFilters({ season })}
                />
            </FilterBar>

            <DataTable<Course>
                rows={courses}
                rowKey={(course) => course._id}
                error={loadError}
                onRetry={reload}
                noun="course"
                pageSize={10}
                resetKey={appliedKey}
                minWidth={1000}
                onRowClick={setViewedCourse}
                rowLabel={(course) => `Open ${course.courseCode}: ${course.courseName}`}
                empty={
                    active
                        ? {
                              title: "No courses match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : { title: "No courses yet", text: "Add a course or import a CSV file." }
                }
                columns={[
                    // The name leads and takes the free width; every other column has the
                    // same width and is centred, so the table reads evenly.
                    {
                        key: "name",
                        header: "Course name",
                        render: (course) => (
                            <Text size="sm" fw={600}>
                                {course.courseName}
                            </Text>
                        ),
                    },
                    {
                        key: "code",
                        header: "Code",
                        width: COLUMN_WIDTH,
                        nowrap: true,
                        render: (course) => (
                            <Text size="sm" ff="monospace">
                                {course.courseCode}
                            </Text>
                        ),
                    },
                    {
                        key: "credits",
                        header: "Credit hours",
                        width: COLUMN_WIDTH,
                        nowrap: true,
                        render: (course) => course.creditHours,
                    },
                    {
                        key: "type",
                        header: "Type",
                        width: COLUMN_WIDTH,
                        // Plain text, like the other columns
                        render: (course) =>
                            COURSE_TYPES.find((type) => type.value === course.courseType)?.label ??
                            course.courseType,
                    },
                    {
                        key: "faculty",
                        header: "Faculty",
                        width: COLUMN_WIDTH,
                        render: (course) => course.faculty,
                    },
                    {
                        key: "semester",
                        header: "Recommended semester",
                        width: COLUMN_WIDTH,
                        render: (course) => course.recommendedSemester,
                    },
                    {
                        key: "season",
                        header: "Offering season",
                        width: COLUMN_WIDTH,
                        nowrap: true,
                        render: (course) => course.offeringSeason,
                    },
                    ...(isAdmin ? [actionsColumn] : []),
                ]}
            />

            {/* Req 19: every field of one course */}
            <Modal
                opened={Boolean(viewedCourse)}
                onClose={() => setViewedCourse(null)}
                withCloseButton={false}
                padding={0}
                size={560}
                radius="lg"
                centered
                aria-label={
                    viewedCourse
                        ? `${viewedCourse.courseCode}: ${viewedCourse.courseName}`
                        : undefined
                }
            >
                {viewedCourse &&
                    (() => {
                        const typeColor = TYPE_COLOR[viewedCourse.courseType] ?? "gray";
                        const season = SEASON_LOOK[viewedCourse.offeringSeason];
                        const SeasonIcon = season?.icon ?? IconSun;
                        // The same colours as lectures, tutorials and labs in the schedule.
                        const teaching = (["lecture", "tutorial", "lab"] as const).map((kind) => ({
                            label: SCHEDULE_SESSION_STYLES[kind].label,
                            hours:
                                (kind === "lecture"
                                    ? viewedCourse.lectureHours
                                    : kind === "tutorial"
                                      ? viewedCourse.tutorialHours
                                      : viewedCourse.labHours) ?? 0,
                            color: SCHEDULE_SESSION_STYLES[kind].border,
                        }));
                        const teachingTotal = teaching.reduce((sum, part) => sum + part.hours, 0);
                        return (
                            <>
                                {/* The header takes the course type's colour */}
                                <div
                                    className="course-pop-hero"
                                    style={{
                                        background: `linear-gradient(135deg, var(--mantine-color-${typeColor}-0), var(--mantine-color-body))`,
                                    }}
                                >
                                    <span
                                        className="course-pop-icon"
                                        style={{
                                            background: `var(--mantine-color-${typeColor}-1)`,
                                            color: `var(--mantine-color-${typeColor}-7)`,
                                        }}
                                        aria-hidden="true"
                                    >
                                        <IconBook2 size={24} stroke={1.6} />
                                    </span>
                                    <div className="course-pop-title">
                                        <Group gap={8}>
                                            <Text
                                                fz="sm"
                                                fw={700}
                                                ff="monospace"
                                                c={`${typeColor}.7`}
                                            >
                                                {viewedCourse.courseCode}
                                            </Text>
                                            <Badge variant="light" color={typeColor} size="sm">
                                                {COURSE_TYPES.find(
                                                    (type) =>
                                                        type.value === viewedCourse.courseType,
                                                )?.label ?? viewedCourse.courseType}
                                            </Badge>
                                        </Group>
                                        <Text fz={20} fw={700} lh={1.25} mt={2}>
                                            {viewedCourse.courseName}
                                        </Text>
                                    </div>
                                    <ActionIcon
                                        variant="subtle"
                                        color="gray"
                                        aria-label="Close"
                                        onClick={() => setViewedCourse(null)}
                                    >
                                        <IconX size={18} />
                                    </ActionIcon>
                                </div>

                                <Stack gap={20} p={20}>
                                    <dl className="course-pop-facts">
                                        <div>
                                            <IconClockHour4
                                                size={18}
                                                className="course-pop-fact-icon"
                                                data-color="brand"
                                                aria-hidden
                                            />
                                            <dt>Credit hours</dt>
                                            <dd>{viewedCourse.creditHours}</dd>
                                        </div>
                                        <div>
                                            <IconStairs
                                                size={18}
                                                className="course-pop-fact-icon"
                                                data-color="grape"
                                                aria-hidden
                                            />
                                            <dt>Recommended semester</dt>
                                            <dd>{viewedCourse.recommendedSemester}</dd>
                                        </div>
                                        <div>
                                            <SeasonIcon
                                                size={18}
                                                className="course-pop-fact-icon"
                                                data-color={season?.color ?? "gray"}
                                                aria-hidden
                                            />
                                            <dt>Offering season</dt>
                                            <dd>{viewedCourse.offeringSeason}</dd>
                                        </div>
                                        <div>
                                            <IconBuilding
                                                size={18}
                                                className="course-pop-fact-icon"
                                                data-color="teal"
                                                aria-hidden
                                            />
                                            <dt>Faculty</dt>
                                            <dd>{viewedCourse.faculty}</dd>
                                        </div>
                                    </dl>

                                    {/* How the weekly hours split: one bar, then the numbers */}
                                    <div>
                                        <Group justify="space-between" mb={8}>
                                            <Text fz="xs" c="dimmed" fw={600} tt="uppercase">
                                                Weekly teaching hours
                                            </Text>
                                            <Text fz="xs" c="dimmed">
                                                {teachingTotal} h in total
                                            </Text>
                                        </Group>
                                        {teachingTotal > 0 && (
                                            <div className="course-pop-bar" aria-hidden="true">
                                                {teaching
                                                    .filter((part) => part.hours > 0)
                                                    .map((part) => (
                                                        <span
                                                            key={part.label}
                                                            style={{
                                                                flexGrow: part.hours,
                                                                background: part.color,
                                                            }}
                                                        />
                                                    ))}
                                            </div>
                                        )}
                                        <Group gap={16} mt={8}>
                                            {teaching.map((part) => (
                                                <span
                                                    key={part.label}
                                                    className="course-pop-legend"
                                                >
                                                    <span
                                                        className="course-pop-dot"
                                                        style={{
                                                            background: part.color,
                                                        }}
                                                        aria-hidden="true"
                                                    />
                                                    {part.label} <b>{part.hours} h</b>
                                                </span>
                                            ))}
                                        </Group>
                                    </div>

                                    <div>
                                        <Text fz="xs" c="dimmed" fw={600} tt="uppercase" mb={8}>
                                            Prerequisites
                                        </Text>
                                        {viewedCourse.prerequisites.length ? (
                                            <ul
                                                className="course-pop-prereqs"
                                                aria-label="Prerequisite courses"
                                            >
                                                {viewedCourse.prerequisites.map((code, index) => (
                                                    <li key={`${code}-${index}`}>{code}</li>
                                                ))}
                                            </ul>
                                        ) : (
                                            <Text size="sm" c="dimmed">
                                                None. Any student can take this course.
                                            </Text>
                                        )}
                                    </div>

                                    {/* Req 20 and 21: edit and delete, side by side */}
                                    {isAdmin && (
                                        <Group
                                            justify="flex-end"
                                            gap={8}
                                            className="course-detail-actions"
                                        >
                                            <Button
                                                variant="light"
                                                color="red"
                                                leftSection={<IconTrash size={16} />}
                                                onClick={() => {
                                                    setViewedCourse(null);
                                                    setDeleteFromDialog(true);
                                                    openDeleteModal(viewedCourse);
                                                }}
                                            >
                                                Delete
                                            </Button>
                                            <Button
                                                leftSection={<IconEdit size={16} />}
                                                onClick={() => {
                                                    setViewedCourse(null);
                                                    setEditFromDialog(true);
                                                    openEditModal(viewedCourse);
                                                }}
                                            >
                                                Edit
                                            </Button>
                                        </Group>
                                    )}
                                </Stack>
                            </>
                        );
                    })()}
            </Modal>

            {/* CSV Import Modal */}
            <Modal
                opened={importModalOpen}
                onClose={() => {
                    setImportModalOpen(false);
                    setImportErrors(null);
                }}
                title="Import courses from CSV"
            >
                <Stack gap={16}>
                    <Text size="sm" c="dimmed">
                        Upload a CSV file to bulk create or update courses. The file must include:
                        Course Code, Name, Lecture Hours, Tutorial Hours, Lab Hours, Type, Faculty,
                        Semester, and Season.
                    </Text>

                    {importErrors && (
                        <Alert color="red" title="Import validation errors">
                            <Text size="xs">
                                The following errors were found. Please fix the file and try again:
                            </Text>
                            <Box mt={8}>
                                <Paged items={importErrors} noun="error">
                                    {(shown) => (
                                        <Table striped>
                                            <Table.Thead>
                                                <Table.Tr>
                                                    <Table.Th>Row</Table.Th>
                                                    <Table.Th>Field</Table.Th>
                                                    <Table.Th>Error</Table.Th>
                                                </Table.Tr>
                                            </Table.Thead>
                                            <Table.Tbody>
                                                {shown.map((err, idx) => (
                                                    <Table.Tr key={idx}>
                                                        <Table.Td>{err.row}</Table.Td>
                                                        <Table.Td>{err.field}</Table.Td>
                                                        <Table.Td>{err.message}</Table.Td>
                                                    </Table.Tr>
                                                ))}
                                            </Table.Tbody>
                                        </Table>
                                    )}
                                </Paged>
                            </Box>
                        </Alert>
                    )}

                    <Group justify="center" py={24}>
                        <input
                            type="file"
                            accept=".csv"
                            onChange={handleFileUpload}
                            style={{ display: "none" }}
                            id="csv-upload"
                        />
                        <Button
                            component="label"
                            htmlFor="csv-upload"
                            loading={importLoading}
                            variant="light"
                            color="brand"
                            size="md"
                        >
                            {importLoading ? "Importing..." : "Select CSV file"}
                        </Button>
                    </Group>

                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setImportModalOpen(false)}>
                            Close
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            {/* Create / Edit Modal */}
            <Modal
                opened={opened}
                onClose={cancelEdit}
                title={
                    editingCourse ? `Edit Course: ${editingCourse.courseCode}` : "Create New Course"
                }
                size="lg"
            >
                <Stack gap={16}>
                    {formError && <Alert color="red">{formError}</Alert>}

                    <Group grow>
                        <TextInput
                            label="Course Code"
                            placeholder="e.g. CSEN 704"
                            required
                            value={formData.courseCode}
                            onChange={(e) =>
                                setFormData({ ...formData, courseCode: e.currentTarget.value })
                            }
                        />
                        <TextInput
                            label="Course Name"
                            placeholder="e.g. Advanced Computer Lab"
                            required
                            value={formData.courseName}
                            onChange={(e) =>
                                setFormData({ ...formData, courseName: e.currentTarget.value })
                            }
                        />
                    </Group>

                    <Box
                        p={14}
                        style={{
                            borderRadius: 12,
                            backgroundColor: "var(--mantine-color-gray-0)",
                            border: "1px solid var(--mantine-color-gray-2)",
                        }}
                    >
                        <Group justify="space-between" mb={10}>
                            <Text fz="sm" fw={600}>
                                Credit Hours Breakdown
                            </Text>
                            <Badge color="brand" variant="light" size="lg">
                                Total: {formData.creditHours}{" "}
                                {formData.creditHours === 1 ? "Credit Hour" : "Credit Hours"}
                            </Badge>
                        </Group>
                        {formData.courseType === "project" && (
                            <Stack gap="xs" mb="md">
                                <NumberInput
                                    required
                                    label="Project credit hours"
                                    min={1}
                                    max={34}
                                    value={formData.creditHours}
                                    onChange={(v) =>
                                        setFormData({
                                            ...formData,
                                            creditHours: typeof v === "number" ? v : 0,
                                        })
                                    }
                                />
                                <Text size="sm" c="dimmed">
                                    Project credits are independent of weekly teaching hours. After
                                    a Bachelor Project course is saved, the coordinator creates its
                                    topics and assigns supervising advisors.
                                </Text>
                            </Stack>
                        )}
                        <Group grow>
                            <NumberInput
                                label="Lecture Hours"
                                required
                                min={0}
                                max={20}
                                allowDecimal={false}
                                value={formData.lectureHours}
                                onChange={(val) => updateHours("lectureHours", val)}
                            />
                            <NumberInput
                                label="Tutorial Hours"
                                required
                                min={0}
                                max={20}
                                allowDecimal={false}
                                value={formData.tutorialHours}
                                onChange={(val) => updateHours("tutorialHours", val)}
                            />
                            <NumberInput
                                label="Lab Hours"
                                required
                                min={0}
                                max={20}
                                allowDecimal={false}
                                value={formData.labHours}
                                onChange={(val) => updateHours("labHours", val)}
                            />
                        </Group>
                    </Box>

                    <Group grow>
                        <Select
                            label="Course Type"
                            required
                            data={COURSE_TYPES}
                            value={formData.courseType}
                            onChange={(val) =>
                                setFormData({
                                    ...formData,
                                    courseType: (val as CourseType) || "core",
                                    ...(val === "project"
                                        ? { lectureHours: 0, tutorialHours: 0, labHours: 0 }
                                        : {}),
                                })
                            }
                        />
                        <Select
                            label="Offering Season"
                            required
                            data={OFFERING_SEASONS}
                            value={formData.offeringSeason}
                            onChange={(val) =>
                                setFormData({
                                    ...formData,
                                    offeringSeason: (val as OfferingSeason) || "Winter",
                                })
                            }
                        />
                    </Group>

                    <Group grow>
                        <TextInput
                            label="Faculty / Major"
                            placeholder="e.g. MET"
                            required
                            value={formData.faculty}
                            onChange={(e) =>
                                setFormData({ ...formData, faculty: e.currentTarget.value })
                            }
                        />
                        <NumberInput
                            label="Recommended Semester"
                            required
                            min={1}
                            max={10}
                            value={formData.recommendedSemester}
                            onChange={(val) =>
                                setFormData({ ...formData, recommendedSemester: Number(val) || 1 })
                            }
                        />
                    </Group>

                    <MultiSelect
                        label="Prerequisites"
                        description="Search the catalogue and select valid prerequisite courses"
                        placeholder="Search course codes"
                        data={(courses ?? [])
                            .filter((course) => course.courseCode !== formData.courseCode)
                            .map((course) => ({
                                value: course.courseCode,
                                label: `${course.courseCode} — ${course.courseName}`,
                            }))}
                        value={formData.prerequisites}
                        onChange={(values) =>
                            setFormData((current) => ({
                                ...current,
                                prerequisites: [...new Set(values)],
                            }))
                        }
                        searchable
                        clearable
                        hidePickedOptions
                        nothingFoundMessage="No catalogue courses found"
                    />

                    <Group justify="flex-end" pt={16}>
                        <Button variant="default" onClick={cancelEdit}>
                            Cancel
                        </Button>
                        <Button loading={saving} onClick={handleSubmit}>
                            {editingCourse ? "Save Changes" : "Create Course"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            {/* Delete Confirmation Modal */}
            <Modal opened={deleteModalOpen} onClose={cancelDelete} title="Delete this course?">
                <Stack gap={16}>
                    <Text>
                        Are you sure you want to delete{" "}
                        <Text span fw={700}>
                            {courseToDelete?.courseCode} - {courseToDelete?.courseName}
                        </Text>
                        ? This action cannot be undone.
                    </Text>

                    <Group justify="flex-end">
                        <Button variant="default" onClick={cancelDelete}>
                            Cancel
                        </Button>
                        <Button color="red" loading={deleting} onClick={handleDeleteConfirm}>
                            Delete
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
export default CourseCataloguePage;
