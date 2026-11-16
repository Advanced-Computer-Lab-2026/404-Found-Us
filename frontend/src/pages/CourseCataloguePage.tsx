import { useEffect, useState } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    Group,
    Modal,
    NumberInput,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
    SimpleGrid,
    VisuallyHidden,
} from "@mantine/core";
import {
    IconEdit,
    IconPlus,
    IconSearch,
    IconTrash,
    IconUpload,
    IconBook,
} from "@tabler/icons-react";
import {
    EmptyState,
    ErrorState,
    FilterPanel,
    LoadingState,
    Panel,
    PageStack,
    RecordRow,
    TableFrame,
} from "../components/ui/index.tsx";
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
import { ApiError } from "../api/client.ts";
import { useAuth } from "../context/AuthContext.tsx";
import { ListPagination, useListPagination } from "../components/ui/ListPagination.tsx";

const COURSE_TYPES: { value: CourseType; label: string }[] = [
    { value: "core", label: "Core" },
    { value: "elective", label: "Elective" },
    { value: "huma", label: "Humanities (Huma)" },
    { value: "project", label: "Project" },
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

function errorMessage(err: unknown, fallback: string): string {
    return err instanceof ApiError ? err.message : fallback;
}

export function CourseCataloguePage() {
    const { user } = useAuth();
    const isAdmin = user?.role === "Administrator";

    const [courses, setCourses] = useState<Course[] | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    // Filter states
    const [search, setSearch] = useState("");
    const [facultyFilter, setFacultyFilter] = useState<string | null>(null);
    const [typeFilter, setTypeFilter] = useState<string | null>(null);
    const [seasonFilter, setSeasonFilter] = useState<string | null>(null);

    // Modal & Form state
    const [opened, setOpened] = useState(false);
    const [editingCourse, setEditingCourse] = useState<Course | null>(null);
    const [formData, setFormData] = useState<CourseInput>(emptyForm);
    const [prereqInput, setPrereqInput] = useState("");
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
    const pagination = useListPagination(
        courses ?? [],
        `${search}:${facultyFilter ?? ""}:${typeFilter ?? ""}:${seasonFilter ?? ""}`,
    );

    function fetchCourses() {
        setLoading(true);
        return listCourses({
            search: search || undefined,
            faculty: facultyFilter || undefined,
            courseType: typeFilter || undefined,
            offeringSeason: seasonFilter || undefined,
        })
            .then((res) => {
                setCourses(res);
                setError(null);
            })
            .catch((err) => setError(errorMessage(err, "Failed to load courses")))
            .finally(() => setLoading(false));
    }

    useEffect(() => {
        void fetchCourses();
    }, [search, facultyFilter, typeFilter, seasonFilter]);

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
        setPrereqInput("");
        setOpened(true);
    }

    function openEditModal(course: Course) {
        setFormError(null);
        setEditingCourse(course);
        const lec = course.lectureHours ?? 0;
        const tut = course.tutorialHours ?? 0;
        const lab = course.labHours ?? 0;
        const sum = lec + tut + lab;
        const initialLecture = sum === 0 && course.creditHours > 0 ? course.creditHours : lec;
        const totalCredits = initialLecture + tut + lab;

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
        setPrereqInput(course.prerequisites.join(", "));
        setOpened(true);
    }

    function openDeleteModal(course: Course) {
        setCourseToDelete(course);
        setDeleteModalOpen(true);
    }

    async function handleSubmit() {
        setSaving(true);
        setFormError(null);

        const prerequisites = prereqInput
            .split(",")
            .map((s) => s.trim())
            .filter((s) => s.length > 0);

        const lectureHours = Math.max(0, Number(formData.lectureHours) || 0);
        const tutorialHours = Math.max(0, Number(formData.tutorialHours) || 0);
        const labHours = Math.max(0, Number(formData.labHours) || 0);
        const creditHours = lectureHours + tutorialHours + labHours;

        const payload: CourseInput = {
            ...formData,
            lectureHours,
            tutorialHours,
            labHours,
            creditHours,
            prerequisites,
        };

        try {
            if (editingCourse) {
                await updateCourse(editingCourse._id, payload);
                setSuccess(`Course ${payload.courseCode} updated successfully.`);
            } else {
                await createCourse(payload);
                setSuccess(`Course ${payload.courseCode} created successfully.`);
            }
            setOpened(false);
            void fetchCourses();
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
            setSuccess(`Course ${courseToDelete.courseCode} deleted successfully.`);
            setDeleteModalOpen(false);
            setCourseToDelete(null);
            void fetchCourses();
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
            setSuccess(
                `Import complete: ${result.summary.created} created, ${result.summary.updated} updated.`,
            );
            setImportModalOpen(false);
            void fetchCourses();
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

    return (
        <PageStack>
            {error && (
                <ErrorState
                    message={error}
                    onRetry={() => {
                        setError(null);
                        void fetchCourses();
                    }}
                />
            )}

            {success && (
                <Alert color="green" withCloseButton onClose={() => setSuccess(null)}>
                    {success}
                </Alert>
            )}

            <FilterPanel
                active={
                    search !== "" ||
                    facultyFilter !== null ||
                    typeFilter !== null ||
                    seasonFilter !== null
                }
                onClear={() => {
                    setSearch("");
                    setFacultyFilter(null);
                    setTypeFilter(null);
                    setSeasonFilter(null);
                }}
            >
                <TextInput
                    aria-label="Search courses"
                    placeholder="Search by code or title…"
                    leftSection={<IconSearch size={16} />}
                    value={search}
                    onChange={(e) => setSearch(e.currentTarget.value)}
                />
                <SimpleGrid cols={{ base: 1, sm: 3 }} spacing={12}>
                    <Select
                        label="Faculty"
                        placeholder="All faculties"
                        clearable
                        data={["MET", "DMET", "General"]}
                        value={facultyFilter}
                        onChange={setFacultyFilter}
                    />
                    <Select
                        label="Course type"
                        placeholder="All types"
                        clearable
                        data={COURSE_TYPES}
                        value={typeFilter}
                        onChange={setTypeFilter}
                    />
                    <Select
                        label="Season"
                        placeholder="All seasons"
                        clearable
                        data={OFFERING_SEASONS}
                        value={seasonFilter}
                        onChange={setSeasonFilter}
                    />
                </SimpleGrid>
            </FilterPanel>

            {/* Courses Table */}
            <Panel
                flush
                title="Courses"
                description={
                    courses
                        ? `${courses.length} ${courses.length === 1 ? "course" : "courses"}`
                        : undefined
                }
                actions={
                    isAdmin ? (
                        <>
                            <Button
                                variant="default"
                                leftSection={<IconUpload size={16} />}
                                onClick={() => setImportModalOpen(true)}
                            >
                                Import CSV
                            </Button>
                            <Button
                                color="brand"
                                leftSection={<IconPlus size={16} />}
                                onClick={openAddModal}
                            >
                                Add Course
                            </Button>
                        </>
                    ) : undefined
                }
            >
                {loading && !courses ? (
                    <LoadingState label="Loading courses…" />
                ) : courses && courses.length > 0 ? (
                    <>
                    <TableFrame>
                        <Table
                            className="ui-table"
                            verticalSpacing="sm"
                            horizontalSpacing="sm"
                            highlightOnHover
                            miw={880}
                        >
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th pl={20}>Code</Table.Th>
                                    <Table.Th>Title</Table.Th>
                                    <Table.Th>Credits</Table.Th>
                                    <Table.Th>Type</Table.Th>
                                    <Table.Th>Faculty</Table.Th>
                                    <Table.Th>Semester</Table.Th>
                                    <Table.Th>Season</Table.Th>
                                    <Table.Th>Prerequisites</Table.Th>
                                    {isAdmin && (
                                        <Table.Th className="ui-actions-cell" pr={20}>
                                            <VisuallyHidden>Actions</VisuallyHidden>
                                        </Table.Th>
                                    )}
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {pagination.items.map((course) => (
                                    <Table.Tr key={course._id}>
                                        <Table.Td pl={20} fw={600} className="ui-nowrap">
                                            {course.courseCode}
                                        </Table.Td>
                                        <Table.Td>{course.courseName}</Table.Td>
                                        <Table.Td>
                                            <Stack gap={0}>
                                                <Text fw={600} fz="sm">
                                                    {course.creditHours}
                                                </Text>
                                                <Text c="dimmed" fz="xs" className="ui-nowrap">
                                                    ({course.lectureHours ?? 0}L ·{" "}
                                                    {course.tutorialHours ?? 0}T ·{" "}
                                                    {course.labHours ?? 0}Lab)
                                                </Text>
                                            </Stack>
                                        </Table.Td>
                                        <Table.Td>
                                            <Badge color="gray" variant="light">
                                                {COURSE_TYPES.find(
                                                    (type) => type.value === course.courseType,
                                                )?.label ?? course.courseType}
                                            </Badge>
                                        </Table.Td>
                                        <Table.Td>{course.faculty}</Table.Td>
                                        <Table.Td className="ui-nowrap">
                                            Sem {course.recommendedSemester}
                                        </Table.Td>
                                        <Table.Td>{course.offeringSeason}</Table.Td>
                                        <Table.Td>
                                            {course.prerequisites.length > 0 ? (
                                                <Group gap={4}>
                                                    {course.prerequisites.map((prereq) => (
                                                        <Badge
                                                            key={prereq}
                                                            size="xs"
                                                            variant="light"
                                                            color="gray"
                                                        >
                                                            {prereq}
                                                        </Badge>
                                                    ))}
                                                </Group>
                                            ) : (
                                                <Text c="dimmed" fz="xs">
                                                    None
                                                </Text>
                                            )}
                                        </Table.Td>
                                        {isAdmin && (
                                            <Table.Td className="ui-actions-cell" pr={20}>
                                                <Group gap={4} justify="flex-end" wrap="nowrap">
                                                    <ActionIcon
                                                        variant="subtle"
                                                        color="gray"
                                                        className="ui-row-action"
                                                        onClick={() => openEditModal(course)}
                                                        title="Edit course"
                                                        aria-label={`Edit ${course.courseCode}`}
                                                    >
                                                        <IconEdit size={16} />
                                                    </ActionIcon>
                                                    <ActionIcon
                                                        variant="subtle"
                                                        color="gray"
                                                        className="ui-row-action"
                                                        data-tone="danger"
                                                        onClick={() => openDeleteModal(course)}
                                                        title="Delete course"
                                                        aria-label={`Delete ${course.courseCode}`}
                                                    >
                                                        <IconTrash size={16} />
                                                    </ActionIcon>
                                                </Group>
                                            </Table.Td>
                                        )}
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </TableFrame>
                    <ListPagination {...pagination} onChange={pagination.setPage} />
                    </>
                ) : (
                    <EmptyState
                        icon={IconBook}
                        title="No courses found"
                        description="No courses match these filters."
                    />
                )}
            </Panel>

            {/* CSV Import Modal */}
            <Modal
                opened={importModalOpen}
                onClose={() => {
                    setImportModalOpen(false);
                    setImportErrors(null);
                }}
                title="Import Courses from CSV"
            >
                <Stack gap={16}>
                    <Text size="sm" c="dimmed">
                        Upload a CSV file to bulk create or update courses. The file must include:
                        Course Code, Name, Lecture Hours, Tutorial Hours, Lab Hours, Type, Faculty,
                        Semester, and Season.
                    </Text>

                    {importErrors && (
                        <Alert color="red" title="Import Validation Errors">
                            <Text size="xs">
                                The following errors were found. Please fix the file and try again:
                            </Text>
                            <Box mt={8} style={{ maxHeight: 300, overflowY: "auto" }}>
                                <Table striped withTableBorder>
                                    <Table.Thead>
                                        <Table.Tr>
                                            <Table.Th>Row</Table.Th>
                                            <Table.Th>Field</Table.Th>
                                            <Table.Th>Error</Table.Th>
                                        </Table.Tr>
                                    </Table.Thead>
                                    <Table.Tbody>
                                        {importErrors.map((err, idx) => (
                                            <Table.Tr key={idx}>
                                                <Table.Td>{err.row}</Table.Td>
                                                <Table.Td>{err.field}</Table.Td>
                                                <Table.Td>{err.message}</Table.Td>
                                            </Table.Tr>
                                        ))}
                                    </Table.Tbody>
                                </Table>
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
                            {importLoading ? "Importing..." : "Select CSV File"}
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
                    {formError && <ErrorState message={formError} />}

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

                    <RecordRow>
                        <Group justify="space-between" mb={10}>
                            <Text fz="sm" fw={600}>
                                Credit Hours Breakdown
                            </Text>
                            <Badge color="brand" variant="light" size="lg">
                                Total: {formData.creditHours}{" "}
                                {formData.creditHours === 1 ? "Credit Hour" : "Credit Hours"}
                            </Badge>
                        </Group>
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
                    </RecordRow>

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

                    <TextInput
                        label="Prerequisites"
                        description="Comma-separated course codes, e.g. CSEN 501, CSEN 502"
                        placeholder="CSEN 501, CSEN 502"
                        value={prereqInput}
                        onChange={(e) => setPrereqInput(e.currentTarget.value)}
                    />

                    <Group justify="flex-end" pt={16}>
                        <Button variant="default" onClick={() => setOpened(false)}>
                            Cancel
                        </Button>
                        <Button color="brand" loading={saving} onClick={handleSubmit}>
                            {editingCourse ? "Save Changes" : "Create Course"}
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            {/* Delete Confirmation Modal */}
            <Modal
                opened={deleteModalOpen}
                onClose={() => setDeleteModalOpen(false)}
                title="Confirm Course Deletion"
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
        </PageStack>
    );
}
export default CourseCataloguePage;
