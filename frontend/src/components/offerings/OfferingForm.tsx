
import { useEffect, useState } from "react";
import {
    Alert,
    Box,
    Button,
    Divider,
    Group,
    Loader,
    Modal,
    NumberInput,
    Paper,
    MultiSelect,
    Select,
    SimpleGrid,
    Stack,
    Text,
    TextInput,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconPlus,
} from "@tabler/icons-react";

import {
    listCourses,
    type Course,
} from "../../api/courses";

import {
    listTerms,
    type Term,
} from "../../api/terms";

import {
    getInstructors,
    type UserRow,
} from "../../api/students";

import type { CourseOffering } from "../../api/offerings";

type OfferingFormData = Omit<CourseOffering, "_id">;

interface OfferingFormProps {
    initialData?: CourseOffering;
    onSubmit: (data: OfferingFormData) => Promise<void> | void;
    isLoading?: boolean;
}

type SlotType = "Lecture" | "Tutorial" | "Lab";

type SlotDay =
    | "Saturday"
    | "Sunday"
    | "Monday"
    | "Tuesday"
    | "Wednesday"
    | "Thursday";

type CourseWithHours = Course & {
    lectureHours?: number | null;
    tutorialHours?: number | null;
    labHours?: number | null;
    credits?: number | null;
};

type FormSlot = {
    id: string;
    type: SlotType;
    groupNumber: string;
    day: SlotDay;
    startTime: string;
    endTime: string;
    room: string;
    maxCapacity: number;
    assignedCount: number;
};

const HOURS_PER_SLOT = 2;

const DAYS: SlotDay[] = [
    "Saturday",
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
];

function createSlot(type: SlotType, groupNumber: string): FormSlot {
    return {
        id: crypto.randomUUID().replace(/-/g, "").slice(0, 24),
        type,
        groupNumber,
        day: "Saturday",
        startTime: "",
        endTime: "",
        room: "",
        maxCapacity: 30,
        assignedCount: 0,
    };
}

function getSlotCount(hours: number | null | undefined): number {
    const validHours =
        typeof hours === "number" && Number.isFinite(hours) && hours > 0
            ? hours
            : 0;

    return Math.ceil(validHours / HOURS_PER_SLOT);
}

function getTutorialSlotCount(course: CourseWithHours): number {
    const lectureHours = course.lectureHours ?? 0;
    const tutorialHours = course.tutorialHours ?? 0;
    const labHours = course.labHours ?? 0;

    // If all hour values are zero, generate one tutorial by default.
    if (lectureHours === 0 && tutorialHours === 0 && labHours === 0) {
        return course.credits !== undefined && course.credits !== null ? course.credits / 2 : 0;
    }

    // If lecture, tutorial, and lab are all present, use one tutorial.
    const allTypesPresent =
        lectureHours > 0 &&
        tutorialHours > 0 &&
        labHours > 0;

    return allTypesPresent ? 1 : getSlotCount(tutorialHours);
}

function validateSharedSlotCapacity(slots: FormSlot[]): string | null {
    const sessions = new Map<
        string,
        { maxCapacity: number; assignedCount: number; groups: Set<string> }
    >();

    for (const slot of slots) {
        const key = [
            slot.type,
            slot.room.trim().toLowerCase(),
            slot.day,
            slot.startTime,
            slot.endTime,
        ].join("|");

        const session = sessions.get(key);

        if (!session) {
            sessions.set(key, {
                maxCapacity: slot.maxCapacity,
                assignedCount: slot.assignedCount,
                groups: new Set([slot.groupNumber]),
            });
            continue;
        }

        if (session.groups.has(slot.groupNumber)) {
            return `Group ${slot.groupNumber} has duplicate ${slot.type.toLowerCase()} slots at ${slot.startTime}-${slot.endTime} in ${slot.room}.`;
        }

        if (session.maxCapacity !== slot.maxCapacity) {
            return `Groups sharing ${slot.type.toLowerCase()} slots in ${slot.room} must have the same maximum capacity.`;
        }

        session.groups.add(slot.groupNumber);
        session.assignedCount += slot.assignedCount;

        if (session.assignedCount > session.maxCapacity) {
            return `Groups sharing ${slot.type.toLowerCase()} slots in ${slot.room} have ${session.assignedCount} assigned students, exceeding the capacity of ${session.maxCapacity}.`;
        }
    }

    return null;
}

export default function OfferingForm({
    initialData,
    onSubmit,
    isLoading = false,
}: OfferingFormProps) {
    const [courses, setCourses] = useState<CourseWithHours[]>([]);
    const [terms, setTerms] = useState<Term[]>([]);

    const [loadingOptions, setLoadingOptions] = useState(true);
    const [optionsError, setOptionsError] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const [course, setCourse] = useState(initialData?.course ?? "");
    const [term, setTerm] = useState(initialData?.term ?? "");
    const [assignedInstructors, setAssignedInstructors] = useState<string[]>(
        initialData?.assignedInstructors ?? [],
    );
    const [eligibleGroups, setEligibleGroups] = useState<[string, number][]>(
        initialData?.eligibleGroups ?? [],
    );
    const [newMajor, setNewMajor] = useState("");
    const [newSemester, setNewSemester] = useState<string | number>("");
    const [isPublished] = useState(
        initialData?.isPublished ?? false,
    );
    const [instructorsOptions, setInstructorsOptions] = useState<{ value: string; label: string }[]>([]);

    const [slots, setSlots] = useState<FormSlot[]>(
        initialData?.slots?.map((slot) => ({
            id: slot.id,
            type: slot.type,
            groupNumber: slot.groupNumber,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            room: slot.room,
            maxCapacity: slot.maxCapacity,
            assignedCount: slot.assignedCount,
        })) ?? [],
    );

    const [addSlotModalOpened, setAddSlotModalOpened] = useState(false);
    const [newGroupNumber, setNewGroupNumber] = useState<string | number>("");
    const [generatingSlots, setGeneratingSlots] = useState(false);

    useEffect(() => {
        let active = true;

        const loadOptions = async () => {
            try {
                setLoadingOptions(true);
                setOptionsError(null);

                const [courseData, termData, instructorData] = await Promise.all([
                    listCourses(),
                    listTerms(),
                    getInstructors(),
                ]);

                if (!active) return;

                setCourses(courseData as CourseWithHours[]);
                setTerms(termData);

                const instructors = instructorData
                    .filter(
                        (u: UserRow) =>
                            (u.role === "Instructor" || u.role === "Advisor") &&
                            u.isActive !== false,
                    )
                    .map((u: UserRow) => ({ value: String(u.id), label: u.fullName }));
                setInstructorsOptions(instructors);
            } catch (err: unknown) {
                if (!active) return;

                setOptionsError(
                    err instanceof Error
                        ? err.message
                        : "Failed to load courses, academic terms, or instructors",
                );
            } finally {
                if (active) {
                    setLoadingOptions(false);
                }
            }
        };

        void loadOptions();

        return () => {
            active = false;
        };
    }, []);

    const selectedCourse = courses.find((item) => item._id === course);

    const courseOptions = courses.map((item) => ({
        value: item._id,
        label: `${item.courseCode} — ${item.courseName}`,
    }));

    const termOptions = terms.map((item) => ({
        value: item._id,
        label: `${item.name} (${item.academicYear})`,
    }));

    const updateSlot = (index: number, changes: Partial<FormSlot>) => {
        setSlots((current) =>
            current.map((slot, slotIndex) =>
                slotIndex === index
                    ? { ...slot, ...changes }
                    : slot,
            ),
        );
    };

    const handleAddEligibleGroup = () => {
        const major = newMajor.trim();
        const semester = Number(newSemester);

        if (!major) {
            setError("Please enter a major.");
            return;
        }

        if (
            newSemester === "" ||
            !Number.isInteger(semester) ||
            semester < 1 || semester > 10
        ) {
            setError("Please enter a valid positive semester number.");
            return;
        }

        const alreadyExists = eligibleGroups.some(
            ([existingMajor, existingSemester]) =>
                existingMajor.toLowerCase() === major.toLowerCase() &&
                existingSemester === semester,
        );

        if (alreadyExists) {
            setError("This major and semester combination already exists.");
            return;
        }

        setError(null);
        setEligibleGroups((current) => [...current, [major, semester]]);
        setNewMajor("");
        setNewSemester("");
    };

    const openAddSlotModal = () => {
        setError(null);

        if (!course) {
            setError("Please select a course before adding a group.");
            return;
        }

        setNewGroupNumber("");
        setAddSlotModalOpened(true);
    };

    const handleGenerateSlots = () => {
        setError(null);

        if (!selectedCourse) {
            setError("Please select a valid course first.");
            return;
        }

        const groupNumber = String(newGroupNumber).trim();

        if (!groupNumber || !/^\d+$/.test(groupNumber) || Number(groupNumber) < 1) {
            setError("Enter a valid positive group number.");
            return;
        }

        const groupAlreadyExists = slots.some(
            (slot) => slot.groupNumber === groupNumber,
        );

        if (groupAlreadyExists) {
            setError(
                `Group ${groupNumber} already has slots. Choose a different group number.`,
            );
            return;
        }

        const lectureCount = getSlotCount(selectedCourse.lectureHours);
        const tutorialCount = getTutorialSlotCount(selectedCourse);
        const labCount = getSlotCount(selectedCourse.labHours);

        const totalSlots = lectureCount + tutorialCount + labCount;

        if (totalSlots === 0) {
            setError(
                "This course has no lecture, tutorial, or lab hours configured. Update the course before adding a group.",
            );
            return;
        }

        const generatedSlots: FormSlot[] = [
            ...Array.from(
                { length: lectureCount },
                () => createSlot("Lecture", groupNumber),
            ),
            ...Array.from(
                { length: tutorialCount },
                () => createSlot("Tutorial", groupNumber),
            ),
            ...Array.from(
                { length: labCount },
                () => createSlot("Lab", groupNumber),
            ),
        ];

        setGeneratingSlots(true);

        setSlots((current) => [...current, ...generatedSlots]);

        setGeneratingSlots(false);
        setAddSlotModalOpened(false);
        setNewGroupNumber("");
    };

    const handleSubmit = async () => {
        setError(null);

        if (!course) {
            setError("Please select a course.");
            return;
        }

        if (!term) {
            setError("Please select an academic term.");
            return;
        }

        if (assignedInstructors.length === 0) {
            setError("Please add at least one assigned instructor.");
            return;
        }

        if (eligibleGroups.length === 0) {
            setError("Please add at least one eligible major and semester.");
            return;
        }

        if (
            eligibleGroups.some(
                ([major, semester]) =>
                    !major.trim() ||
                    !Number.isInteger(semester) ||
                    semester < 1 ||
                    semester > 10
            )
        ) {
            setError("Every eligible group must have a valid major and semester.");
            return;
        }

        if (slots.length === 0) {
            setError("Add at least one group before creating the offering.");
            return;
        }

        for (let i = 0; i < slots.length; i++) {
            const slot = slots[i];

            if (!slot.groupNumber.trim()) {
                setError(`Slot #${i + 1} is missing its group number.`);
                return;
            }

            if (!slot.room.trim()) {
                setError(`Please enter a room for Slot #${i + 1}.`);
                return;
            }

            if (!slot.startTime || !slot.endTime) {
                setError(
                    `Please enter both start and end times for Slot #${i + 1}.`,
                );
                return;
            }

            if (slot.startTime >= slot.endTime) {
                setError(
                    `End time must be after start time for Slot #${i + 1}.`,
                );
                return;
            }

            if (slot.maxCapacity < 0) {
                setError(
                    `Maximum capacity cannot be negative for Slot #${i + 1}.`,
                );
                return;
            }

            if (slot.assignedCount < 0) {
                setError(
                    `Assigned count cannot be negative for Slot #${i + 1}.`,
                );
                return;
            }

            if (slot.assignedCount > slot.maxCapacity) {
                setError(
                    `Assigned count cannot exceed maximum capacity for Slot #${i + 1}.`,
                );
                return;
            }
        }

        const sharedCapacityError = validateSharedSlotCapacity(slots);

        if (sharedCapacityError) {
            setError(sharedCapacityError);
            return;
        }

        const data: OfferingFormData = {
            course,
            term,
            assignedInstructors,
            eligibleGroups,
            isPublished,
            slots: slots.map((slot) => ({ ...slot })),
        };

        await onSubmit(data);
    };

    if (loadingOptions) {
        return (
            <Stack align="center" py="xl">
                <Loader size="sm" />
                <Text size="sm" c="dimmed">
                    Loading courses and academic terms...
                </Text>
            </Stack>
        );
    }

    return (
        <Stack gap="lg">
            {optionsError && (
                <Alert
                    color="red"
                    icon={<IconAlertCircle size={18} />}
                    title="Unable to load options"
                >
                    {optionsError}
                </Alert>
            )}

            {error && (
                <Alert
                    color="red"
                    icon={<IconAlertCircle size={18} />}
                    title="Please check the form"
                    withCloseButton
                    onClose={() => setError(null)}
                >
                    {error}
                </Alert>
            )}

            <Box>
                <Text fw={600} size="md">
                    General Information
                </Text>
                <Text size="sm" c="dimmed" mt={2}>
                    Select the catalogue course and academic term for this
                    offering.
                </Text>
            </Box>

            <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <Select
                    label="Course"
                    placeholder="Select a course"
                    searchable
                    clearable
                    required
                    value={course}
                    onChange={(value) => setCourse(value ?? "")}
                    data={courseOptions}
                    disabled={isLoading || slots.length > 0}
                    nothingFoundMessage="No courses found"
                />

                <Select
                    label="Academic Term"
                    placeholder="Select an academic term"
                    searchable
                    clearable
                    required
                    value={term}
                    onChange={(value) => setTerm(value ?? "")}
                    data={termOptions}
                    disabled={isLoading}
                    nothingFoundMessage="No academic terms found"
                />
            </SimpleGrid>

            {slots.length > 0 && (
                <Text size="xs" c="dimmed">
                    The course cannot be changed after slots have been
                    generated, because the required slot types and counts
                    depend on the selected course.
                </Text>
            )}

            <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <MultiSelect
                    label="Assigned Instructors"
                    placeholder="Select instructors"
                    required
                    searchable
                    clearable
                    value={assignedInstructors}
                    onChange={setAssignedInstructors}
                    data={instructorsOptions}
                    disabled={isLoading}
                />

                <Stack gap="xs">
                    <Text fw={500} size="sm">
                        Eligible Major / Semester
                    </Text>

                    <Group align="flex-end" grow>
                        <TextInput
                            label="Major"
                            placeholder="e.g. MET"
                            required
                            value={newMajor}
                            onChange={(event) => setNewMajor(event.currentTarget.value)}
                            disabled={isLoading}
                        />

                        <NumberInput
                            label="Semester"
                            placeholder="e.g. 7"
                            required
                            min={1}
                            allowDecimal={false}
                            allowNegative={false}
                            value={newSemester}
                            onChange={setNewSemester}
                            disabled={isLoading}
                        />

                        <Button
                            onClick={handleAddEligibleGroup}
                            disabled={isLoading}
                        >
                            Add
                        </Button>
                    </Group>

                    {eligibleGroups.length === 0 ? (
                        <Text size="sm" c="dimmed">
                            No eligible major/semester combinations added.
                        </Text>
                    ) : (
                        <Stack gap="xs">
                            {eligibleGroups.map(([major, semester], index) => (
                                <Group
                                    key={`${major}-${semester}`}
                                    justify="space-between"
                                >
                                    <Text size="sm">
                                        {major} — Semester {semester}
                                    </Text>

                                    <Button
                                        variant="subtle"
                                        color="red"
                                        size="xs"
                                        onClick={() =>
                                            setEligibleGroups((current) =>
                                                current.filter((_, i) => i !== index),
                                            )
                                        }
                                        disabled={isLoading}
                                    >
                                        Remove
                                    </Button>
                                </Group>
                            ))}
                        </Stack>
                    )}
                </Stack>
            </SimpleGrid>

            <Divider />

            <Box>
                <Group justify="space-between" mb="xs">
                    <Box>
                        <Text fw={600} size="md">
                            Slots
                        </Text>
                        <Text size="sm" c="dimmed" mt={2}>
                            Add a group to automatically generate its required
                            lecture, tutorial, and lab slots.
                        </Text>
                    </Box>

                    <Button
                        variant="light"
                        leftSection={<IconPlus size={16} />}
                        onClick={openAddSlotModal}
                        disabled={isLoading || !!optionsError}
                    >
                        Add Slot
                    </Button>
                </Group>
            </Box>

            {slots.length === 0 ? (
                <Paper withBorder radius="md" p="lg">
                    <Text size="sm" c="dimmed" ta="center">
                        No slots have been added. Click Add Slot to choose a
                        group number and generate its slots.
                    </Text>
                </Paper>
            ) : (
                <Stack gap="md">
                    {slots.map((slot, index) => (
                        <Paper
                            key={slot.id}
                            withBorder
                            radius="md"
                            p="md"
                        >
                            <Stack gap="md">
                                <Group justify="space-between">
                                    <Box>
                                        <Text fw={600}>
                                            {slot.type} — Group {slot.groupNumber}
                                        </Text>
                                        <Text size="xs" c="dimmed">
                                            Slot #{index + 1}
                                        </Text>
                                    </Box>
                                </Group>

                                <SimpleGrid cols={{ base: 1, sm: 3 }}>
                                    <TextInput
                                        label="Type"
                                        value={slot.type}
                                        readOnly
                                        disabled
                                    />

                                    <TextInput
                                        label="Group"
                                        value={slot.groupNumber}
                                        readOnly
                                        disabled
                                    />

                                    <Select
                                        label="Day"
                                        data={DAYS}
                                        required
                                        value={slot.day}
                                        onChange={(value) =>
                                            updateSlot(index, {
                                                day: (value as SlotDay) ?? "Saturday",
                                            })
                                        }
                                        disabled={isLoading}
                                    />
                                </SimpleGrid>

                                <SimpleGrid cols={{ base: 1, sm: 3 }}>
                                    <TextInput
                                        label="Room"
                                        placeholder="e.g. H3"
                                        required
                                        value={slot.room}
                                        onChange={(event) =>
                                            updateSlot(index, {
                                                room: event.currentTarget.value,
                                            })
                                        }
                                        disabled={isLoading}
                                    />

                                    <TextInput
                                        label="Start Time"
                                        type="time"
                                        required
                                        value={slot.startTime}
                                        onChange={(event) =>
                                            updateSlot(index, {
                                                startTime: event.currentTarget.value,
                                            })
                                        }
                                        disabled={isLoading}
                                    />

                                    <TextInput
                                        label="End Time"
                                        type="time"
                                        required
                                        value={slot.endTime}
                                        onChange={(event) =>
                                            updateSlot(index, {
                                                endTime: event.currentTarget.value,
                                            })
                                        }
                                        disabled={isLoading}
                                    />
                                </SimpleGrid>

                                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                                    <NumberInput
                                        label="Maximum Capacity"
                                        required
                                        min={0}
                                        value={slot.maxCapacity}
                                        onChange={(value) =>
                                            updateSlot(index, {
                                                maxCapacity:
                                                    typeof value === "number"
                                                        ? value
                                                        : 0,
                                            })
                                        }
                                        disabled={isLoading}
                                    />

                                    <NumberInput
                                        label="Assigned Count"
                                        required
                                        min={0}
                                        value={slot.assignedCount}
                                        onChange={(value) =>
                                            updateSlot(index, {
                                                assignedCount:
                                                    typeof value === "number"
                                                        ? value
                                                        : 0,
                                            })
                                        }
                                        disabled={isLoading}
                                    />
                                </SimpleGrid>
                            </Stack>
                        </Paper>
                    ))}
                </Stack>
            )}

            <Group justify="flex-end" mt="sm">
                <Button
                    onClick={handleSubmit}
                    loading={isLoading}
                    disabled={loadingOptions || !!optionsError}
                >
                    {initialData ? "Save Changes" : "Create Offering"}
                </Button>
            </Group>

            <Modal
                opened={addSlotModalOpened}
                onClose={() => setAddSlotModalOpened(false)}
                title="Add Group Slots"
                centered
            >
                <Stack gap="md">
                    <Text size="sm" c="dimmed">
                        {selectedCourse
                            ? `Choose a group number for ${selectedCourse.courseCode}. The required lecture, tutorial, and lab slots will be generated automatically.`
                            : "Select a course first."}
                    </Text>

                    <NumberInput
                        label="Group Number"
                        placeholder="e.g. 1"
                        min={1}
                        allowDecimal={false}
                        allowNegative={false}
                        required
                        value={newGroupNumber}
                        onChange={setNewGroupNumber}
                    />

                    {selectedCourse && (
                        <Paper withBorder radius="md" p="sm">
                            <Text size="sm" fw={600} mb="xs">
                                Slots to generate
                            </Text>
                            <Text size="sm">
                                Lectures:{" "}
                                {getSlotCount(selectedCourse.lectureHours)}
                            </Text>

                            <Text size="sm">
                                Tutorials: {getTutorialSlotCount(selectedCourse)}
                            </Text>

                            <Text size="sm">
                                Labs:{" "}
                                {getSlotCount(selectedCourse.labHours)}
                            </Text>
                        </Paper>
                    )}

                    <Group justify="flex-end">
                        <Button
                            variant="default"
                            onClick={() => setAddSlotModalOpened(false)}
                        >
                            Cancel
                        </Button>

                        <Button
                            onClick={handleGenerateSlots}
                            loading={generatingSlots}
                            disabled={!selectedCourse}
                        >
                            Generate Slots
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
}
