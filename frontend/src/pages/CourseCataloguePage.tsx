import { useNavigate } from "react-router";
import { useEffect, useState } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Button,
    Center,
    Flex,
    Group,
    Loader,
    Modal,
    NumberInput,
    Select,
    Stack,
    Table,
    Text,
    TextInput,
} from "@mantine/core";
import { IconEdit, IconPlus, IconSearch, IconTrash, IconUpload } from "@tabler/icons-react";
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
import { ApiError } from "../api/client.ts";
import { useAuth } from "../context/AuthContext.tsx";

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
    const navigate=useNavigate();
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
            if (next.courseType !== "project") next.creditHours =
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
        const initialLecture = course.courseType !== "project" && sum === 0 && course.creditHours > 0 ? course.creditHours : lec;
        const totalCredits = course.courseType === "project" ? course.creditHours : initialLecture + tut + lab;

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
        const creditHours = formData.courseType === "project" ? formData.creditHours : lectureHours + tutorialHours + labHours;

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
                const created = await createCourse(payload);
                if (payload.courseType === "project" && /bachelor/i.test(payload.courseName)) {
                    setOpened(false);
                    navigate(`/bachelor-topics?courseId=${encodeURIComponent(created._id)}`);
                    return;
                }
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

    const typeBadgeColor: Record<CourseType, string> = {
        core: "blue",
        elective: "cyan",
        huma: "grape",
        project: "orange",
    };

    return (
        <Stack gap={24}>
            <AppHeader
                title="Course Catalogue"
                subtitle="Baseline course registry and curriculum catalogue"
            />

            {error && (
                <Alert color="red" withCloseButton onClose={() => setError(null)}>
                    {error}
                </Alert>
            )}

            {success && (
                <Alert color="green" withCloseButton onClose={() => setSuccess(null)}>
                    {success}
                </Alert>
            )}

            {/* Controls Bar */}
            <Flex justify="space-between" align="center" wrap="wrap" gap={12}>
                <Group gap={12} wrap="wrap">
                    <TextInput
                        placeholder="Search by code or title..."
                        leftSection={<IconSearch size={16} />}
                        value={search}
                        onChange={(e) => setSearch(e.currentTarget.value)}
                        w={260}
                    />
                    <Select
                        placeholder="Faculty"
                        clearable
                        data={["MET", "DMET", "General"]}
                        value={facultyFilter}
                        onChange={setFacultyFilter}
                        w={140}
                    />
                    <Select
                        placeholder="Course Type"
                        clearable
                        data={COURSE_TYPES}
                        value={typeFilter}
                        onChange={setTypeFilter}
                        w={160}
                    />
                    <Select
                        placeholder="Season"
                        clearable
                        data={OFFERING_SEASONS}
                        value={seasonFilter}
                        onChange={setSeasonFilter}
                        w={140}
                    />
                </Group>

                {isAdmin && (
                    <Group gap={12}>
                        <Button
                            variant="outline"
                            leftSection={<IconUpload size={16} />}
                            onClick={() => setImportModalOpen(true)}
                        >
                            Import CSV
                        </Button>
                        <Button leftSection={<IconPlus size={16} />} onClick={openAddModal}>
                            Add Course
                        </Button>
                    </Group>
                )}
            </Flex>

            {/* Courses Table */}
            <Box bg="white" p={20} style={{ borderRadius: 16 }}>
                {loading && !courses ? (
                    <Center py={48}>
                        <Loader />
                    </Center>
                ) : courses && courses.length > 0 ? (
                    <Table verticalSpacing="sm" highlightOnHover>
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>Code</Table.Th>
                                <Table.Th>Title</Table.Th>
                                <Table.Th>Credits</Table.Th>
                                <Table.Th>Type</Table.Th>
                                <Table.Th>Faculty</Table.Th>
                                <Table.Th>Semester</Table.Th>
                                <Table.Th>Season</Table.Th>
                                <Table.Th>Prerequisites</Table.Th>
                                {isAdmin && (
                                    <Table.Th style={{ textAlign: "right" }}>Actions</Table.Th>
                                )}
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {courses.map((course) => (
                                <Table.Tr key={course._id}>
                                    <Table.Td fw={600}>{course.courseCode}</Table.Td>
                                    <Table.Td>{course.courseName}</Table.Td>
                                    <Table.Td>
                                        <Group gap={6} wrap="nowrap">
                                            <Text fw={600} fz="sm">
                                                {course.creditHours}
                                            </Text>
                                            <Text c="dimmed" fz="xs">
                                                ({course.lectureHours ?? 0}L ·{" "}
                                                {course.tutorialHours ?? 0}T ·{" "}
                                                {course.labHours ?? 0}Lab)
                                            </Text>
                                        </Group>
                                    </Table.Td>
                                    <Table.Td>
                                        <Badge
                                            color={typeBadgeColor[course.courseType]}
                                            variant="light"
                                        >
                                            {course.courseType}
                                        </Badge>
                                    </Table.Td>
                                    <Table.Td>{course.faculty}</Table.Td>
                                    <Table.Td>Sem {course.recommendedSemester}</Table.Td>
                                    <Table.Td>{course.offeringSeason}</Table.Td>
                                    <Table.Td>
                                        {course.prerequisites.length > 0 ? (
                                            <Group gap={4}>
                                                {course.prerequisites.map((prereq) => (
                                                    <Badge key={prereq} size="xs" variant="outline">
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
                                        <Table.Td style={{ textAlign: "right" }}>
                                            <Group gap={8} justify="flex-end">
                                                {course.courseType === "project" && /bachelor/i.test(course.courseName) && <Button variant="light" size="xs" onClick={()=>navigate(`/bachelor-topics?courseId=${encodeURIComponent(course._id)}`)}>Topics</Button>}
                                                <ActionIcon
                                                    variant="subtle"
                                                    color="blue"
                                                    onClick={() => openEditModal(course)}
                                                    title="Edit course"
                                                >
                                                    <IconEdit size={16} />
                                                </ActionIcon>
                                                <ActionIcon
                                                    variant="subtle"
                                                    color="red"
                                                    onClick={() => openDeleteModal(course)}
                                                    title="Delete course"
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
                ) : (
                    <Center py={48}>
                        <Text c="dimmed">No courses found matching criteria.</Text>
                    </Center>
                )}
            </Box>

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
                            color="blue"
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
                            <Badge color="blue" variant="light" size="lg">
                                Total: {formData.creditHours}{" "}
                                {formData.creditHours === 1 ? "Credit Hour" : "Credit Hours"}
                            </Badge>
                        </Group>
                        {formData.courseType === "project" && <Stack gap="xs" mb="md">
                            <NumberInput required label="Project credit hours" min={1} max={34} value={formData.creditHours} onChange={v=>setFormData({...formData,creditHours:typeof v==="number"?v:0})}/>
                            <Text size="sm" c="dimmed">Project credits are independent of weekly teaching hours. For a Bachelor Project, save the course and then create its topics, supervisors and student limits.</Text>
                        </Stack>}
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
                                    ...(val === "project" ? {lectureHours:0,tutorialHours:0,labHours:0} : {}),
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
        </Stack>
    );
}
export default CourseCataloguePage;
