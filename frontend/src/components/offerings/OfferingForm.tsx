import { useEffect, useState } from "react";
import {
    Alert,
    Badge,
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
    Switch,
    Tabs,
    Table,
    Title,
    Text,
    TextInput,
    ThemeIcon,
    Tooltip,
    ActionIcon,
} from "@mantine/core";
import { IconAlertCircle, IconCalendar, IconPlus, IconTrash } from "@tabler/icons-react";

import { listCourses, type Course } from "../../api/courses";

import { listTerms, type Term } from "../../api/terms";

import { getInstructors, type UserRow } from "../../api/students";

import type { CourseOffering } from "../../api/offerings";
import { ADVISING_SCHEDULE_SLOTS, findAdvisingScheduleSlot } from "../advisingScheduleSlots.ts";
import { FilterBar } from "../ui/FilterBar.tsx";
import { PageFooter, pageSummary } from "../ui/Paged.tsx";

type OfferingFormData = Omit<CourseOffering, "_id">;

interface OfferingFormProps {
    initialData?: CourseOffering;
    lockedCourseLabel?: string;
    onSubmit: (data: OfferingFormData) => Promise<void> | void;
    isLoading?: boolean;
}

const SLOT_TYPES = ["Lecture", "Tutorial", "Lab"] as const;
type SlotType = (typeof SLOT_TYPES)[number];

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
const SLOT_ROWS_PER_PAGE = 10;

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

function roomCapacity(room: string): number {
    return /^H\d+$/i.test(room.trim()) ? 200 : 25;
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
        maxCapacity: roomCapacity(""),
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

// The schedule slot (1–5) a form slot occupies, or null when no time is chosen yet.
function slotNumberOf(slot: FormSlot): string | null {
    const index = ADVISING_SCHEDULE_SLOTS.findIndex(
        (time) => time.startTime === slot.startTime && time.endTime === slot.endTime,
    );
    return index >= 0 ? String(index + 1) : null;
}

// "Tutorials 1–8" for a consecutive run, otherwise "Tutorials 1, 3, 4".
function formatTutorialList(numbers: number[]): string {
    const first = numbers[0];
    const last = numbers[numbers.length - 1];
    if (first === undefined || last === undefined) return "No tutorials";
    if (numbers.length === 1) return `Tutorial ${first}`;
    const consecutive = last - first + 1 === numbers.length;
    return `Tutorials ${consecutive ? `${first}–${last}` : numbers.join(", ")}`;
}

function validateSharedSlotCapacity(slots: FormSlot[]): string | null {
    const sessions = new Map<
        string,
        { maxCapacity: number; assignedCount: number; groups: Set<string> }
    >();

    for (const slot of slots) {
        // A slot without a room or time cannot share a session yet; its own
        // field errors cover it.
        if (!slot.room.trim() || !slot.startTime || !slot.endTime) continue;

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
    // The slot waiting for the user to confirm its deletion.
    const [slotToDelete, setSlotToDelete] = useState<{ id: string; label: string } | null>(null);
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
    const [isPublished, setIsPublished] = useState(initialData?.isPublished ?? false);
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
                maxCapacity: roomCapacity(slot.room),
                assignedCount: slot.assignedCount,
            })) ?? [],
        ),
    );

    const [addSlotModalOpened, setAddSlotModalOpened] = useState(false);
    const [slotTab, setSlotTab] = useState<string>(slots[0]?.type ?? "Lecture");

    // Page of the open tab's table; back to page 1 whenever the tab or filters change.
    const [slotPage, setSlotPage] = useState(1);

    // Search and filters above the slot tables.
    const [slotSearch, setSlotSearch] = useState("");
    const [dayFilter, setDayFilter] = useState<string | null>(null);
    const [groupFilter, setGroupFilter] = useState<string | null>(null);
    const [slotNumberFilter, setSlotNumberFilter] = useState<string | null>(null);
    const slotFilterCount = [dayFilter, groupFilter, slotNumberFilter].filter(Boolean).length;
    const slotFiltersActive = slotFilterCount > 0 || slotSearch.trim() !== "";
    const clearSlotFilters = () => {
        setSlotSearch("");
        setDayFilter(null);
        setGroupFilter(null);
        setSlotNumberFilter(null);
        setSlotPage(1);
    };

    // Opens the tab and page holding a slot (with filters cleared), e.g. to show its error.
    const showSlot = (target: FormSlot) => {
        setSlotTab(target.type);
        clearSlotFilters();
        const position = slots
            .filter((slot) => slot.type === target.type)
            .findIndex((slot) => slot.id === target.id);
        setSlotPage(Math.floor(Math.max(0, position) / SLOT_ROWS_PER_PAGE) + 1);
    };

    // Lecture k within its group, and the tutorials that belong to each group.
    const lectureCountByGroup = new Map<number, number>();
    const lectureNumberById = new Map<string, number>();
    const tutorialsByGroup = new Map<number, Set<number>>();
    const sessionCountByKey = new Map<string, number>();
    const sessionNumberById = new Map<string, number>();
    for (const slot of slots) {
        if (slot.type === "Lecture") {
            const lectureNumber = (lectureCountByGroup.get(slot.lectureGroupNumber) ?? 0) + 1;
            lectureCountByGroup.set(slot.lectureGroupNumber, lectureNumber);
            lectureNumberById.set(slot.id, lectureNumber);
        } else if (slot.tutorialNumber) {
            // Session k of this tutorial's tutorial (or lab) slots, shown as "T2".
            const sessionKey = `${slot.type}-${slot.tutorialNumber}`;
            const sessionNumber = (sessionCountByKey.get(sessionKey) ?? 0) + 1;
            sessionCountByKey.set(sessionKey, sessionNumber);
            sessionNumberById.set(slot.id, sessionNumber);

            const tutorials = tutorialsByGroup.get(slot.lectureGroupNumber) ?? new Set<number>();
            tutorials.add(slot.tutorialNumber);
            tutorialsByGroup.set(slot.lectureGroupNumber, tutorials);
        }
    }
    // A number is only worth showing when there is more than one of that session:
    // a group with a single lecture says "Lecture", not "Lecture 1".
    const lectureNumberShown = (slot: FormSlot) =>
        (lectureCountByGroup.get(slot.lectureGroupNumber) ?? 0) > 1
            ? lectureNumberById.get(slot.id)
            : undefined;
    const sessionNumberShown = (slot: FormSlot) =>
        (sessionCountByKey.get(`${slot.type}-${slot.tutorialNumber}`) ?? 0) > 1
            ? sessionNumberById.get(slot.id)
            : undefined;

    // Short session tag: "L2" for a group's 2nd lecture, "T2" for a tutorial's 2nd tutorial
    // (or lab) session.
    const sessionLabel = (slot: FormSlot) => {
        if (slot.type === "Lecture") {
            const lectureNumber = lectureNumberById.get(slot.id);
            return lectureNumber ? `L${lectureNumber}` : "";
        }
        const sessionNumber = sessionNumberById.get(slot.id);
        return sessionNumber ? `T${sessionNumber}` : "";
    };

    // Short name of a slot for messages, as its row reads: "Group 1 · L2" for a lecture,
    // "Tutorial 2 · T1" or "Lab 1 · T3" (that weekly session of tutorial group T1 or T3).
    const describeSlot = (slot: FormSlot) => {
        if (slot.type === "Lecture") {
            const lecture = lectureNumberShown(slot);
            return lecture ? `Group ${slot.lectureGroupNumber} · L${lecture}` : `Group ${slot.lectureGroupNumber} lecture`;
        }
        const session = sessionNumberShown(slot);
        return `${slot.type === "Lab" ? "Lab" : "Tutorial"}${session ? ` ${session}` : ""} · T${slot.tutorialNumber}`;
    };

    // Room clashes inside this offering, using the rule the server applies on save:
    // two slots may share a room at overlapping times only when they are one shared
    // session (same type, identical times, different groups).
    const roomClashes = new Map<string, string[]>();
    slots.forEach((slot, slotIndex) => {
        const room = slot.room.trim().toLowerCase();
        if (!room || !slot.startTime || !slot.endTime) return;

        for (const other of slots.slice(slotIndex + 1)) {
            if (other.room.trim().toLowerCase() !== room || other.day !== slot.day) continue;
            if (!other.startTime || !other.endTime) continue;

            // "HH:MM" strings compare correctly as text.
            const overlaps = slot.startTime < other.endTime && other.startTime < slot.endTime;
            if (!overlaps) continue;

            const sharedSession =
                slot.type === other.type &&
                slot.startTime === other.startTime &&
                slot.endTime === other.endTime &&
                slot.groupNumber !== other.groupNumber;
            if (sharedSession) continue;

            roomClashes.set(slot.id, [...(roomClashes.get(slot.id) ?? []), describeSlot(other)]);
            roomClashes.set(other.id, [...(roomClashes.get(other.id) ?? []), describeSlot(slot)]);
        }
    });
    const roomClashMessage = (slotId: string): string | undefined => {
        const names = roomClashes.get(slotId) ?? [];
        const first = names[0];
        if (first === undefined) return undefined;
        return `Clashes with ${first}${names.length > 1 ? ` and ${names.length - 1} more` : ""}`;
    };
    // Slots that need attention, per tab: a missing field or a room clash.
    const problemCountByType: Record<SlotType, number> = { Lecture: 0, Tutorial: 0, Lab: 0 };
    const missingCountByType: Record<SlotType, number> = { Lecture: 0, Tutorial: 0, Lab: 0 };
    for (const slot of slots) {
        const missing = Boolean(slotErrors[slot.id]);
        if (missing) missingCountByType[slot.type] += 1;
        if (missing || roomClashes.has(slot.id)) problemCountByType[slot.type] += 1;
    }
    // "Pick a slot and room for 4 lectures and 20 tutorials." Shrinks as fields are filled.
    const missingParts = SLOT_TYPES.filter((type) => missingCountByType[type] > 0).map(
        (type) =>
            `${missingCountByType[type]} ${type.toLowerCase()}${missingCountByType[type] === 1 ? "" : "s"}`,
    );
    const missingSummary =
        missingParts.length > 0
            ? `Pick a slot and room for ${missingParts.length > 1 ? `${missingParts.slice(0, -1).join(", ")} and ${missingParts.at(-1)}` : missingParts[0]}. They are marked in red.`
            : null;

    const groupFilterOptions = [...new Set(slots.map((slot) => slot.lectureGroupNumber))]
        .sort((a, b) => a - b)
        .map((group) => ({ value: String(group), label: `Group ${group}` }));

    const matchesSlotFilters = (slot: FormSlot) => {
        if (dayFilter && slot.day !== dayFilter) return false;
        if (groupFilter && String(slot.lectureGroupNumber) !== groupFilter) return false;
        if (slotNumberFilter && slotNumberOf(slot) !== slotNumberFilter) return false;

        const query = slotSearch.trim().toLowerCase();
        if (!query) return true;
        const lectureNumber = lectureNumberById.get(slot.id);
        return [
            `group ${slot.lectureGroupNumber}`,
            slot.tutorialNumber ? `tutorial ${slot.tutorialNumber}` : "",
            lectureNumber ? `lecture ${lectureNumber}` : "",
            sessionLabel(slot),
            slot.day,
            slot.room,
            slot.startTime,
            slot.endTime,
        ]
            .join(" ")
            .toLowerCase()
            .includes(query);
    };

    const slotsByType: Record<SlotType, { slot: FormSlot; index: number }[]> = {
        Lecture: [],
        Tutorial: [],
        Lab: [],
    };
    slots.forEach((slot, index) => {
        if (matchesSlotFilters(slot)) slotsByType[slot.type].push({ slot, index });
    });
    // The page to show for a tab, kept in range if rows were removed or filtered out.
    const currentSlotPage = (type: SlotType) =>
        Math.min(slotPage, Math.max(1, Math.ceil(slotsByType[type].length / SLOT_ROWS_PER_PAGE)));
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

    // Removes a slot that has no students; its errors go with it.
    const removeSlot = (slotId: string) => {
        setSlots((current) => current.filter((slot) => slot.id !== slotId));
        setSlotErrors((current) => {
            const { [slotId]: _removed, ...rest } = current;
            return rest;
        });
        setSlotsError(null);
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

    // The highest tutorial number already in the table.
    const highestTutorial = slots.reduce(
        (max, slot) => Math.max(max, slot.tutorialNumber ?? 0),
        0,
    );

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
                errors.room = "Pick a room";
                isValid = false;
            }

            if (!slot.startTime || !slot.endTime) {
                errors.startTime = "Pick a slot";
                isValid = false;
            }

            if (
                slot.startTime &&
                slot.endTime &&
                !findAdvisingScheduleSlot(slot.startTime, slot.endTime)
            ) {
                errors.startTime = "Pick a slot from 1 to 5";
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
        const firstInvalidSlot = slots.find((slot) => nextSlotErrors[slot.id]);
        if (firstInvalidSlot) {
            // A filtered-out or other-page slot would hide its error, so jump to it.
            showSlot(firstInvalidSlot);
        }

        const sharedCapacityError = validateSharedSlotCapacity(slots);

        if (sharedCapacityError) {
            setSlotsError(sharedCapacityError);
            isValid = false;
        }

        const firstClashingSlot = slots.find((slot) => roomClashes.has(slot.id));
        if (firstClashingSlot) {
            setSlotsError("Fix the room clashes marked in red before saving.");
            isValid = false;
            if (!firstInvalidSlot) showSlot(firstClashingSlot);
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

            <Group justify="space-between" align="center">
                <Text fw={600} size="md">
                    General information
                </Text>
                {/* Saved with the rest of the form; same look as the details page toggle. */}
                <Group gap={8} wrap="nowrap" align="center">
                    <Text fz={13} c="dimmed" lh={1}>
                        {isPublished ? "Published" : "Unpublished"}
                    </Text>
                    <Switch
                        aria-label={isPublished ? "Unpublish offering" : "Publish offering"}
                        color="green"
                        checked={isPublished}
                        onChange={(event) => setIsPublished(event.currentTarget.checked)}
                        disabled={isLoading}
                        size="sm"
                    />
                </Group>
            </Group>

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
                                // Keep the grey "locked" background but undo Mantine's faded text.
                                styles={{
                                    input: {
                                        opacity: 1,
                                        color: "var(--mantine-color-dark-7)",
                                        fontWeight: 500,
                                        backgroundColor: "var(--mantine-color-gray-1)",
                                    },
                                }}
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
                    <Title order={2}>Slots</Title>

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

                {slots.length > 0 && (
                    <FilterBar
                        large
                        search={slotSearch}
                        onSearch={(value) => {
                            setSlotSearch(value);
                            setSlotPage(1);
                        }}
                        searchPlaceholder="Group, tutorial, day or room"
                        filterCount={slotFilterCount}
                        active={slotFiltersActive}
                        onClear={clearSlotFilters}
                    >
                        <Select
                            label="Day"
                            placeholder="All days"
                            data={DAYS}
                            value={dayFilter}
                            onChange={(value) => {
                                setDayFilter(value);
                                setSlotPage(1);
                            }}
                            clearable
                        />
                        <Select
                            label="Group"
                            placeholder="All groups"
                            data={groupFilterOptions}
                            value={groupFilter}
                            onChange={(value) => {
                                setGroupFilter(value);
                                setSlotPage(1);
                            }}
                            searchable={groupFilterOptions.length > 6}
                            clearable
                        />
                        <Select
                            label="Slot"
                            placeholder="All slots"
                            data={ADVISING_SCHEDULE_SLOTS.map((_time, slotIndex) => ({
                                value: String(slotIndex + 1),
                                label: `Slot ${slotIndex + 1}`,
                            }))}
                            value={slotNumberFilter}
                            onChange={(value) => {
                                setSlotNumberFilter(value);
                                setSlotPage(1);
                            }}
                            clearable
                        />
                    </FilterBar>
                )}

                {/* What is left to fix before saving, kept live as fields are filled. */}
                {(missingSummary || slotsError) && (
                    <Alert
                        color="red"
                        variant="light"
                        mt="sm"
                        icon={<IconAlertCircle size={18} />}
                        role="alert"
                    >
                        <Stack gap={4}>
                            {missingSummary && <Text size="sm">{missingSummary}</Text>}
                            {slotsError && <Text size="sm">{slotsError}</Text>}
                        </Stack>
                    </Alert>
                )}

                {roomClashes.size > 0 && !slotsError && (
                    <Text size="sm" c="red" mt="xs" role="status">
                        {roomClashes.size} slots share a room and time with another slot.
                    </Text>
                )}
            </Box>

            <Tabs
                value={slotTab}
                onChange={(value) => {
                    if (!value) return;
                    setSlotTab(value);
                    setSlotPage(1);
                }}
                keepMounted={false}
            >
                <Tabs.List aria-label="Slot types">
                    {SLOT_TYPES.map((type) => (
                        <Tabs.Tab
                            key={type}
                            value={type}
                            rightSection={
                                problemCountByType[type] > 0 ? (
                                    // A pill, not a circle, so two- and three-digit counts fit.
                                    <Badge
                                        size="sm"
                                        color="red"
                                        variant="filled"
                                        miw={22}
                                        px={6}
                                        styles={{ label: { overflow: "visible", fontVariantNumeric: "tabular-nums" } }}
                                        aria-label={`${problemCountByType[type]} slots need attention`}
                                    >
                                        {problemCountByType[type]}
                                    </Badge>
                                ) : undefined
                            }
                        >
                            {type}s ({slotsByType[type].length})
                        </Tabs.Tab>
                    ))}
                </Tabs.List>
                {SLOT_TYPES.map((type) => (
                    <Tabs.Panel key={type} value={type} pt="md">
                        <Stack gap="md">
                            {slotsByType[type].length === 0 && (
                                // Same empty state as the offering details page: icon, title, hint.
                                <Stack align="center" gap="xs" py="xl">
                                    <ThemeIcon size={48} radius="xl" variant="light" color="gray">
                                        <IconCalendar size={24} />
                                    </ThemeIcon>
                                    <Text fw={600}>
                                        {slotFiltersActive
                                            ? `No matching ${type.toLowerCase()} slots`
                                            : `No ${type.toLowerCase()} slots scheduled`}
                                    </Text>
                                    <Text size="sm" c="dimmed" ta="center">
                                        {slotFiltersActive
                                            ? "Change or clear the search and filters to see more slots."
                                            : `This offering does not have any ${type.toLowerCase()} slots.`}
                                    </Text>
                                </Stack>
                            )}
                            {slotsByType[type].length > 0 && (
                                // The border sits on the scrolling box, not the table, so the
                                // overflow edge cannot clip the table's right and bottom borders.
                                <Box
                                    style={{
                                        overflowX: "auto",
                                        border: "1px solid var(--mantine-color-gray-3)",
                                        borderRadius: 10,
                                    }}
                                >
                                    <Table verticalSpacing="xs" horizontalSpacing="sm" miw={760}>
                                        <Table.Thead>
                                            <Table.Tr>
                                                {[type === "Lecture" ? "Lecture" : "Tutorial", "Day", "Slot", "Time", "Room", "Capacity", "Assigned"].map((label) => (
                                                    <Table.Th key={label} scope="col">{label}</Table.Th>
                                                ))}
                                                <Table.Th scope="col" w={80}>Actions</Table.Th>
                                            </Table.Tr>
                                        </Table.Thead>
                                        <Table.Tbody>
                                            {slotsByType[type]
                                                .slice(
                                                    (currentSlotPage(type) - 1) * SLOT_ROWS_PER_PAGE,
                                                    currentSlotPage(type) * SLOT_ROWS_PER_PAGE,
                                                )
                                                .map(({ slot, index }) => {
                                                const session = sessionLabel(slot);
                                                // Screen-reader name for the row's inputs, e.g. "Group 1, T2, tutorial 1" (T2 = tutorial group, 1 = its first session).
                                                const groupLabel =
                                                    slot.type === "Lecture"
                                                        ? `Group ${slot.lectureGroupNumber}${session ? `, ${session}` : ""}`
                                                        : `Group ${slot.lectureGroupNumber}, T${slot.tutorialNumber}, ${
                                                              slot.type === "Lab" ? "lab" : "tutorial"
                                                          } ${sessionNumberShown(slot) ?? ""}`.trim();
                                                return (
                                                    <Table.Tr key={slot.id}>
                                                        <Table.Th scope="row">
                                                            {slot.type === "Lecture" ? (
                                                                <>
                                                                    <Text size="sm" fw={600}>
                                                                        Lecture {lectureNumberShown(slot) ?? ""}
                                                                    </Text>
                                                                    <Text size="xs" c="dimmed">
                                                                        Group {slot.lectureGroupNumber} ·{" "}
                                                                        {formatTutorialList(
                                                                            [...(tutorialsByGroup.get(slot.lectureGroupNumber) ?? [])].sort((a, b) => a - b),
                                                                        )}
                                                                    </Text>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    {/* Title: which weekly session this is (1st, 2nd…);
                                                                        "T2" below is the actual tutorial group, as GUC writes it. */}
                                                                    <Text size="sm" fw={600}>
                                                                        {slot.type === "Lab" ? "Lab" : "Tutorial"}{" "}
                                                                        {sessionNumberShown(slot) ?? ""}
                                                                    </Text>
                                                                    <Text size="xs" c="dimmed">
                                                                        Group {slot.lectureGroupNumber} · T{slot.tutorialNumber}
                                                                    </Text>
                                                                </>
                                                            )}
                                                        </Table.Th>
                                                        <Table.Td w={150}><Select
                                                    aria-label={`Day for ${groupLabel}`}
size="sm"
                                                    data={DAYS}
                                                    required
                                                    value={slot.day}
                                                    onChange={(value) =>
                                                        updateSlot(index, {
                                                            day: (value as SlotDay) ?? "Saturday",
                                                        })
                                                    }
                                                    disabled={isLoading}
                                                /></Table.Td>
                                                        <Table.Td w={118}><Select
                                                    aria-label={`Slot for ${groupLabel}`}
size="sm"
                                                    placeholder="Slot"
                                                    data={ADVISING_SCHEDULE_SLOTS.map(
                                                        (_time, slotIndex) => ({
                                                            value: String(slotIndex + 1),
                                                            label: String(slotIndex + 1),
                                                        }),
                                                    )}
                                                    required
                                                    allowDeselect={false}
                                                    value={(() => {
                                                        const selectedIndex =
                                                            ADVISING_SCHEDULE_SLOTS.findIndex(
                                                                (time) =>
                                                                    time.startTime ===
                                                                        slot.startTime &&
                                                                    time.endTime === slot.endTime,
                                                            );
                                                        return selectedIndex >= 0
                                                            ? String(selectedIndex + 1)
                                                            : null;
                                                    })()}
                                                    onChange={(value) => {
                                                        const selectedTime = value
                                                            ? ADVISING_SCHEDULE_SLOTS[
                                                                  Number(value) - 1
                                                              ]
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
                                                    styles={{ error: { whiteSpace: "nowrap" } }}
                                                /></Table.Td>
                                                        <Table.Td style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                                                            {slot.startTime && slot.endTime ? `${slot.startTime} – ${slot.endTime}` : "—"}
                                                        </Table.Td>
                                                        <Table.Td w={200}><Select
                                                    aria-label={`Room for ${groupLabel}`}
size="sm"
                                                    placeholder="Room"
                                                    required
                                                    searchable
                                                    clearable
                                                    value={slot.room}
                                                    data={
                                                        ROOM_OPTIONS.includes(slot.room) ||
                                                        !slot.room
                                                            ? ROOM_SELECT_OPTIONS
                                                            : [
                                                                  {
                                                                      value: slot.room,
                                                                      label: slot.room,
                                                                  },
                                                                  ...ROOM_SELECT_OPTIONS,
                                                              ]
                                                    }
                                                    onChange={(value) => {
                                                        updateSlot(index, {
                                                            room: value ?? "",
                                                            maxCapacity: roomCapacity(value ?? ""),
                                                        });
                                                        setSlotError(slot.id, "room", null);
                                                        setSlotError(
                                                            slot.id,
                                                            "assignedCount",
                                                            value &&
                                                                slot.assignedCount >
                                                                    roomCapacity(value)
                                                                ? "Choose a larger room."
                                                                : null,
                                                        );
                                                    }}
                                                    disabled={isLoading}
                                                    nothingFoundMessage="No rooms found"
                                                    // Over a thousand rooms: only the open list is in the page.
                                                    comboboxProps={{ keepMounted: false }}
                                                    error={slotErrors[slot.id]?.room ?? roomClashMessage(slot.id)}
                                                    // One line: the Room column widens to fit the message.
                                                    styles={{ error: { whiteSpace: "nowrap" } }}
                                                /></Table.Td>
                                                        <Table.Td>{slot.room ? slot.maxCapacity : "—"}</Table.Td>
                                                        <Table.Td>
                                                            {slot.assignedCount}
                                                            {slotErrors[slot.id]?.assignedCount && <Text size="xs" c="red" role="alert">{slotErrors[slot.id].assignedCount}</Text>}
                                                        </Table.Td>
                                                        <Table.Td>
                                                            {/* A slot with students in it cannot be deleted here. */}
                                                            <Tooltip
                                                                label={
                                                                    slot.assignedCount > 0
                                                                        ? "Students are assigned to this slot"
                                                                        : "Delete slot"
                                                                }
                                                                withArrow
                                                            >
                                                                <ActionIcon
                                                                    variant="subtle"
                                                                    color="red"
                                                                    aria-label={`Delete slot for ${groupLabel}`}
                                                                    disabled={isLoading || slot.assignedCount > 0}
                                                                    onClick={() => setSlotToDelete({ id: slot.id, label: groupLabel })}
                                                                >
                                                                    <IconTrash size={17} />
                                                                </ActionIcon>
                                                            </Tooltip>
                                                        </Table.Td>
                                                    </Table.Tr>
                                                );
                                            })}
                                        </Table.Tbody>
                                    </Table>
                                </Box>
                            )}
                            {slotsByType[type].length > SLOT_ROWS_PER_PAGE && (
                                // Same footer as every other table: summary left, pages right.
                                <PageFooter
                                    summary={pageSummary(
                                        (currentSlotPage(type) - 1) * SLOT_ROWS_PER_PAGE,
                                        Math.min(
                                            SLOT_ROWS_PER_PAGE,
                                            slotsByType[type].length -
                                                (currentSlotPage(type) - 1) * SLOT_ROWS_PER_PAGE,
                                        ),
                                        slotsByType[type].length,
                                        "slot",
                                    )}
                                    page={currentSlotPage(type)}
                                    pages={Math.ceil(slotsByType[type].length / SLOT_ROWS_PER_PAGE)}
                                    onChange={setSlotPage}
                                />
                            )}
                        </Stack>
                    </Tabs.Panel>
                ))}
            </Tabs>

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
                opened={slotToDelete !== null}
                onClose={() => setSlotToDelete(null)}
                title="Delete this slot?"
                centered
                radius="lg"
                size="sm"
                styles={{ title: { fontWeight: 600 } }}
            >
                <Stack gap={20}>
                    <Text fz="md">
                        {slotToDelete?.label} will be removed from this offering when you save it.
                    </Text>
                    <Group justify="flex-end" gap={10}>
                        <Button variant="default" onClick={() => setSlotToDelete(null)}>
                            Cancel
                        </Button>
                        <Button
                            color="red"
                            onClick={() => {
                                if (slotToDelete) removeSlot(slotToDelete.id);
                                setSlotToDelete(null);
                            }}
                        >
                            Delete slot
                        </Button>
                    </Group>
                </Stack>
            </Modal>

            <Modal
                opened={addSlotModalOpened}
                onClose={() => setAddSlotModalOpened(false)}
                title="Generate tutorial structure"
                centered
            >
                <Stack gap="md">
                    <Text size="sm" c="dimmed">
                        {selectedCourse
                            ? `Enter the total tutorials for ${selectedCourse.courseCode}.`
                            : "Select a course first."}
                    </Text>


                    <NumberInput
                        label={
                            <>
                                Number of Tutorials{" "}
                                {/* How far the tutorials already go, so the total entered is above it. */}
                                {selectedCourse && (
                                    <Text span size="sm" fw={400} c="dimmed">
                                        ({highestTutorial === 0
                                            ? "none created yet"
                                            : highestTutorial === 1
                                              ? "so far: T1"
                                              : `so far: T1–T${highestTutorial}`})
                                    </Text>
                                )}
                            </>
                        }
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
