import { DetailGrid, DetailField, DetailSection } from "../components/ui/RecordDetails.tsx";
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
import { IconBook2, IconEdit, IconPlus, IconTrash, IconUpload } from "@tabler/icons-react";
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
import { useFilterParams } from "../hooks/useFilterParams.ts";
import { useLoad } from "../hooks/useLoad.ts";
import { showSuccess } from "../utils/feedback.ts";
import { Paged } from "../components/ui/Paged.tsx";

const COURSE_TYPES: { value: CourseType; label: string }[] = [
    { value: "core", label: "Core" },
    { value: "elective", label: "Elective" },
    { value: "huma", label: "Humanities (Huma)" },
];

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
    const [formData, setFormData] = useState<CourseInput>(emptyForm);
    const [formError, setFormError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    // Delete modal
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [courseToDelete, setCourseToDelete] = useState<Course | null>(null);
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

    const actionsColumn: DataColumn<Course> = {
        key: "actions",
        header: isAdmin ? "Actions" : "Details",
        width: isAdmin ? 170 : 95,
        render: (course) => (
            <Group gap={4} wrap="nowrap" onClick={(event) => event.stopPropagation()}>
                <Button size="compact-xs" variant="subtle" onClick={() => setViewedCourse(course)}>
                    Details
                </Button>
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
                minWidth={780}
                onRowClick={setViewedCourse}
                rowLabel={(course) => `View details of ${course.courseCode}: ${course.courseName}`}
                empty={
                    active
                        ? {
                              title: "No courses match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : { title: "No courses yet", text: "Add a course or import a CSV file." }
                }
                columns={[
                    {
                        key: "course",
                        header: "Course",
                        align: "left",
                        width: "32%",
                        render: (course) => (
                            <div>
                                <Text size="sm" fw={600}>
                                    {course.courseCode}
                                </Text>
                                <Text size="xs" c="dimmed" mt={3}>
                                    {course.courseName}
                                </Text>
                            </div>
                        ),
                    },
                    {
                        key: "credits",
                        header: "Credit hours",
                        nowrap: true,
                        render: (course) => course.creditHours,
                    },
                    {
                        key: "type",
                        header: "Type",
                        render: (course) => (
                            <Badge variant="light" color="gray">
                                {COURSE_TYPES.find((type) => type.value === course.courseType)
                                    ?.label ?? course.courseType}
                            </Badge>
                        ),
                    },
                    { key: "faculty", header: "Faculty", render: (course) => course.faculty },
                    {
                        key: "recommended",
                        header: "Recommended term",
                        render: (course) => (
                            <div>
                                <Text size="sm">Semester {course.recommendedSemester}</Text>
                                <Text size="xs" c="dimmed" mt={3}>
                                    {course.offeringSeason}
                                </Text>
                            </div>
                        ),
                    },
                    actionsColumn,
                ]}
            />

            <Modal
                opened={Boolean(viewedCourse)}
                onClose={() => setViewedCourse(null)}
                title="Course details"
                size={680}
                className="record-dialog"
                centered
            >
                {viewedCourse && (
                    <Stack gap={18}>
                        <div className="record-summary">
                            <span className="record-summary-icon" aria-hidden="true">
                                <IconBook2 size={24} stroke={1.5} />
                            </span>
                            <div className="record-summary-value">
                                <Text size="lg" fw={700}>
                                    {viewedCourse.courseCode}
                                </Text>
                                <Text size="sm" c="dimmed">
                                    {viewedCourse.courseName}
                                </Text>
                            </div>
                            <div className="record-summary-status">
                                <Badge variant="light" color="gray">
                                    {COURSE_TYPES.find(
                                        (type) => type.value === viewedCourse.courseType,
                                    )?.label ?? viewedCourse.courseType}
                                </Badge>
                            </div>
                        </div>
                        <DetailGrid>
                            <DetailField label="Credit hours">
                                {viewedCourse.creditHours}
                            </DetailField>
                            <DetailField label="Faculty">{viewedCourse.faculty}</DetailField>
                            <DetailField label="Recommended semester">
                                Semester {viewedCourse.recommendedSemester}
                            </DetailField>
                            <DetailField label="Offering season">
                                {viewedCourse.offeringSeason}
                            </DetailField>
                        </DetailGrid>
                        <DetailSection title="Teaching hours">
                            <dl className="course-teaching-hours">
                                <DetailField label="Lecture">
                                    {viewedCourse.lectureHours ?? 0} h
                                </DetailField>
                                <DetailField label="Tutorial">
                                    {viewedCourse.tutorialHours ?? 0} h
                                </DetailField>
                                <DetailField label="Lab">
                                    {viewedCourse.labHours ?? 0} h
                                </DetailField>
                            </dl>
                        </DetailSection>
                        <DetailSection title="Prerequisites">
                            {viewedCourse.prerequisites.length ? (
                                <ul
                                    className="course-prerequisite-list"
                                    aria-label="Prerequisite courses"
                                >
                                    {viewedCourse.prerequisites.map((code, index) => (
                                        <li key={`${code}-${index}`}>{code}</li>
                                    ))}
                                </ul>
                            ) : (
                                <Text size="sm" c="dimmed">
                                    No prerequisites required.
                                </Text>
                            )}
                        </DetailSection>
                        {isAdmin && (
                            <Group justify="flex-end" className="course-detail-actions">
                                <Button
                                    variant="subtle"
                                    color="red"
                                    leftSection={<IconTrash size={16} />}
                                    onClick={() => {
                                        setViewedCourse(null);
                                        openDeleteModal(viewedCourse);
                                    }}
                                >
                                    Delete course
                                </Button>
                                <Button
                                    leftSection={<IconEdit size={16} />}
                                    onClick={() => {
                                        setViewedCourse(null);
                                        openEditModal(viewedCourse);
                                    }}
                                >
                                    Edit course
                                </Button>
                            </Group>
                        )}
                    </Stack>
                )}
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
                onClose={() => setOpened(false)}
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
                        <Button variant="default" onClick={() => setOpened(false)}>
                            Cancel
                        </Button>
                        <Button loading={saving} onClick={handleSubmit}>
                            {editingCourse ? "Save Changes" : "Create Course"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            {/* Delete Confirmation Modal */}
            <Modal
                opened={deleteModalOpen}
                onClose={() => setDeleteModalOpen(false)}
                title="Delete this course?"
            >
                <Stack gap={16}>
                    <Text>
                        Are you sure you want to delete{" "}
                        <Text span fw={700}>
                            {courseToDelete?.courseCode} - {courseToDelete?.courseName}
                        </Text>
                        ? This action cannot be undone.
                    </Text>

                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setDeleteModalOpen(false)}>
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
