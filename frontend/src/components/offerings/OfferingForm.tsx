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
    Tooltip,
} from "@mantine/core";
import { IconAlertCircle, IconLock, IconPlus } from "@tabler/icons-react";

import { listCourses, type Course } from "../../api/courses";

import { listTerms, type Term } from "../../api/terms";

import { getInstructors, type UserRow } from "../../api/students";

import type { CourseOffering } from "../../api/offerings";
import { ADVISING_SCHEDULE_SLOTS, findAdvisingScheduleSlot } from "../advisingScheduleSlots.ts";

type OfferingFormData = Omit<CourseOffering, "_id">;

interface OfferingFormProps {
    initialData?: CourseOffering;
    lockedCourseLabel?: string;
    onSubmit: (data: OfferingFormData) => Promise<void> | void;
    isLoading?: boolean;
}

type SlotType = "Lecture" | "Tutorial" | "Lab";

type SlotDay = "Saturday" | "Sunday" | "Monday" | "Tuesday" | "Wednesday" | "Thursday";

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
    lectureGroupNumber: number;
    tutorialNumber?: number;
    day: SlotDay;
    startTime: string;
    endTime: string;
    room: string;
    maxCapacity: number;
    assignedCount: number;
};

type SlotField = "room" | "startTime" | "endTime" | "maxCapacity" | "assignedCount";
type SlotErrors = Record<string, Partial<Record<SlotField, string>>>;

const HOURS_PER_SLOT = 2;

const DAYS: SlotDay[] = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];
const ELIGIBLE_MAJORS = ["MET", "DMET"] as const;
const ROOM_OPTIONS: string[] = [
    ...Array.from({ length: 18 }, (_, index) => `H${index + 1}`),
    ...["A", "B", "C", "D"].flatMap((building) =>
        Array.from({ length: 7 }, (_, buildingNumber) =>
            [1, 2, 3].flatMap((floor) =>
                Array.from(
                    { length: 15 },
                    (_, roomNumber) =>
                        `${building}${buildingNumber + 1}.${floor}${String(roomNumber + 1).padStart(2, "0")}`,
                ),
            ),
        ).flat(),
    ),
    ...Array.from({ length: 7 }, (_, buildingNumber) =>
        Array.from({ length: 15 }, (_, roomNumber) => `C${buildingNumber + 1}.T${roomNumber + 1}`),
    ).flat(),
];
const ROOM_SELECT_OPTIONS = ROOM_OPTIONS.map((room) => ({ value: room, label: room }));

function isEligibleMajor(major: string): boolean {
    return major === "MET" || major === "DMET";
}

function createSlot(
    type: SlotType,
    groupNumber: string,
    lectureGroupNumber: number,
    tutorialNumber?: number,
): FormSlot {
    return {
        id: crypto.randomUUID().replace(/-/g, "").slice(0, 24),
        type,
        groupNumber,
        lectureGroupNumber,
        ...(tutorialNumber ? { tutorialNumber } : {}),
        day: "Saturday",
        startTime: "",
        endTime: "",
        room: "",
        maxCapacity: 30,
        assignedCount: 0,
    };
}

function orderSlotsByGroup(slots: FormSlot[]): FormSlot[] {
    const typeOrder: Record<SlotType, number> = { Lecture: 0, Tutorial: 1, Lab: 2 };

    return [...slots].sort((first, second) => {
        const groupDifference = first.lectureGroupNumber - second.lectureGroupNumber;
        if (groupDifference !== 0) return groupDifference;

        const firstTutorial = first.tutorialNumber ?? 0;
        const secondTutorial = second.tutorialNumber ?? 0;
        const tutorialDifference = firstTutorial - secondTutorial;
        if (tutorialDifference !== 0) return tutorialDifference;

        return typeOrder[first.type] - typeOrder[second.type];
    });
}

function getSlotCount(hours: number | null | undefined): number {
    const validHours = typeof hours === "number" && Number.isFinite(hours) && hours > 0 ? hours : 0;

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
    const allTypesPresent = lectureHours > 0 && tutorialHours > 0 && labHours > 0;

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
    lockedCourseLabel,
    onSubmit,
    isLoading = false,
}: OfferingFormProps) {
    const [courses, setCourses] = useState<CourseWithHours[]>([]);
    const [terms, setTerms] = useState<Term[]>([]);

    const [loadingOptions, setLoadingOptions] = useState(true);
    const [optionsError, setOptionsError] = useState<string | null>(null);
    const [courseError, setCourseError] = useState<string | null>(null);
    const [termError, setTermError] = useState<string | null>(null);
    const [instructorsError, setInstructorsError] = useState<string | null>(null);
    const [eligibleGroupsError, setEligibleGroupsError] = useState<string | null>(null);
    const [slotsError, setSlotsError] = useState<string | null>(null);
    const [majorError, setMajorError] = useState<string | null>(null);
    const [semesterError, setSemesterError] = useState<string | null>(null);
    const [slotErrors, setSlotErrors] = useState<SlotErrors>({});
    const [groupNumberError, setGroupNumberError] = useState<string | null>(null);

    const [course, setCourse] = useState(initialData?.course ?? "");
    const [term, setTerm] = useState(initialData?.term ?? "");
    const [assignedInstructors, setAssignedInstructors] = useState<string[]>(
        initialData?.assignedInstructors ?? [],
    );
    const [eligibleGroups, setEligibleGroups] = useState<[string, number][]>(
        initialData?.eligibleGroups ?? [],
    );
    const [newMajor, setNewMajor] = useState<string | null>(null);
    const [newSemester, setNewSemester] = useState<string | number>("");
    const [isPublished] = useState(initialData?.isPublished ?? false);
    const [instructorsOptions, setInstructorsOptions] = useState<
        { value: string; label: string }[]
    >([]);

    const [slots, setSlots] = useState<FormSlot[]>(() =>
        orderSlotsByGroup(
            initialData?.slots?.map((slot) => ({
                id: slot.id,
                type: slot.type,
                groupNumber: slot.groupNumber,
                lectureGroupNumber:
                    slot.lectureGroupNumber ??
                    (slot.tutorialNumber
                        ? Math.floor((slot.tutorialNumber - 1) / 8) + 1
                        : Number(slot.groupNumber) || 1),
                tutorialNumber:
                    slot.tutorialNumber ??
                    (slot.type === "Lecture" ? undefined : Number(slot.groupNumber) || 1),
                day: slot.day,
                startTime: slot.startTime,
                endTime: slot.endTime,
                room: slot.room,
                maxCapacity: slot.maxCapacity,
                assignedCount: slot.assignedCount,
            })) ?? [],
        ),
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
                // A new offering belongs to the active term unless the user chooses otherwise.
                if (!initialData) {
                    setTerm(
                        (currentTerm) =>
                            currentTerm || termData.find((item) => item.isActive)?._id || "",
                    );
                }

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
    }, [initialData]);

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
                slotIndex === index ? { ...slot, ...changes } : slot,
            ),
        );
    };

    const setSlotError = (slotId: string, field: SlotField, message: string | null) => {
        setSlotErrors((current) => {
            const updated = { ...current };
            const fields = { ...(updated[slotId] ?? {}) };

            if (message) fields[field] = message;
            else delete fields[field];

            if (Object.keys(fields).length === 0) delete updated[slotId];
            else updated[slotId] = fields;

            return updated;
        });
    };

    const handleAddEligibleGroup = () => {
        const major = newMajor?.trim() ?? "";
        const semester = Number(newSemester);
        let isValid = true;

        if (!isEligibleMajor(major)) {
            setMajorError("Select either MET or DMET.");
            isValid = false;
        } else {
            setMajorError(null);
        }

        if (newSemester === "" || !Number.isInteger(semester) || semester < 1 || semester > 10) {
            setSemesterError("Enter a number from 1 to 10.");
            isValid = false;
        } else {
            setSemesterError(null);
        }

        if (!isValid) return;

        const alreadyExists = eligibleGroups.some(
            ([existingMajor, existingSemester]) =>
                existingMajor.toLowerCase() === major.toLowerCase() &&
                existingSemester === semester,
        );

        if (alreadyExists) {
            setSemesterError("This major and semester combination already exists.");
            return;
        }

        setMajorError(null);
        setSemesterError(null);
        setEligibleGroupsError(null);
        setEligibleGroups((current) => [...current, [major, semester]]);
        setNewMajor(null);
        setNewSemester("");
    };

    const openAddSlotModal = () => {
        if (!course) {
            setCourseError("Select a course before adding a group.");
            return;
        }

        setCourseError(null);
        setGroupNumberError(null);
        setNewGroupNumber("");
        setAddSlotModalOpened(true);
    };

    const handleGenerateSlots = () => {
        if (!selectedCourse) {
            setCourseError("Select a valid course first.");
            return;
        }

        const requestedTutorials = Number(newGroupNumber);

        if (!Number.isInteger(requestedTutorials) || requestedTutorials < 1) {
            setGroupNumberError("Enter a positive number of tutorials.");
            return;
        }

        const lectureCount = getSlotCount(selectedCourse.lectureHours);
        const tutorialSessionCount = getTutorialSlotCount(selectedCourse);
        const labCount = getSlotCount(selectedCourse.labHours);
        const groupCount = Math.ceil(requestedTutorials / 8);
        const existingTutorialCount = slots.reduce(
            (highest, slot) => Math.max(highest, slot.tutorialNumber ?? 0),
            0,
        );

        if (requestedTutorials <= existingTutorialCount) {
            setGroupNumberError(
                existingTutorialCount === 1
                    ? "Tutorial 1 already exists. Enter a larger total to generate more tutorials."
                    : `Tutorials 1–${existingTutorialCount} already exist. Enter a larger total to generate more tutorials.`,
            );
            return;
        }

        const totalSlots =
            groupCount * lectureCount + requestedTutorials * (tutorialSessionCount + labCount);

        if (totalSlots === 0) {
            setGroupNumberError("This course has no configured lecture, tutorial, or lab hours.");
            return;
        }

        const generatedSlots: FormSlot[] = [];
        for (let groupNumber = 1; groupNumber <= groupCount; groupNumber += 1) {
            const existingLectures = slots.filter(
                (slot) => slot.type === "Lecture" && slot.lectureGroupNumber === groupNumber,
            ).length;
            generatedSlots.push(
                ...Array.from({ length: Math.max(0, lectureCount - existingLectures) }, () =>
                    createSlot("Lecture", String(groupNumber), groupNumber),
                ),
            );
        }
        for (
            let tutorialNumber = existingTutorialCount + 1;
            tutorialNumber <= requestedTutorials;
            tutorialNumber += 1
        ) {
            const lectureGroupNumber = Math.floor((tutorialNumber - 1) / 8) + 1;
            generatedSlots.push(
                ...Array.from({ length: tutorialSessionCount }, () =>
                    createSlot(
                        "Tutorial",
                        String(tutorialNumber),
                        lectureGroupNumber,
                        tutorialNumber,
                    ),
                ),
                ...Array.from({ length: labCount }, () =>
                    createSlot("Lab", String(tutorialNumber), lectureGroupNumber, tutorialNumber),
                ),
            );
        }

        setGeneratingSlots(true);

        setSlots((current) => orderSlotsByGroup([...current, ...generatedSlots]));
        setSlotsError(null);

        setGeneratingSlots(false);
        setAddSlotModalOpened(false);
        setNewGroupNumber("");
    };

    const handleSubmit = async () => {
        setCourseError(null);
        setTermError(null);
        setInstructorsError(null);
        setEligibleGroupsError(null);
        setSlotsError(null);
        setSlotErrors({});
        setMajorError(null);
        setSemesterError(null);

        let isValid = true;

        if (!course) {
            setCourseError("Select a course.");
            isValid = false;
        }

        if (!term) {
            setTermError("Select an academic term.");
            isValid = false;
        }

        if (assignedInstructors.length === 0) {
            setInstructorsError("Add at least one instructor.");
            isValid = false;
        }

        if (eligibleGroups.length === 0) {
            const draftMajor = newMajor?.trim() ?? "";
            const draftSemester = Number(newSemester);
            const hasValidMajor = isEligibleMajor(draftMajor);
            const hasValidSemester =
                newSemester !== "" &&
                Number.isInteger(draftSemester) &&
                draftSemester >= 1 &&
                draftSemester <= 10;

            if (!hasValidMajor) {
                setMajorError("Select either MET or DMET.");
            }

            if (!hasValidSemester) {
                setSemesterError("Enter a number from 1 to 10.");
            }

            if (hasValidMajor && hasValidSemester) {
                setEligibleGroupsError("Click + to add the selected major and semester.");
            }
            isValid = false;
        }

        if (
            eligibleGroups.some(
                ([major, semester]) =>
                    !isEligibleMajor(major) ||
                    !Number.isInteger(semester) ||
                    semester < 1 ||
                    semester > 10,
            )
        ) {
            setEligibleGroupsError("Each entry must use MET or DMET and a semester from 1 to 10.");
            isValid = false;
        }

        if (slots.length === 0) {
            setSlotsError("Add at least one group of slots.");
            isValid = false;
        }

        const nextSlotErrors: SlotErrors = {};

        for (let i = 0; i < slots.length; i += 1) {
            const slot = slots[i];
            const errors: Partial<Record<SlotField, string>> = {};

            if (!slot.groupNumber.trim()) {
                setSlotsError(`Slot #${i + 1} is missing its group number.`);
                isValid = false;
            }

            if (!slot.room.trim()) {
                errors.room = "Enter a room.";
                isValid = false;
            }

            if (!slot.startTime) {
                errors.startTime = "Select a slot from 1 to 5.";
                isValid = false;
            }

            if (!slot.endTime) {
                errors.startTime = "Select a slot from 1 to 5.";
                isValid = false;
            }

            if (
                slot.startTime &&
                slot.endTime &&
                !findAdvisingScheduleSlot(slot.startTime, slot.endTime)
            ) {
                errors.startTime = "Select a valid slot from 1 to 5.";
                isValid = false;
            }

            if (!Number.isInteger(slot.maxCapacity) || slot.maxCapacity < 1) {
                errors.maxCapacity = "Enter a whole number of at least 1.";
                isValid = false;
            }

            if (!Number.isInteger(slot.assignedCount) || slot.assignedCount < 0) {
                errors.assignedCount = "Enter a non-negative whole number.";
                isValid = false;
            } else if (slot.assignedCount > slot.maxCapacity) {
                errors.assignedCount = "Cannot exceed maximum capacity.";
                isValid = false;
            }

            if (Object.keys(errors).length > 0) nextSlotErrors[slot.id] = errors;
        }

        setSlotErrors(nextSlotErrors);

        const sharedCapacityError = validateSharedSlotCapacity(slots);

        if (sharedCapacityError) {
            setSlotsError(sharedCapacityError);
            isValid = false;
        }

        if (!isValid) return;

        const groupNumbers = [...new Set(slots.map((slot) => slot.lectureGroupNumber))].sort(
            (a, b) => a - b,
        );
        const groups = groupNumbers.map((lectureGroupNumber) => ({
            id: crypto.randomUUID().replace(/-/g, "").slice(0, 24),
            groupNumber: lectureGroupNumber,
            lectureSlots: slots.filter(
                (slot) => slot.type === "Lecture" && slot.lectureGroupNumber === lectureGroupNumber,
            ),
            tutorials: [
                ...new Set(
                    slots
                        .filter(
                            (slot) =>
                                slot.lectureGroupNumber === lectureGroupNumber &&
                                slot.tutorialNumber,
                        )
                        .map((slot) => slot.tutorialNumber!),
                ),
            ].map((tutorialNumber) => ({
                id: crypto.randomUUID().replace(/-/g, "").slice(0, 24),
                tutorialNumber,
                tutorialSlots: slots.filter(
                    (slot) => slot.type === "Tutorial" && slot.tutorialNumber === tutorialNumber,
                ),
                labSlots: slots.filter(
                    (slot) => slot.type === "Lab" && slot.tutorialNumber === tutorialNumber,
                ),
            })),
        }));

        const data: OfferingFormData = {
            course,
            term,
            assignedInstructors,
            eligibleGroups,
            isPublished,
            groups,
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

            <Box>
                <Text fw={600} size="md">
                    General information
                </Text>
                <Text size="sm" c="dimmed" mt={2}></Text>
            </Box>

            <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <Tooltip
                    label="The course cannot be changed after slots have been generated, because the required slot types and counts depend on the selected course."
                    disabled={slots.length === 0}
                    multiline
                    w={360}
                    position="top-start"
                    withArrow
                >
                    <Box style={{ cursor: slots.length > 0 ? "help" : undefined }}>
                        {slots.length > 0 ? (
                            <TextInput
                                label="Course"
                                required
                                value={
                                    selectedCourse
                                        ? `${selectedCourse.courseCode} — ${selectedCourse.courseName}`
                                        : (lockedCourseLabel ?? "Loading course…")
                                }
                                disabled
                            />
                        ) : (
                            <Select
                                label="Course"
                                placeholder="Select a course"
                                searchable
                                clearable={Boolean(course)}
                                required
                                value={course}
                                onChange={(value) => {
                                    setCourse(value ?? "");
                                    setCourseError(null);
                                }}
                                data={courseOptions}
                                disabled={isLoading}
                                nothingFoundMessage="No courses found"
                                error={courseError}
                            />
                        )}
                    </Box>
                </Tooltip>

                <Select
                    label="Academic term"
                    placeholder="Select an academic term"
                    searchable
                    clearable={Boolean(term)}
                    required
                    value={term}
                    onChange={(value) => {
                        setTerm(value ?? "");
                        setTermError(null);
                    }}
                    data={termOptions}
                    disabled={isLoading}
                    nothingFoundMessage="No academic terms found"
                    error={termError}
                />
            </SimpleGrid>

            <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <MultiSelect
                    label="Assigned instructors"
                    placeholder={assignedInstructors.length > 0 ? undefined : "Select instructors"}
                    required
                    searchable={assignedInstructors.length === 0}
                    clearable
                    value={assignedInstructors}
                    onChange={(values) => {
                        setAssignedInstructors(values);
                        setInstructorsError(null);
                    }}
                    data={instructorsOptions}
                    disabled={isLoading}
                    error={instructorsError}
                />

                <Stack gap="xs">
                    <Group align="flex-start" wrap="nowrap">
                        <Select
                            label="Major"
                            placeholder="Select a major"
                            required
                            value={newMajor}
                            onChange={(value) => {
                                setNewMajor(value);
                                setMajorError(null);
                            }}
                            data={ELIGIBLE_MAJORS}
                            disabled={isLoading}
                            style={{ flex: 1 }}
                            error={majorError}
                        />

                        <NumberInput
                            label="Semester"
                            placeholder="e.g. 7"
                            required
                            min={1}
                            max={10}
                            allowDecimal={false}
                            allowNegative={false}
                            value={newSemester}
                            onChange={(value) => {
                                setNewSemester(value);
                                setSemesterError(null);
                            }}
                            disabled={isLoading}
                            style={{ flex: 1 }}
                            error={semesterError}
                        />

                        <Button
                            size="compact-sm"
                            mt={32}
                            aria-label="Add eligible major and semester"
                            title="Add eligible major and semester"
                            onClick={handleAddEligibleGroup}
                            disabled={isLoading}
                        >
                            <IconPlus size={16} />
                        </Button>
                    </Group>

                    {eligibleGroupsError && (
                        <Text size="sm" c="red">
                            {eligibleGroupsError}
                        </Text>
                    )}

                    {eligibleGroups.length > 0 && (
                        <Stack gap="xs">
                            {eligibleGroups.map(([major, semester], index) => (
                                <Group key={`${major}-${semester}`} justify="space-between">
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
                            Generate lecture groups of up to eight tutorials, with shared lectures.
                        </Text>
                    </Box>

                    <Group gap="xs">
                        <Button
                            variant="light"
                            leftSection={<IconPlus size={16} />}
                            onClick={openAddSlotModal}
                            disabled={isLoading || !!optionsError}
                        >
                            Generate Slots
                        </Button>
                    </Group>
                </Group>

                {slotsError && (
                    <Text size="sm" c="red">
                        {slotsError}
                    </Text>
                )}
            </Box>

            {slots.length === 0 ? (
                <Paper withBorder radius="md" p="lg">
                    <Text size="sm" c="dimmed" ta="center">
                        No sessions have been added. Generate the tutorial structure first.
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
                            style={{
                                backgroundColor: "var(--mantine-primary-color-light)",
                                borderColor: "var(--mantine-primary-color-light-hover)",
                            }}
                        >
                            <Stack gap="md">
                                <Group>
                                    <Text fw={600}>
                                        {slot.type === "Lecture"
                                            ? `Lecture — Group ${slot.lectureGroupNumber}`
                                            : `${slot.type} — Tutorial ${slot.tutorialNumber} (Group ${slot.lectureGroupNumber})`}
                                    </Text>
                                </Group>

                                <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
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

                                    <Select
                                        label="Slot"
                                        placeholder="Select 1 to 5"
                                        data={ADVISING_SCHEDULE_SLOTS.map((_time, slotIndex) => ({
                                            value: String(slotIndex + 1),
                                            label: String(slotIndex + 1),
                                        }))}
                                        required
                                        allowDeselect={false}
                                        value={(() => {
                                            const selectedIndex = ADVISING_SCHEDULE_SLOTS.findIndex(
                                                (time) =>
                                                    time.startTime === slot.startTime &&
                                                    time.endTime === slot.endTime,
                                            );
                                            return selectedIndex >= 0
                                                ? String(selectedIndex + 1)
                                                : null;
                                        })()}
                                        onChange={(value) => {
                                            const selectedTime = value
                                                ? ADVISING_SCHEDULE_SLOTS[Number(value) - 1]
                                                : undefined;
                                            if (!selectedTime) return;

                                            updateSlot(index, {
                                                startTime: selectedTime.startTime,
                                                endTime: selectedTime.endTime,
                                            });
                                            setSlotError(slot.id, "startTime", null);
                                            setSlotError(slot.id, "endTime", null);
                                        }}
                                        disabled={isLoading}
                                        error={
                                            slotErrors[slot.id]?.startTime ??
                                            slotErrors[slot.id]?.endTime
                                        }
                                    />

                                    <TextInput
                                        label="Start Time (read-only)"
                                        type="time"
                                        required
                                        value={slot.startTime}
                                        readOnly
                                        aria-readonly="true"
                                        rightSection={<IconLock size={15} />}
                                        rightSectionPointerEvents="none"
                                        disabled={isLoading}
                                    />

                                    <TextInput
                                        label="End Time (read-only)"
                                        type="time"
                                        required
                                        value={slot.endTime}
                                        readOnly
                                        aria-readonly="true"
                                        rightSection={<IconLock size={15} />}
                                        rightSectionPointerEvents="none"
                                        disabled={isLoading}
                                    />
                                </SimpleGrid>

                                <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
                                    <Select
                                        label="Room"
                                        placeholder="Search for a room"
                                        required
                                        searchable
                                        clearable
                                        value={slot.room}
                                        data={
                                            ROOM_OPTIONS.includes(slot.room) || !slot.room
                                                ? ROOM_SELECT_OPTIONS
                                                : [
                                                      { value: slot.room, label: slot.room },
                                                      ...ROOM_SELECT_OPTIONS,
                                                  ]
                                        }
                                        onChange={(value) => {
                                            updateSlot(index, {
                                                room: value ?? "",
                                            });
                                            setSlotError(slot.id, "room", null);
                                        }}
                                        disabled={isLoading}
                                        nothingFoundMessage="No rooms found"
                                        // Over a thousand rooms: only the open list is in the page.
                                        comboboxProps={{ keepMounted: false }}
                                        error={slotErrors[slot.id]?.room}
                                    />

                                    <NumberInput
                                        label="Maximum Capacity"
                                        required
                                        min={1}
                                        allowDecimal={false}
                                        allowNegative={false}
                                        value={slot.maxCapacity}
                                        onChange={(value) => {
                                            const maxCapacity =
                                                typeof value === "number" ? value : 0;
                                            updateSlot(index, {
                                                maxCapacity,
                                            });
                                            setSlotError(
                                                slot.id,
                                                "maxCapacity",
                                                Number.isInteger(maxCapacity) && maxCapacity >= 1
                                                    ? null
                                                    : "Enter a whole number of at least 1.",
                                            );
                                            setSlotError(
                                                slot.id,
                                                "assignedCount",
                                                slot.assignedCount > maxCapacity
                                                    ? "Cannot exceed maximum capacity."
                                                    : null,
                                            );
                                        }}
                                        disabled={isLoading}
                                        error={slotErrors[slot.id]?.maxCapacity}
                                    />

                                    <NumberInput
                                        label="Assigned Count"
                                        required
                                        min={0}
                                        allowDecimal={false}
                                        allowNegative={false}
                                        value={slot.assignedCount}
                                        onChange={(value) => {
                                            const assignedCount =
                                                typeof value === "number" ? value : 0;
                                            updateSlot(index, {
                                                assignedCount,
                                            });
                                            setSlotError(
                                                slot.id,
                                                "assignedCount",
                                                !Number.isInteger(assignedCount) ||
                                                    assignedCount < 0
                                                    ? "Enter a non-negative whole number."
                                                    : assignedCount > slot.maxCapacity
                                                      ? "Cannot exceed maximum capacity."
                                                      : null,
                                            );
                                        }}
                                        disabled={isLoading}
                                        error={slotErrors[slot.id]?.assignedCount}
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
                    {initialData ? "Save Changes" : "Create offering"}
                </Button>
            </Group>

            <Modal
                opened={addSlotModalOpened}
                onClose={() => setAddSlotModalOpened(false)}
                title="Generate tutorial structure"
                centered
            >
                <Stack gap="md">
                    <Text size="sm" c="dimmed">
                        {selectedCourse
                            ? `Enter the total tutorials for ${selectedCourse.courseCode}. One shared lecture group is generated for every eight tutorials.`
                            : "Select a course first."}
                    </Text>

                    <NumberInput
                        label="Number of Tutorials"
                        placeholder="e.g. 25"
                        min={1}
                        allowDecimal={false}
                        allowNegative={false}
                        required
                        value={newGroupNumber}
                        onChange={(value) => {
                            setNewGroupNumber(value);
                            setGroupNumberError(null);
                        }}
                        error={groupNumberError}
                    />

                    {selectedCourse && (
                        <Paper withBorder radius="md" p="sm">
                            <Text size="sm" fw={600} mb="xs">
                                Sessions generated
                            </Text>
                            <Text size="sm">
                                Lectures: {getSlotCount(selectedCourse.lectureHours)}
                            </Text>

                            <Text size="sm">
                                Tutorial sessions per tutorial:{" "}
                                {getTutorialSlotCount(selectedCourse)}
                            </Text>

                            <Text size="sm">Labs: {getSlotCount(selectedCourse.labHours)}</Text>
                        </Paper>
                    )}

                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setAddSlotModalOpened(false)}>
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
