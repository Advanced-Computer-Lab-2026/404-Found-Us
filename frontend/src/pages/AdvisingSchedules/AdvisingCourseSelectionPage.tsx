import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Divider,
    Grid,
    Group,
    Loader,
    Paper,
    Stack,
    Text,
    Title,
    Tooltip,
    Tabs,
Table,
TextInput,
} from "@mantine/core";
import {
    IconArrowLeft,
    IconChevronRight,
    IconSearch,
    IconLock,
} from "@tabler/icons-react";

import { AppHeader } from "../../components/AppHeader.tsx";
import {
    getStudentById,
    type StudentDetails,
} from "../../api/students.ts";
import {
    getActiveTerm,
    getTerm,
    type Term,
} from "../../api/terms.ts";
import {
    getAdvisingScheduleDetails,
    type AdvisingSchedule,
    type CreditSummary,
    addMandatoryCourse,
    getEligibleAdditionalCourses,
addAdditionalCourse,
type EligibleAdditionalCoursesResponse,
} from "../../api/advisingSchedules.ts";
import { MandatoryCoursesCard } from "../../components/MandatoryCoursesCard.tsx";

interface PageData {
    student: StudentDetails;
    term: Term;
    schedule: AdvisingSchedule;
    creditSummary: CreditSummary;
    creditAllowanceError: string | null;
}

const statusLabels = {
    draft: "Draft",
    ready_for_review: "Ready for Student Review",
    processed: "Processed",
};


function formatSavedTime(value: string): string {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Saved time unavailable";
    }

    const time = date.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
    });

    if (date.toDateString() === new Date().toDateString()) {
        return `Saved at ${time}`;
    }

    const day = date.toLocaleDateString([], {
        day: "numeric",
        month: "short",
        year: "numeric",
    });

    return `Saved ${day} at ${time}`;
}

export function AdvisingCourseSelectionPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [searchParams] = useSearchParams();
    const termId = searchParams.get("termId");

    const [activeTab, setActiveTab] = useState<string | null>("mandatory");
    const [data, setData] = useState<PageData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [addingCourseId, setAddingCourseId] = useState<string | null>(null);
const [addError, setAddError] = useState<string | null>(null);
const [additionalOptions, setAdditionalOptions] =
    useState<EligibleAdditionalCoursesResponse | null>(null);
const [additionalLoading, setAdditionalLoading] = useState(true);
const [additionalError, setAdditionalError] = useState<string | null>(null);
const [additionalSearch, setAdditionalSearch] = useState("");
const [additionalAttempt, setAdditionalAttempt] = useState(0);

const loadedStudentId = data?.student.studentId;
const loadedTermId = data?.term._id;
const scheduleUpdatedAt = data?.schedule.updatedAt;
    useEffect(() => {
        let cancelled = false;

        async function load() {
            setLoading(true);
            setError(null);
            setData(null);

            try {
                if (!studentId) {
                    throw new Error("Student ID is missing.");
                }

                const [student, term] = await Promise.all([
                    getStudentById(studentId),
                    termId !== null
                        ? getTerm(termId)
                        : getActiveTerm(),
                ]);

                if (!term) {
                    throw new Error(
                        "No active academic term is configured.",
                    );
                }

                const details = await getAdvisingScheduleDetails(
    studentId,
    term._id,
);

if (!details) {
    throw new Error(
        "No advising schedule exists for this student and term. Return to the student profile to create a draft.",
    );
}

if (!cancelled) {
    setData({
        student,
        term,
        schedule: details.schedule,
        creditSummary: details.creditSummary,
        creditAllowanceError: details.creditAllowanceError,
    });
}
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Unable to load the advising schedule.",
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void load();

        return () => {
            cancelled = true;
        };
    }, [studentId, termId, attempt]);

    useEffect(() => {
        let cancelled = false;
        setAdditionalOptions(null);
        setAdditionalError(null);
        if (!loadedStudentId || !loadedTermId) {
            setAdditionalLoading(false);
            return;
        }
        const targetStudent = loadedStudentId;
        const targetTerm = loadedTermId;
        setAdditionalLoading(true);
        async function loadOptions() {
            try {
                const options = await getEligibleAdditionalCourses(targetStudent, targetTerm);
                if (!cancelled) setAdditionalOptions(options);
            } catch (err) {
                if (!cancelled) setAdditionalError(
                    err instanceof Error ? err.message : "Unable to load additional courses.",
                );
            } finally {
                if (!cancelled) setAdditionalLoading(false);
            }
        }
        void loadOptions();
        return () => { cancelled = true; };
    }, [loadedStudentId, loadedTermId, scheduleUpdatedAt, additionalAttempt]);

    const mandatoryOutstanding =
        (additionalOptions?.unselectedMandatoryCourseIds.length ?? 0) > 0;
   const selectedAdditionalIds = new Set(
    data?.schedule.additionalCourses.map((course) => course.course) ?? [],
);

const additionalCourseRows = [
    ...(additionalOptions?.courses ?? [])
        .filter((course) => !selectedAdditionalIds.has(course._id))
        .map((course) => ({
            ...course,
            isAdded: false,
        })),
    ...(data?.schedule.additionalCourses ?? []).map((course) => ({
        _id: course.course,
        courseCode: course.courseCode,
        courseName: course.courseName,
        creditHours: course.creditHours,
        recommendedSemester: null,
        isAdded: true,
    })),
].sort((a, b) => a.courseCode.localeCompare(b.courseCode));

const filteredAdditionalCourses = additionalCourseRows.filter((course) => {
    const query = additionalSearch.trim().toLowerCase();

    return (
        course.courseCode.toLowerCase().includes(query) ||
        course.courseName.toLowerCase().includes(query)
    );
});
    const selectedCourses = data
        ? [
              ...data.schedule.mandatoryCourses.map((course) => ({
                  ...course,
                  category: "Mandatory",
              })),
              ...data.schedule.additionalCourses.map((course) => ({
                  ...course,
                  category: "Additional",
              })),
          ]
        : [];

    

    const isReadOnly =
        data !== null &&
        (
            data.schedule.status !== "draft" ||
            !data.term.isActive
        );
        const selectedHours = data?.creditSummary.selectedHours ?? 0;
const baseAllowedHours = data?.creditSummary.baseAllowedHours ?? null;

const creditProgress =
    baseAllowedHours !== null && baseAllowedHours > 0
        ? Math.min(100, (selectedHours / baseAllowedHours) * 100)
        : 0;

const exceedsBase =
    baseAllowedHours !== null && selectedHours > baseAllowedHours;

async function handleAddCourse(courseId: string, category: "mandatory" | "additional") {
    if (!data || isReadOnly || addingCourseId) return;

    const targetStudentId = data.student.studentId;
    const targetTermId = data.term._id;

    setAddingCourseId(courseId);
    setAddError(null);

    try {
        const addCourse = category === "mandatory" ? addMandatoryCourse : addAdditionalCourse;
        const updatedSchedule = await addCourse(
            targetStudentId,
            targetTermId,
            courseId,
        );

        const updatedSelectedHours = [
            ...updatedSchedule.mandatoryCourses,
            ...updatedSchedule.additionalCourses,
        ].reduce((total, course) => total + course.creditHours, 0);

        setData((current) => {
            if (
                !current ||
                current.student.studentId !== targetStudentId ||
                current.term._id !== targetTermId
            ) {
                return current;
            }

            return {
                ...current,
                schedule: updatedSchedule,
                creditSummary: {
                    ...current.creditSummary,
                    selectedHours: updatedSelectedHours,
                },
            };
        });
    } catch (err) {
        setAddError(
            err instanceof Error
                ? err.message
                : "Unable to add the course.",
        );
    } finally {
        setAddingCourseId(null);
    }
}
    return (
        <Stack gap={24}>
            {/* Keep back navigation close to the page heading. */}
            <Stack gap={8}>
                <Button
                    component={Link}
                    to={`/advising-students/${encodeURIComponent(
                        studentId ?? "",
                    )}`}
                    variant="subtle"
                    color="gray"
                    size="compact-sm"
                    leftSection={<IconArrowLeft size={16} />}
                    styles={{ root: { paddingLeft: 0 } }}
                    style={{ alignSelf: "flex-start" }}
                >
                    Back to Student
                </Button>

                <Stack gap={4}>
                    <AppHeader
                        title="Create advising schedule."
                        subtitle="A thoughtful course plan starts with the essentials."
                    />

                    {data ? (
                        <Group gap={8}>
                            <Text size="sm" fw={600}>
                                {data.student.fullName}
                            </Text>

                            <Text size="sm" c="dimmed">
                                · {data.student.studentId}
                            </Text>
                            <Text size="sm" c="dimmed">
    · Semester {data.student.currentSemester}
</Text>
                            <Text size="sm" c="dimmed">
                                · {data.term.name}
                            </Text>
                        </Group>
                    ) : (
                        <Text size="sm" c="dimmed">
                            Advising schedule · {studentId ?? ""}
                        </Text>
                    )}
                </Stack>
            </Stack>

            {loading ? (
                <Group justify="center" py={60}>
                    <Loader color="brand" />

                    <Text size="sm" c="dimmed">
                        Loading advising schedule…
                    </Text>
                </Group>
            ) : error ? (
                <Alert color="red" title="Unable to load schedule">
                    <Stack gap="sm">
                        <Text size="sm">{error}</Text>

                        <Button
                            variant="light"
                            color="red"
                            size="compact-sm"
                            onClick={() =>
                                setAttempt((value) => value + 1)
                            }
                            style={{ alignSelf: "flex-start" }}
                        >
                            Retry
                        </Button>
                    </Stack>
                </Alert>
            ) : data ? (
                <>
                    {/* Stage indicator */}
                    <Group
                        gap="sm"
                        pb="md"
                        style={{
                            borderBottom:
                                "1px solid var(--mantine-color-gray-3)",
                        }}
                    >
                        <Badge
                            color="brand"
                            variant="light"
                            size="lg"
                            radius="sm"
                            tt="none"
                        >
                            1 · Courses
                        </Badge>

                        <IconChevronRight size={14} color="gray" />

                        <Text size="sm" c="dimmed">
                            2 · Slots
                        </Text>

                        <IconChevronRight size={14} color="gray" />

                        <Text size="sm" c="dimmed">
                            3 · Review
                        </Text>
                    </Group>

                    {isReadOnly && (
                        <Alert color="blue" title="Read-only schedule">
                            {data.schedule.status !== "draft"
                                ? "This schedule is no longer a draft and cannot be edited here."
                                : "This academic term is inactive. You can view the saved draft."}
                        </Alert>
                    )}

                    <Grid align="flex-start">
                        {/* Available courses */}
                        <Grid.Col span={{ base: 12, lg: 7 }}>
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-2)",
                                }}
                            >
                                <Stack gap="md">
                                    <Box>
                                        <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb={10} style={{ letterSpacing: 1.6 }}>
                                            Course selection
                                        </Text>
                                        <Title order={3}>
                                            {activeTab === "additional"
                                                ? "Choose additional courses"
                                                : "Start with mandatory courses"}
                                        </Title>

                                        <Text
                                            size="sm"
                                            c="dimmed"
                                            mt={4}
                                        >
                                            {activeTab === "additional"
                                                ? "Add eligible courses within the remaining credit allowance."
                                                : "Failed and unattended courses must be addressed first."}
                                        </Text>
                                    </Box>

                               {isReadOnly ? (
    <Text size="sm" c="dimmed">
        View the saved courses in Selected Courses.
        Course selection is unavailable for this schedule.
    </Text>
) : (
    <Stack gap="sm">
        {addError && (
            <Alert
                color="red"
                title="Course could not be added"
                withCloseButton
                onClose={() => setAddError(null)}
            >
                {addError}
            </Alert>
        )}

        <Tabs value={activeTab} onChange={setActiveTab} color="brand" keepMounted={false}
            styles={{
                list: { borderColor: "#e3e7ef", gap: 24 },
                tab: { padding: "16px 0", fontWeight: 600, fontSize: 15 },
                panel: { paddingTop: 20 },
            }}
        >
            <Tabs.List>
                <Tabs.Tab value="mandatory"
                    style={{ color: activeTab === "mandatory" ? "var(--mantine-color-brand-7)" : "var(--mantine-color-gray-6)" }}
                >Mandatory</Tabs.Tab>
                <Tabs.Tab value="additional"
                    style={{ color: activeTab === "additional" ? "var(--mantine-color-brand-7)" : "var(--mantine-color-gray-6)" }}
                    rightSection={mandatoryOutstanding ? <IconLock size={14} /> : undefined}
                >Additional courses</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value="mandatory">
        <MandatoryCoursesCard
            key={data.student.studentId}
            studentId={data.student.studentId}
            selectedCourseIds={data.schedule.mandatoryCourses.map(
                (course) => course.course,
            )}
            addingCourseId={addingCourseId}
            selectionDisabled={
                baseAllowedHours === null || addingCourseId !== null
            }
            onAdd={(courseId) => {
                void handleAddCourse(courseId, "mandatory");
            }}
        />
            </Tabs.Panel>
            <Tabs.Panel value="additional">
                <Stack gap="md">
                    {additionalLoading ? (
                        <Group justify="center" py={40}>
                            <Loader size="sm" color="brand" />
                            <Text size="sm" c="dimmed">Loading eligible courses…</Text>
                        </Group>
                    ) : additionalError ? (
                        <Alert color="red" title="Unable to load courses">
                            <Text size="sm">{additionalError}</Text>
                            <Button mt="sm" size="compact-sm" variant="light"
                                onClick={() => setAdditionalAttempt((value) => value + 1)}
                            >Retry</Button>
                        </Alert>
                    ) : (
                        <>
                            {mandatoryOutstanding && (
                                <Alert color="orange" title="Mandatory courses first">
                                    Address remaining mandatory courses before adding additional courses.
                                </Alert>
                            )}
                            <TextInput
                                aria-label="Search additional courses"
                                placeholder="Search course name or code"
                                leftSection={<IconSearch size={17} />}
                                value={additionalSearch}
                                onChange={(event) => setAdditionalSearch(event.currentTarget.value)}
                                radius="md" size="md"
                            />
                            <Table.ScrollContainer minWidth={440}>
                                <Table verticalSpacing="lg" horizontalSpacing="md"
                                    styles={{ th: { color: "#8894a8", fontSize: 11,
                                        textTransform: "uppercase", letterSpacing: 1,
                                        background: "#f7f9fc", paddingTop: 10, paddingBottom: 10 },
                                        td: { borderColor: "#edf0f5" } }}
                                >
                                    <Table.Thead><Table.Tr>
                                        <Table.Th>Course</Table.Th>
                                        <Table.Th ta="right">Credit hrs</Table.Th>
                                        <Table.Th ta="right">Action</Table.Th>
                                    </Table.Tr></Table.Thead>
                                    <Table.Tbody>
                                        {filteredAdditionalCourses.map((course) => {
                                           const reason = course.isAdded
                                            ? null
                                            : mandatoryOutstanding
                                            ? "Address mandatory courses first."
                                            : baseAllowedHours === null
                                                ? "Credit allowance is unavailable."
                                                : selectedHours + course.creditHours > baseAllowedHours
                                                ? "This course exceeds the remaining base allowance."
                                                : null;
                                                                                    return (
                                                <Table.Tr
                                                key={course._id}
                                                style={{ backgroundColor: course.isAdded ? "#f7f9fc" : undefined, }}>
                                                    <Table.Td>
                                                        <Text size="sm" fw={700}>{course.courseCode}</Text>
                                                        <Text size="sm" c="dimmed" mt={4}>{course.courseName}</Text>
                                                      {course.recommendedSemester !== null && (
                                                        <Text size="xs" c="dimmed" mt={5}>
                                                            Semester {course.recommendedSemester}
                                                        </Text>
                                                    )}
                                                    </Table.Td>
                                                    <Table.Td ta="right"><Text fw={600}>{course.creditHours}</Text></Table.Td>
                                                    <Table.Td ta="right">
                                                        <Tooltip label={reason ?? ""} disabled={!reason} withArrow>
                                                            <span style={{ display: "inline-block" }}>
                                                                                                                        <Button
                                                            variant="light"
                                                            color="brand"
                                                            radius="md"
                                                            size="compact-sm"
                                                            loading={!course.isAdded && addingCourseId === course._id}
                                                            disabled={
                                                                course.isAdded ||
                                                                reason !== null ||
                                                                addingCourseId !== null
                                                            }
                                                            styles={{
                                                                root: course.isAdded
                                                                    ? {
                                                                        backgroundColor: "#eaf2ff",
                                                                        color: "#527cb5",
                                                                        opacity: 1,
                                                                    }
                                                                    : undefined,
                                                            }}
                                                            onClick={() => {
                                                                void handleAddCourse(course._id, "additional");
                                                            }}
                                                        >
                                                            {course.isAdded ? "✓ Added" : "Add"}
                                                        </Button>
                                                            </span>
                                                        </Tooltip>
                                                    </Table.Td>
                                                </Table.Tr>
                                            );
                                        })}
                                    </Table.Tbody>
                                </Table>
                            </Table.ScrollContainer>
                            {filteredAdditionalCourses.length === 0 && (
                                <Stack gap={4} py="xl" align="center">
                                    <Text size="sm" fw={600}>{additionalSearch.trim()
                                        ? "No matching courses" : "No eligible additional courses"}</Text>
                                    <Text size="sm" c="dimmed">
                                        {additionalSearch.trim()
                                            ? "Try another course name or code."
                                            : "No additional courses are available for this student and term."}
                                    </Text>
                                </Stack>
                            )}
                        </>
                    )}
                </Stack>
            </Tabs.Panel>
        </Tabs>
    </Stack>
)}
                                </Stack>
                            </Paper>
                        </Grid.Col>

                        {/* Selected courses */}
                        <Grid.Col span={{ base: 12, lg: 5 }}>
                            <Paper
                                radius={24}
                                p="xl"
                                withBorder
                                style={{
                                    borderColor:
                                        "var(--mantine-color-gray-2)",
                                }}
                            >
                                <Stack gap="md">
                                    <Group
                                        justify="space-between"
                                        align="center"
                                        gap="sm"
                                    >
                                        <Title order={4}>
                                            Draft courses
                                        </Title>

                                        <Badge
                                            variant="light"
                                            color={
                                                data.schedule.status ===
                                                "processed"
                                                    ? "green"
                                                    : "brand"
                                            }
                                            tt="none"
                                        >
                                            {
                                                statusLabels[
                                                    data.schedule.status
                                                ]
                                            }
                                        </Badge>
                                    </Group>

                                    <Text size="sm" c="dimmed">
                                        {selectedCourses.length}{" "}
                                        {selectedCourses.length === 1
                                            ? "course"
                                            : "courses"}{" "}
                                        selected
                                    </Text>
<Stack gap="sm">
    <Box
        p={22}
        style={{
            background: "var(--mantine-color-brand-0)",
            border: "1px solid var(--mantine-color-brand-1)",
            borderRadius: 18,
        }}
    >
        <Stack gap="sm">
            <Text
                size="xs"
                fw={700}
                c="brand.8"
                tt="uppercase"
            >
                Selected / Base Allowance
            </Text>

            <Group
                justify="space-between"
                align="flex-end"
                gap="sm"
            >
                <Group gap={4} align="baseline">
                    <Text
                        fz={36}
                        fw={700}
                        lh={1}
                        style={{ letterSpacing: "-1px" }}
                    >
                        {selectedHours}
                    </Text>

                    <Text fz={24} fw={600} c="dimmed" lh={1}>
                        / {baseAllowedHours ?? "—"}
                    </Text>

                    <Text size="xs" c="dimmed">
                        credit hrs
                    </Text>
                </Group>

                {baseAllowedHours !== null && (
                    <Text
                        size="xs"
                        fw={500}
                        c={exceedsBase ? "orange.8" : "brand.8"}
                    >
                        {exceedsBase
                            ? `${selectedHours - baseAllowedHours} hrs over base`
                            : selectedHours === baseAllowedHours
                              ? "Base allowance reached"
                              : `${baseAllowedHours - selectedHours} hrs remaining `}
                    </Text>
                )}
            </Group>

            {baseAllowedHours !== null && (
                <Box
                    role="progressbar"
                    aria-label="Selected credits against base allowance"
                    aria-valuemin={0}
                    aria-valuemax={baseAllowedHours}
                    aria-valuenow={Math.min(
                        selectedHours,
                        baseAllowedHours,
                    )}
                    aria-valuetext={`${selectedHours} selected out of ${baseAllowedHours} base allowed credit hours`}
                    mt={4}
                    style={{
                        height: 6,
                        borderRadius: 999,
                        overflow: "hidden",
                        background: "var(--mantine-color-brand-1)",
                    }}
                >
                    <Box
                        style={{
                            width: `${creditProgress}%`,
                            height: "100%",
                            borderRadius: 999,
                            background: exceedsBase
                                ? "var(--mantine-color-orange-6)"
                                : "var(--mantine-color-brand-5)",
                            transition: "width 180ms ease",
                        }}
                    />
                </Box>
            )}

            <Group
                justify="space-between"
                gap={6}
                align="flex-start"
            >
                <Text size="xs" c="dimmed">
                    Base {baseAllowedHours ?? "—"} hrs
                </Text>

                <Text size="xs" c="dimmed">
                    {data.creditSummary.isOnProbation === true
                        ? "Probation · No increases permitted"
                        : "Before any extra-hour allowance"}
                </Text>
            </Group>
        </Stack>
    </Box>

    {data.creditSummary.isOnProbation === true && (
        <Text size="xs" c="orange.8">
            The standard allowance is reduced by 25% and rounded up.
        </Text>
    )}

    {data.creditAllowanceError && (
        <Alert color="orange" title="Allowance unavailable">
            {data.creditAllowanceError}
        </Alert>
    )}
</Stack>

                                    <Divider />

                                    {selectedCourses.length === 0 ? (
                                        <Stack gap={4}>
                                            <Text size="sm" fw={500}>
                                                No courses selected
                                            </Text>

                                            <Text size="sm" c="dimmed">
                                                {isReadOnly
                                                    ? "This schedule contains no saved courses."
                                                    : "Start by selecting mandatory courses."}
                                            </Text>
                                        </Stack>
                                    ) : (
                                        <Stack gap="sm">
                                            {selectedCourses.map(
                                                (course) => (
                                                    <Group
                                                        key={course.course}
                                                        justify="space-between"
                                                        align="flex-start"
                                                        wrap="nowrap"
                                                    >
                                                        <Box
                                                            style={{
                                                                minWidth: 0,
                                                            }}
                                                        >
                                                            <Text
                                                                size="sm"
                                                                fw={600}
                                                            >
                                                                {
                                                                    course.courseCode
                                                                }
                                                            </Text>

                                                            <Text
                                                                size="sm"
                                                                c="dimmed"
                                                            >
                                                                {
                                                                    course.courseName
                                                                }
                                                            </Text>

                                                            <Text
                                                                size="xs"
                                                                c="dimmed"
                                                            >
                                                                {
                                                                    course.category
                                                                }
                                                            </Text>
                                                        </Box>

                                                        <Text
                                                            size="sm"
                                                            style={{
                                                                whiteSpace:
                                                                    "nowrap",
                                                            }}
                                                        >
                                                            {
                                                                course.creditHours
                                                            }{" "}
                                                            hrs
                                                        </Text>
                                                    </Group>
                                                ),
                                            )}
                                        </Stack>
                                    )}

                                    <Divider />

                                    <Tooltip
                                        label={new Date(
                                            data.schedule.updatedAt,
                                        ).toLocaleString()}
                                        withArrow
                                    >
                                        <Text
                                            size="xs"
                                            c="dimmed"
                                            tabIndex={0}
                                            style={{
                                                alignSelf: "flex-start",
                                            }}
                                        >
                                            {formatSavedTime(
                                                data.schedule.updatedAt,
                                            )}
                                        </Text>
                                    </Tooltip>
                                </Stack>
                            </Paper>
                        </Grid.Col>
                    </Grid>
                </>
            ) : null}
        </Stack>
    );
}