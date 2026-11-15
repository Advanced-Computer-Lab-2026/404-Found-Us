import { getMandatoryCourseCandidates, type MandatoryCourseCandidate } from "../../api/advisors.ts";
import { BachelorTopicAssignment } from "../../components/BachelorTopicAssignment.tsx";
import { useFourCourseRows } from "../../components/CourseListViewport.tsx";
import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams, useNavigate, useBlocker } from "react-router";
import {
    Alert,
    ActionIcon,
    Badge,
    Box,
    Button,
    Divider,
    Grid,
    Group,
    Loader,
    Modal,
    Paper,
    Stack,
    Text,
    Title,
    Tooltip,
    Tabs,
    Table,
    TextInput,
    useMantineTheme,
} from "@mantine/core";
import {
    IconSearch,
    IconDeviceFloppy,
    IconLock,
    IconX,
    IconArrowRight,
    IconCircleCheck,
    IconAlertTriangle,
} from "@tabler/icons-react";

import { AdvisingScheduleWorkflowHeader } from "../../components/AdvisingScheduleWorkflowHeader.tsx";
import { getStudentById, type StudentDetails } from "../../api/students.ts";
import { getActiveTerm, getTerm, type Term } from "../../api/terms.ts";
import {
    getAdvisingScheduleDetails,
    type AdvisingSchedule,
    type CreditSummary,
    addMandatoryCourse,
    getEligibleAdditionalCourses,
    addAdditionalCourse,
    type EligibleAdditionalCoursesResponse,
    removeAdditionalCourse,
    saveDraftCourses,
} from "../../api/advisingSchedules.ts";
import { MandatoryCoursesCard } from "../../components/MandatoryCoursesCard.tsx";
import { BachelorProjectCard } from "../../components/BachelorProjectCard.tsx";
import { BachelorAccompanyingCourses } from "../../components/BachelorAccompanyingCourses.tsx";
import { WithdrawExtraHoursButton } from "../../components/WithdrawExtraHoursButton.tsx";
import "../advisingWorkspace.css";
import "./courseSelection.css";
import { useAuth } from "../../context/AuthContext.tsx";
import {
    getExtraHoursOptions,
    getDraftExtraHoursRequest,
    type DraftExtraHoursRequest,
    type ExtraHoursOptions,
} from "../../api/extraHours.ts";
import { continueCourseDraftToSlots } from "../../api/schedules.ts";

interface PageData {
    student: StudentDetails;
    term: Term;
    schedule: AdvisingSchedule;
    creditSummary: CreditSummary;
    creditAllowanceError: string | null;
}

interface SelectedCourse {
    course: string;
    courseCode: string;
    courseName: string;
    creditHours: number;
    category: "Mandatory" | "Additional";
}
function getSavedCourses(schedule: AdvisingSchedule): SelectedCourse[] {
    return [
        ...schedule.mandatoryCourses.map((course) => ({
            ...course,
            category: "Mandatory" as const,
        })),
        ...schedule.additionalCourses.map((course) => ({
            ...course,
            category: "Additional" as const,
        })),
    ];
}
const courseSignature = (courses: SelectedCourse[]) =>
    courses
        .map((course) => course.category + ":" + course.course)
        .sort()
        .join("|");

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

interface AdvisingCourseSelectionPageProps {
    slotsPath?: string;
}

export function AdvisingCourseSelectionPage({
    slotsPath: providedSlotsPath,
}: AdvisingCourseSelectionPageProps = {}) {
    const availableCoursesRef = useFourCourseRows("tbody > tr");
    const selectedCoursesRef = useFourCourseRows("[data-course-row]");
    const theme = useMantineTheme();
    const navigate = useNavigate();
    const [draftAction, setDraftAction] = useState<"save" | "continue" | null>(null);
    const [draftError, setDraftError] = useState<string | null>(null);
    const { studentId } = useParams<{ studentId: string }>();
    const slotsPath =
        providedSlotsPath ??
        `/advising-students/${encodeURIComponent(studentId ?? "")}/advising-schedule/slots`;
    const [searchParams] = useSearchParams();
    const termId = searchParams.get("termId");

    const [activeTab, setActiveTab] = useState<string | null>("mandatory");
    const [semesterPlanOpen, setSemesterPlanOpen] = useState(true);
    const { user } = useAuth();
    const [extraHoursOptions, setExtraHoursOptions] = useState<ExtraHoursOptions | null>(null);
    const [draftExtraHoursRequest, setDraftExtraHoursRequest] =
        useState<DraftExtraHoursRequest | null>(null);
    const [requestStatusError, setRequestStatusError] = useState<string | null>(null);
    const [data, setData] = useState<PageData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [normalChoice, setNormalChoice] = useState<string | null>(null);
    const [addingCourseId, setAddingCourseId] = useState<string | null>(null);
    const [removingCourseId, setRemovingCourseId] = useState<string | null>(null);
    const [addError, setAddError] = useState<string | null>(null);
    const [additionalOptions, setAdditionalOptions] =
        useState<EligibleAdditionalCoursesResponse | null>(null);
    const [additionalLoading, setAdditionalLoading] = useState(true);
    const [additionalError, setAdditionalError] = useState<string | null>(null);
    const [additionalSearch, setAdditionalSearch] = useState("");
    const [additionalAttempt, setAdditionalAttempt] = useState(0);

    const [localDraft, setLocalDraft] = useState<{ key: string; courses: SelectedCourse[] } | null>(
        null,
    );
    const [mandatoryCandidates, setMandatoryCandidates] = useState<MandatoryCourseCandidate[]>([]);
    const allowNavigation = useRef(false);
    const draftKey = data ? data.student.studentId + ":" + data.term._id : "";
    const savedCourses = data ? getSavedCourses(data.schedule) : [];
    const workingCourses = localDraft?.key === draftKey ? localDraft.courses : savedCourses;
    const dirty = Boolean(
        data &&
        !data.schedule.bachelorProject &&
        courseSignature(workingCourses) !== courseSignature(savedCourses),
    );
    const blocker = useBlocker(
        ({ currentLocation, nextLocation }) =>
            dirty &&
            !allowNavigation.current &&
            (currentLocation.pathname !== nextLocation.pathname ||
                currentLocation.search !== nextLocation.search),
    );
    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);
    useEffect(() => {
        if (!data?.student.studentId) return;
        let cancelled = false;
        getMandatoryCourseCandidates(data.student.studentId)
            .then((courses) => {
                if (!cancelled) setMandatoryCandidates(courses);
            })
            .catch(() => {
                if (!cancelled) setMandatoryCandidates([]);
            });
        return () => {
            cancelled = true;
        };
    }, [data?.student.studentId]);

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
                    termId !== null ? getTerm(termId) : getActiveTerm(),
                ]);

                if (!term) {
                    throw new Error("No active academic term is configured.");
                }

                const details = await getAdvisingScheduleDetails(studentId, term._id);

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
        async function loadOptions() {
            setAdditionalError(null);

            if (!loadedStudentId || !loadedTermId) {
                setAdditionalOptions(null);
                setAdditionalLoading(false);
                return;
            }
            const targetStudent = loadedStudentId;
            const targetTerm = loadedTermId;
            setAdditionalLoading(true);
            try {
                const [options, extra, requestStatus] = await Promise.all([
                    getEligibleAdditionalCourses(targetStudent, targetTerm),
                    user?.role === "Advisor" || user?.role === "Coordinator"
                        ? getExtraHoursOptions(targetStudent, targetTerm).catch(() => null)
                        : Promise.resolve(null),
                    getDraftExtraHoursRequest(targetStudent, targetTerm)
                        .then((result) => ({ ...result, error: null }))
                        .catch((err: unknown) => ({
                            request: null,
                            error:
                                err instanceof Error
                                    ? err.message
                                    : "Unable to load extra-hours request status.",
                        })),
                ]);
                if (!cancelled) {
                    setAdditionalOptions(options);
                    setExtraHoursOptions(extra);
                    setDraftExtraHoursRequest(requestStatus.request);
                    setRequestStatusError(requestStatus.error);
                }
            } catch (err) {
                if (!cancelled)
                    setAdditionalError(
                        err instanceof Error ? err.message : "Unable to load additional courses.",
                    );
            } finally {
                if (!cancelled) setAdditionalLoading(false);
            }
        }
        void loadOptions();
        return () => {
            cancelled = true;
        };
    }, [loadedStudentId, loadedTermId, scheduleUpdatedAt, additionalAttempt, user?.role]);

    useEffect(() => {
        const refreshRequest = () => setAdditionalAttempt((value) => value + 1);
        window.addEventListener("focus", refreshRequest);
        return () => window.removeEventListener("focus", refreshRequest);
    }, []);

    const requiredMandatoryIds = new Set([
        ...(additionalOptions?.unselectedMandatoryCourseIds ?? []),
        ...(data?.schedule.mandatoryCourses.map((course) => course.course) ?? []),
    ]);
    const mandatoryOutstanding = [...requiredMandatoryIds].some(
        (id) =>
            !workingCourses.some(
                (course) => course.category === "Mandatory" && course.course === id,
            ),
    );
    const selectedAdditionalIds = new Set(
        workingCourses
            .filter((course) => course.category === "Additional")
            .map((course) => course.course),
    );

    const additionalCourseRows = [
        ...[
            ...(additionalOptions?.courses ?? []),
            ...savedCourses
                .filter((course) => course.category === "Additional")
                .map((course) => ({ ...course, _id: course.course, recommendedSemester: null })),
        ]
            .filter(
                (course, index, courses) =>
                    courses.findIndex((other) => other._id === course._id) === index,
            )
            .filter((course) => !selectedAdditionalIds.has(course._id))
            .map((course) => ({
                ...course,
                isAdded: false,
            })),
        ...workingCourses
            .filter((course) => course.category === "Additional")
            .map((course) => ({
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
    const selectedCourses = [
        ...workingCourses,
        ...(data?.schedule.bachelorProject
            ? [{ ...data.schedule.bachelorProject, category: "Bachelor project" }]
            : []),
    ];

    const bachelorMode = Boolean(data?.schedule.bachelorProject);
    const settlementBlocked = Boolean(
        requestStatusError || (draftExtraHoursRequest && !draftExtraHoursRequest.activated),
    );
    const accompanyingCount =
        (data?.schedule.mandatoryCourses.length ?? 0) +
        (data?.schedule.additionalCourses.length ?? 0);
    const choiceKey = `${data?.student.studentId}-${data?.term._id}`;
    const scheduleMode = bachelorMode
        ? "project"
        : accompanyingCount > 0 || normalChoice === choiceKey || data?.schedule.status !== "draft"
          ? "normal"
          : null;
    const isReadOnly = data !== null && (data.schedule.status !== "draft" || !data.term.isActive);
    const selectedHours = selectedCourses.reduce((total, course) => total + course.creditHours, 0);
    const baseAllowedHours =
        data?.creditSummary.effectiveAllowedHours ?? data?.creditSummary.baseAllowedHours ?? null;

    const creditProgress =
        baseAllowedHours !== null && baseAllowedHours > 0
            ? Math.min(100, (selectedHours / baseAllowedHours) * 100)
            : 0;

    const exceedsBase = baseAllowedHours !== null && selectedHours > baseAllowedHours;

    async function handleAddCourse(courseId: string, category: "mandatory" | "additional") {
        if (!data || isReadOnly || addingCourseId || removingCourseId || draftAction) return;

        if (!bachelorMode) {
            if (workingCourses.some((course) => course.course === courseId)) return;
            const candidate =
                category === "mandatory"
                    ? (mandatoryCandidates.find((course) => course.courseId === courseId) ??
                      savedCourses.find((course) => course.course === courseId))
                    : (additionalOptions?.courses.find((course) => course._id === courseId) ??
                      savedCourses.find((course) => course.course === courseId));
            if (!candidate) {
                setAddError(
                    "Course details are unavailable. Refresh the course list and try again.",
                );
                return;
            }
            setLocalDraft({
                key: draftKey,
                courses: [
                    ...workingCourses,
                    {
                        course: courseId,
                        courseCode: candidate.courseCode,
                        courseName: candidate.courseName,
                        creditHours: candidate.creditHours,
                        category: category === "mandatory" ? "Mandatory" : "Additional",
                    },
                ],
            });
            setAddError(null);
            setDraftError(null);
            return;
        }
        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;

        setAddingCourseId(courseId);
        setAddError(null);

        setDraftError(null);

        try {
            const addCourse = category === "mandatory" ? addMandatoryCourse : addAdditionalCourse;
            const updatedSchedule = await addCourse(targetStudentId, targetTermId, courseId);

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
            setAddError(err instanceof Error ? err.message : "Unable to add the course.");
        } finally {
            setAddingCourseId(null);
        }
    }
    async function refreshCourseLists(targetStudentId: string, targetTermId: string) {
        setAdditionalLoading(true);
        setAdditionalError(null);
        try {
            const [details, options, extra, status] = await Promise.all([
                getAdvisingScheduleDetails(targetStudentId, targetTermId),
                getEligibleAdditionalCourses(targetStudentId, targetTermId),
                getExtraHoursOptions(targetStudentId, targetTermId).catch(() => null),
                getDraftExtraHoursRequest(targetStudentId, targetTermId)
                    .then((result) => ({ ...result, error: null }))
                    .catch((err: unknown) => ({
                        request: null,
                        error:
                            err instanceof Error
                                ? err.message
                                : "Unable to refresh request status.",
                    })),
            ]);
            if (!details) throw new Error("The saved draft could not be refreshed.");
            setData((current) =>
                current &&
                current.student.studentId === targetStudentId &&
                current.term._id === targetTermId
                    ? { ...current, ...details }
                    : current,
            );
            setAdditionalOptions(options);
            setExtraHoursOptions(extra);
            setDraftExtraHoursRequest(status.request);
            setRequestStatusError(status.error);
            setAdditionalSearch("");
            setNormalChoice(`${targetStudentId}-${targetTermId}`);
        } catch (err) {
            setAdditionalError(
                err instanceof Error ? err.message : "Unable to refresh available courses.",
            );
            throw err;
        } finally {
            setAdditionalLoading(false);
        }
    }
    async function handleRemoveAdditionalCourse(courseId: string) {
        if (!data || isReadOnly || addingCourseId || removingCourseId || draftAction) {
            return;
        }

        if (!bachelorMode) {
            setLocalDraft({
                key: draftKey,
                courses: workingCourses.filter((course) => course.course !== courseId),
            });
            setAddError(null);
            setDraftError(null);
            return;
        }
        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;

        setRemovingCourseId(courseId);
        setAddError(null);

        setDraftError(null);

        try {
            const updatedSchedule = await removeAdditionalCourse(
                targetStudentId,
                targetTermId,
                courseId,
            );
            setNormalChoice(choiceKey);
            setAdditionalSearch("");
            setActiveTab("additional");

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
            await refreshCourseLists(targetStudentId, targetTermId);
        } catch (err) {
            setAddError(err instanceof Error ? err.message : "Unable to remove the course.");
        } finally {
            setRemovingCourseId(null);
        }
    }
    async function persistDraft() {
        if (!data) throw new Error("No draft is loaded.");
        if (!dirty)
            return {
                schedule: data.schedule,
                creditSummary: data.creditSummary,
                creditAllowanceError: data.creditAllowanceError,
            };
        const details = await saveDraftCourses(data.student.studentId, data.term._id, {
            expectedUpdatedAt: data.schedule.updatedAt,
            mandatoryCourseIds: workingCourses
                .filter((course) => course.category === "Mandatory")
                .map((course) => course.course),
            additionalCourseIds: workingCourses
                .filter((course) => course.category === "Additional")
                .map((course) => course.course),
        });
        setData((current) =>
            current?.student.studentId === data.student.studentId &&
            current.term._id === data.term._id
                ? { ...current, ...details }
                : current,
        );
        setLocalDraft(null);
        return details;
    }
    async function handleSaveDraft() {
        if (!dirty || draftAction || isReadOnly) return;
        setDraftAction("save");
        setDraftError(null);
        try {
            await persistDraft();
            setAdditionalAttempt((value) => value + 1);
        } catch (err) {
            setDraftError(
                err instanceof Error
                    ? err.message
                    : "Unable to save draft. Your changes are still here.",
            );
        } finally {
            setDraftAction(null);
        }
    }
    async function handleContinueToSlots() {
        if (
            !data ||
            isReadOnly ||
            addingCourseId ||
            removingCourseId ||
            draftAction ||
            settlementBlocked
        )
            return;

        const targetStudentId = data.student.studentId;
        const targetTermId = data.term._id;
        setDraftAction("continue");
        setDraftError(null);

        try {
            // Persist local changes before validating and moving to slots.
            await persistDraft();
            const details = await getAdvisingScheduleDetails(targetStudentId, targetTermId);
            if (!details) throw new Error("The saved draft could not be found.");
            if (details.schedule.status !== "draft") {
                throw new Error("This schedule is no longer a draft. Refresh the page.");
            }

            setData((current) =>
                current &&
                current.student.studentId === targetStudentId &&
                current.term._id === targetTermId
                    ? { ...current, ...details }
                    : current,
            );

            const options = await getEligibleAdditionalCourses(targetStudentId, targetTermId);
            setAdditionalOptions(options);
            if (options.unselectedMandatoryCourseIds.length > 0) {
                throw new Error("Address all mandatory courses before continuing to slots.");
            }
            if (
                details.schedule.mandatoryCourses.length +
                    details.schedule.additionalCourses.length ===
                    0 &&
                !details.schedule.bachelorProject
            ) {
                throw new Error("Select at least one course before continuing to slots.");
            }
            if (details.creditAllowanceError || details.creditSummary.baseAllowedHours === null) {
                throw new Error("A valid credit allowance is required before continuing.");
            }
            if (
                details.creditSummary.selectedHours >
                (details.creditSummary.effectiveAllowedHours ??
                    details.creditSummary.baseAllowedHours)
            ) {
                throw new Error("The selected courses exceed the current base credit allowance.");
            }

            await continueCourseDraftToSlots(targetStudentId, targetTermId);
            allowNavigation.current = true;
            navigate(`${slotsPath}?termId=${encodeURIComponent(targetTermId)}`);
        } catch (err) {
            setDraftError(err instanceof Error ? err.message : "Unable to verify the saved draft.");
        } finally {
            allowNavigation.current = false;
            setDraftAction(null);
        }
    }

    return (
        <Stack gap={24} className="course-selection-page course-selection-reference">
            <Modal
                opened={blocker.state === "blocked"}
                onClose={() => {
                    if (blocker.state === "blocked") blocker.reset();
                }}
                title="Unsaved course changes"
                centered
            >
                <Stack>
                    <Text size="sm">
                        Your course selection has not been saved. Stay on this page to save it, or
                        leave and discard these changes.
                    </Text>
                    <Group justify="flex-end">
                        <Button
                            variant="default"
                            onClick={() => {
                                if (blocker.state === "blocked") blocker.reset();
                            }}
                        >
                            Keep editing
                        </Button>
                        <Button
                            color="red"
                            onClick={() => {
                                if (blocker.state === "blocked") blocker.proceed();
                            }}
                        >
                            Discard and leave
                        </Button>
                    </Group>
                </Stack>
            </Modal>
            <AdvisingScheduleWorkflowHeader
                studentId={studentId ?? ""}
                studentName={data?.student.fullName}
                major={data?.student.major}
                semester={data?.student.currentSemester}
                termName={data?.term.name}
                step={1}
                backTo={`/advising-students/${encodeURIComponent(studentId ?? "")}`}
            />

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
                            onClick={() => setAttempt((value) => value + 1)}
                            style={{ alignSelf: "flex-start" }}
                        >
                            Retry
                        </Button>
                    </Stack>
                </Alert>
            ) : data ? (
                <>
                    {isReadOnly && (
                        <Alert color="blue" title="Read-only schedule">
                            {data.schedule.status !== "draft"
                                ? "This schedule is no longer a draft and cannot be edited here."
                                : "This academic term is inactive. You can view the saved draft."}
                        </Alert>
                    )}

                    <details
                        className="course-semester-plan"
                        open={semesterPlanOpen}
                        onToggle={(event) => setSemesterPlanOpen(event.currentTarget.open)}
                    >
                        <summary>
                            <span className="semester-plan-toggle-label">
                                {semesterPlanOpen ? "Hide semester plan" : "Show semester plan"}
                            </span>
                            {" · "}
                            Semester plan ·{" "}
                            {bachelorMode
                                ? "Bachelor project"
                                : scheduleMode
                                  ? "Coursework"
                                  : "Choose a plan"}
                        </summary>
                        <BachelorProjectCard
                            key={choiceKey}
                            studentId={data.student.studentId}
                            termId={data.term._id}
                            season={data.term.season ?? ""}
                            schedule={data.schedule}
                            editable={data.schedule.status === "draft" && data.term.isActive}
                            mode={scheduleMode}
                            onChooseNormal={() => setNormalChoice(choiceKey)}
                            changeBlockedReason={
                                dirty
                                    ? "Save or discard your course changes before changing the semester plan."
                                    : additionalLoading
                                      ? "Checking request status before allowing plan changes."
                                      : draftExtraHoursRequest
                                        ? draftExtraHoursRequest.activated
                                            ? "The semester plan is locked while settled accompanying courses are active. Reverse the request before changing the plan."
                                            : "The semester plan is locked while the accompanying-course request is awaiting approval or settlement."
                                        : requestStatusError
                                          ? "Refresh request status before changing the semester plan."
                                          : null
                            }
                            onChanged={async () => {
                                const details = await getAdvisingScheduleDetails(
                                    data.student.studentId,
                                    data.term._id,
                                );
                                if (!details)
                                    throw new Error("Unable to refresh the saved semester plan.");
                                setData((current) =>
                                    current ? { ...current, ...details } : current,
                                );
                                setAdditionalAttempt((value) => value + 1);
                            }}
                        />
                    </details>
                    {data.schedule.bachelorProject && (
                        <BachelorTopicAssignment
                            key={`topic-${data.schedule.bachelorProject.course}`}
                            studentId={data.student.studentId}
                            termId={data.term._id}
                            showEmpty
                        />
                    )}
                    <style>{`
                        /* Cap only the lists, leaving controls outside their scroll areas.
                           The mandatory table lives in MandatoryCoursesCard, so scope
                           its table wrapper here without changing that component. */
                        @media (min-width: ${theme.breakpoints.lg}) {
                            .advising-course-selection .available-course-scroll,
                            .advising-course-selection .mandatory-course-list div:has(> table) {
                                max-height: min(420px, 50dvh);
                                overflow-y: auto;
                                scrollbar-gutter: stable;
                            }
                            .advising-course-selection .selected-course-scroll {
                                max-height: min(300px, 35dvh);
                                overflow-y: auto;
                                scrollbar-gutter: stable;
                            }
                            .advising-course-selection .available-course-scroll thead,
                            .advising-course-selection .mandatory-course-list thead {
                                position: sticky;
                                top: 0;
                                z-index: 1;
                                background: #f7f9fc;
                            }
                        }
                    `}</style>
                    {scheduleMode && (
                        <Grid align="flex-start" className="advising-course-selection">
                            {/* Available courses */}
                            <Grid.Col span={{ base: 12, lg: 7 }}>
                                <Paper
                                    className="schedule-course-picker"
                                    radius={24}
                                    p="xl"
                                    withBorder
                                    style={{
                                        borderColor: "var(--mantine-color-gray-2)",
                                    }}
                                >
                                    {bachelorMode ? (
                                        <BachelorAccompanyingCourses
                                            key={`${choiceKey}-${draftExtraHoursRequest?.id ?? "new"}`}
                                            studentId={data.student.studentId}
                                            termId={data.term._id}
                                            options={extraHoursOptions}
                                            request={draftExtraHoursRequest}
                                            loading={additionalLoading}
                                            error={
                                                requestStatusError ||
                                                additionalError ||
                                                (!additionalLoading &&
                                                !extraHoursOptions &&
                                                !draftExtraHoursRequest
                                                    ? "Accompanying-course requests are unavailable for this student. Check eligibility and request status."
                                                    : null)
                                            }
                                            readOnly={isReadOnly}
                                            onSubmitted={async () => {
                                                const result = await getDraftExtraHoursRequest(
                                                    data.student.studentId,
                                                    data.term._id,
                                                );
                                                setDraftExtraHoursRequest(result.request);
                                                setAdditionalAttempt((value) => value + 1);
                                            }}
                                        />
                                    ) : (
                                        <Stack gap="md">
                                            <Title order={2} className="course-panel-title">
                                                Course selection
                                            </Title>

                                            {isReadOnly ? (
                                                <Text size="sm" c="dimmed">
                                                    View the saved courses in Selected Courses.
                                                    Course selection is unavailable for this
                                                    schedule.
                                                </Text>
                                            ) : (
                                                <Stack gap="sm">
                                                    {addError && (
                                                        <Alert
                                                            color="red"
                                                            title="Course could not be updated"
                                                            withCloseButton
                                                            onClose={() => setAddError(null)}
                                                        >
                                                            {addError}
                                                        </Alert>
                                                    )}

                                                    <Tabs
                                                        value={activeTab}
                                                        onChange={setActiveTab}
                                                        color="brand"
                                                        keepMounted={false}
                                                        styles={{
                                                            list: {
                                                                borderColor: "#e3e7ef",
                                                                gap: 24,
                                                            },
                                                            tab: {
                                                                padding: "16px 0",
                                                                fontWeight: 600,
                                                                fontSize: 15,
                                                            },
                                                            panel: { paddingTop: 20 },
                                                        }}
                                                    >
                                                        <Tabs.List>
                                                            <Tabs.Tab
                                                                value="mandatory"
                                                                style={{
                                                                    color:
                                                                        activeTab === "mandatory"
                                                                            ? "var(--mantine-color-brand-7)"
                                                                            : "var(--mantine-color-gray-6)",
                                                                }}
                                                            >
                                                                Mandatory
                                                            </Tabs.Tab>
                                                            <Tabs.Tab
                                                                value="additional"
                                                                style={{
                                                                    color:
                                                                        activeTab === "additional"
                                                                            ? "var(--mantine-color-brand-7)"
                                                                            : "var(--mantine-color-gray-6)",
                                                                }}
                                                                rightSection={
                                                                    mandatoryOutstanding ? (
                                                                        <IconLock size={14} />
                                                                    ) : undefined
                                                                }
                                                            >
                                                                {bachelorMode
                                                                    ? "Other accompanying courses"
                                                                    : "Additional courses"}
                                                            </Tabs.Tab>
                                                        </Tabs.List>
                                                        <Tabs.Panel value="mandatory">
                                                            <Box
                                                                className="mandatory-course-list"
                                                                role="region"
                                                                aria-label="Mandatory courses"
                                                            >
                                                                <MandatoryCoursesCard
                                                                    layout="table"
                                                                    canRequestRemoval={
                                                                        user?.role === "Advisor"
                                                                    }
                                                                    requireExtraHours={bachelorMode}
                                                                    key={data.student.studentId}
                                                                    studentId={
                                                                        data.student.studentId
                                                                    }
                                                                    selectedCourseIds={workingCourses
                                                                        .filter(
                                                                            (course) =>
                                                                                course.category ===
                                                                                "Mandatory",
                                                                        )
                                                                        .map(
                                                                            (course) =>
                                                                                course.course,
                                                                        )}
                                                                    addingCourseId={addingCourseId}
                                                                    selectionDisabled={
                                                                        baseAllowedHours === null ||
                                                                        addingCourseId !== null ||
                                                                        removingCourseId !== null ||
                                                                        draftAction !== null
                                                                    }
                                                                    onAdd={(courseId) => {
                                                                        void handleAddCourse(
                                                                            courseId,
                                                                            "mandatory",
                                                                        );
                                                                    }}
                                                                    extraHoursCourseIds={
                                                                        draftExtraHoursRequest ||
                                                                        requestStatusError ||
                                                                        additionalLoading
                                                                            ? []
                                                                            : extraHoursOptions?.courses.map(
                                                                                  (c) => c._id,
                                                                              )
                                                                    }
                                                                    requestedCourseIds={draftExtraHoursRequest?.courses.map(
                                                                        (c) => c.id,
                                                                    )}
                                                                    extraHoursRequestStatus={
                                                                        draftExtraHoursRequest?.status
                                                                    }
                                                                    onRequestExtraHours={(
                                                                        courseId,
                                                                    ) =>
                                                                        navigate(
                                                                            `/advising-students/${encodeURIComponent(data.student.studentId)}/extra-hours?termId=${encodeURIComponent(data.term._id)}&courseId=${encodeURIComponent(courseId)}`,
                                                                        )
                                                                    }
                                                                />
                                                            </Box>
                                                        </Tabs.Panel>
                                                        <Tabs.Panel value="additional">
                                                            <Stack gap="md">
                                                                {additionalLoading &&
                                                                additionalOptions === null ? (
                                                                    <Group justify="center" py={40}>
                                                                        <Loader
                                                                            size="sm"
                                                                            color="brand"
                                                                        />
                                                                        <Text size="sm" c="dimmed">
                                                                            Loading eligible
                                                                            courses…
                                                                        </Text>
                                                                    </Group>
                                                                ) : additionalError ? (
                                                                    <Alert
                                                                        color="red"
                                                                        title="Unable to load courses"
                                                                    >
                                                                        <Text size="sm">
                                                                            {additionalError}
                                                                        </Text>
                                                                        <Button
                                                                            mt="sm"
                                                                            size="compact-sm"
                                                                            variant="light"
                                                                            onClick={() =>
                                                                                setAdditionalAttempt(
                                                                                    (value) =>
                                                                                        value + 1,
                                                                                )
                                                                            }
                                                                        >
                                                                            Retry
                                                                        </Button>
                                                                    </Alert>
                                                                ) : mandatoryOutstanding ? (
                                                                    <Group
                                                                        gap="md"
                                                                        align="flex-start"
                                                                        wrap="nowrap"
                                                                        py="md"
                                                                        role="status"
                                                                    >
                                                                        <Box
                                                                            p={10}
                                                                            style={{
                                                                                display: "flex",
                                                                                flexShrink: 0,
                                                                                alignItems:
                                                                                    "center",
                                                                                justifyContent:
                                                                                    "center",
                                                                                background:
                                                                                    "var(--mantine-color-brand-0)",
                                                                                borderRadius: 12,
                                                                                color: "var(--mantine-color-brand-5)",
                                                                            }}
                                                                        >
                                                                            <IconLock
                                                                                size={24}
                                                                                stroke={1.5}
                                                                            />
                                                                        </Box>
                                                                        <Stack
                                                                            gap={6}
                                                                            style={{ minWidth: 0 }}
                                                                        >
                                                                            <Text fw={600}>
                                                                                Mandatory courses
                                                                                come first
                                                                            </Text>
                                                                            <Text
                                                                                size="sm"
                                                                                c="dimmed"
                                                                                lh={1.5}
                                                                            >
                                                                                Include each
                                                                                mandatory course in
                                                                                the draft, or obtain
                                                                                an approved removal,
                                                                                to unlock additional
                                                                                courses.
                                                                            </Text>
                                                                            <Button
                                                                                variant="subtle"
                                                                                color="brand"
                                                                                size="compact-sm"
                                                                                rightSection={
                                                                                    <IconArrowRight
                                                                                        size={16}
                                                                                    />
                                                                                }
                                                                                onClick={() =>
                                                                                    setActiveTab(
                                                                                        "mandatory",
                                                                                    )
                                                                                }
                                                                                style={{
                                                                                    alignSelf:
                                                                                        "flex-start",
                                                                                }}
                                                                            >
                                                                                Back to mandatory
                                                                                courses
                                                                            </Button>
                                                                        </Stack>
                                                                    </Group>
                                                                ) : (
                                                                    <>
                                                                        <TextInput
                                                                            aria-label="Search additional courses"
                                                                            placeholder="Search course name or code"
                                                                            leftSection={
                                                                                <IconSearch
                                                                                    size={17}
                                                                                />
                                                                            }
                                                                            value={additionalSearch}
                                                                            onChange={(event) =>
                                                                                setAdditionalSearch(
                                                                                    event
                                                                                        .currentTarget
                                                                                        .value,
                                                                                )
                                                                            }
                                                                            radius="md"
                                                                            size="md"
                                                                        />
                                                                        <Box
                                                                            className="available-course-scroll"
                                                                            ref={
                                                                                availableCoursesRef
                                                                            }
                                                                            role="region"
                                                                            aria-label="Available additional courses"
                                                                            tabIndex={0}
                                                                            style={{
                                                                                overflowX: "auto",
                                                                            }}
                                                                        >
                                                                            <Table
                                                                                miw={440}
                                                                                verticalSpacing="lg"
                                                                                horizontalSpacing="md"
                                                                                styles={{
                                                                                    th: {
                                                                                        color: "#8894a8",
                                                                                        fontSize: 11,
                                                                                        textTransform:
                                                                                            "uppercase",
                                                                                        letterSpacing: 1,
                                                                                        background:
                                                                                            "#f7f9fc",
                                                                                        paddingTop: 10,
                                                                                        paddingBottom: 10,
                                                                                    },
                                                                                    td: {
                                                                                        borderColor:
                                                                                            "#edf0f5",
                                                                                    },
                                                                                }}
                                                                            >
                                                                                <Table.Thead>
                                                                                    <Table.Tr>
                                                                                        <Table.Th>
                                                                                            Course
                                                                                        </Table.Th>
                                                                                        <Table.Th ta="right">
                                                                                            Credit
                                                                                            hrs
                                                                                        </Table.Th>
                                                                                        <Table.Th ta="right">
                                                                                            Action
                                                                                        </Table.Th>
                                                                                    </Table.Tr>
                                                                                </Table.Thead>
                                                                                <Table.Tbody>
                                                                                    {filteredAdditionalCourses.map(
                                                                                        (
                                                                                            course,
                                                                                        ) => {
                                                                                            const requested =
                                                                                                !course.isAdded &&
                                                                                                draftExtraHoursRequest?.courses.some(
                                                                                                    (
                                                                                                        c,
                                                                                                    ) =>
                                                                                                        c.id ===
                                                                                                        course._id,
                                                                                                );
                                                                                            const requestExtra =
                                                                                                !draftExtraHoursRequest &&
                                                                                                !requestStatusError &&
                                                                                                !additionalLoading &&
                                                                                                extraHoursOptions?.courses.some(
                                                                                                    (
                                                                                                        c,
                                                                                                    ) =>
                                                                                                        c._id ===
                                                                                                        course._id,
                                                                                                );
                                                                                            const reason =
                                                                                                course.isAdded
                                                                                                    ? null
                                                                                                    : bachelorMode &&
                                                                                                        !requestExtra
                                                                                                      ? "Unavailable for a new project request. Check permitted categories and any existing request."
                                                                                                      : mandatoryOutstanding
                                                                                                        ? "Address mandatory courses first."
                                                                                                        : baseAllowedHours ===
                                                                                                            null
                                                                                                          ? "Credit allowance is unavailable."
                                                                                                          : selectedHours +
                                                                                                                  course.creditHours >
                                                                                                                  baseAllowedHours &&
                                                                                                              !requestExtra
                                                                                                            ? "This course exceeds the remaining active allowance."
                                                                                                            : null;
                                                                                            return (
                                                                                                <Table.Tr
                                                                                                    key={
                                                                                                        course._id
                                                                                                    }
                                                                                                    style={{
                                                                                                        backgroundColor:
                                                                                                            course.isAdded
                                                                                                                ? "#f7f9fc"
                                                                                                                : undefined,
                                                                                                    }}
                                                                                                >
                                                                                                    <Table.Td>
                                                                                                        <Text
                                                                                                            size="sm"
                                                                                                            fw={
                                                                                                                700
                                                                                                            }
                                                                                                        >
                                                                                                            {
                                                                                                                course.courseCode
                                                                                                            }
                                                                                                        </Text>
                                                                                                        <Text
                                                                                                            size="sm"
                                                                                                            c="dimmed"
                                                                                                            mt={
                                                                                                                4
                                                                                                            }
                                                                                                        >
                                                                                                            {
                                                                                                                course.courseName
                                                                                                            }
                                                                                                        </Text>
                                                                                                        {course.recommendedSemester !==
                                                                                                            null && (
                                                                                                            <Text
                                                                                                                size="xs"
                                                                                                                c="dimmed"
                                                                                                                mt={
                                                                                                                    5
                                                                                                                }
                                                                                                            >
                                                                                                                Semester{" "}
                                                                                                                {
                                                                                                                    course.recommendedSemester
                                                                                                                }
                                                                                                            </Text>
                                                                                                        )}
                                                                                                    </Table.Td>
                                                                                                    <Table.Td ta="right">
                                                                                                        <Text
                                                                                                            fw={
                                                                                                                600
                                                                                                            }
                                                                                                        >
                                                                                                            {
                                                                                                                course.creditHours
                                                                                                            }
                                                                                                        </Text>
                                                                                                    </Table.Td>
                                                                                                    <Table.Td ta="right">
                                                                                                        {requested ? (
                                                                                                            <Badge
                                                                                                                color="orange"
                                                                                                                variant="light"
                                                                                                                tt="none"
                                                                                                                role="status"
                                                                                                            >
                                                                                                                {draftExtraHoursRequest?.status ===
                                                                                                                "Pending"
                                                                                                                    ? "Pending approval"
                                                                                                                    : "Approved · not active"}
                                                                                                            </Badge>
                                                                                                        ) : (
                                                                                                            <Tooltip
                                                                                                                label={
                                                                                                                    reason ??
                                                                                                                    ""
                                                                                                                }
                                                                                                                disabled={
                                                                                                                    !reason
                                                                                                                }
                                                                                                                withArrow
                                                                                                            >
                                                                                                                <span
                                                                                                                    style={{
                                                                                                                        display:
                                                                                                                            "inline-block",
                                                                                                                    }}
                                                                                                                >
                                                                                                                    <Button
                                                                                                                        variant="light"
                                                                                                                        color="brand"
                                                                                                                        radius="md"
                                                                                                                        size="compact-sm"
                                                                                                                        loading={
                                                                                                                            !course.isAdded &&
                                                                                                                            addingCourseId ===
                                                                                                                                course._id
                                                                                                                        }
                                                                                                                        disabled={
                                                                                                                            course.isAdded ||
                                                                                                                            reason !==
                                                                                                                                null ||
                                                                                                                            addingCourseId !==
                                                                                                                                null ||
                                                                                                                            removingCourseId !==
                                                                                                                                null ||
                                                                                                                            draftAction !==
                                                                                                                                null
                                                                                                                        }
                                                                                                                        styles={{
                                                                                                                            root: course.isAdded
                                                                                                                                ? {
                                                                                                                                      backgroundColor:
                                                                                                                                          "#eaf2ff",
                                                                                                                                      color: "#527cb5",
                                                                                                                                      opacity: 1,
                                                                                                                                  }
                                                                                                                                : undefined,
                                                                                                                        }}
                                                                                                                        onClick={() => {
                                                                                                                            if (
                                                                                                                                requestExtra
                                                                                                                            )
                                                                                                                                navigate(
                                                                                                                                    `/advising-students/${encodeURIComponent(data.student.studentId)}/extra-hours?termId=${encodeURIComponent(data.term._id)}&courseId=${encodeURIComponent(course._id)}`,
                                                                                                                                );
                                                                                                                            else
                                                                                                                                void handleAddCourse(
                                                                                                                                    course._id,
                                                                                                                                    "additional",
                                                                                                                                );
                                                                                                                        }}
                                                                                                                    >
                                                                                                                        {course.isAdded
                                                                                                                            ? "✓ Added"
                                                                                                                            : requestExtra
                                                                                                                              ? "Request extra hours"
                                                                                                                              : "Add"}
                                                                                                                    </Button>
                                                                                                                </span>
                                                                                                            </Tooltip>
                                                                                                        )}
                                                                                                    </Table.Td>
                                                                                                </Table.Tr>
                                                                                            );
                                                                                        },
                                                                                    )}
                                                                                </Table.Tbody>
                                                                            </Table>
                                                                        </Box>
                                                                        {filteredAdditionalCourses.length ===
                                                                            0 && (
                                                                            <Stack
                                                                                gap={4}
                                                                                py="xl"
                                                                                align="center"
                                                                            >
                                                                                <Text
                                                                                    size="sm"
                                                                                    fw={600}
                                                                                >
                                                                                    {additionalSearch.trim()
                                                                                        ? "No matching courses"
                                                                                        : "No eligible additional courses"}
                                                                                </Text>
                                                                                <Text
                                                                                    size="sm"
                                                                                    c="dimmed"
                                                                                >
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
                                    )}
                                </Paper>
                            </Grid.Col>

                            {/* Selected courses */}
                            <Grid.Col span={{ base: 12, lg: 5 }}>
                                <Paper
                                    className="schedule-selection-summary"
                                    radius={24}
                                    p={24}
                                    withBorder
                                    style={{
                                        borderColor: "var(--mantine-color-gray-2)",
                                    }}
                                >
                                    <Stack gap={12}>
                                        <Group justify="space-between" align="center" gap="sm">
                                            <Group gap={10} align="baseline">
                                                <Title order={2} className="course-panel-title">
                                                    {bachelorMode
                                                        ? "Bachelor-project semester"
                                                        : "Selected courses"}
                                                </Title>
                                                <Text fz={12} c="dimmed">
                                                    {selectedCourses.length} selected
                                                </Text>
                                            </Group>

                                            <Badge
                                                variant="light"
                                                color={
                                                    data.schedule.status === "processed"
                                                        ? "green"
                                                        : "brand"
                                                }
                                                tt="none"
                                            >
                                                {statusLabels[data.schedule.status]}
                                            </Badge>
                                        </Group>

                                        <Text
                                            size="sm"
                                            c="dimmed"
                                            className="course-selection-count-detail"
                                        >
                                            {bachelorMode ? (
                                                draftExtraHoursRequest &&
                                                !draftExtraHoursRequest.activated ? (
                                                    `${accompanyingCount} active · ${draftExtraHoursRequest.courses.length} awaiting approval or settlement`
                                                ) : (
                                                    `${accompanyingCount} of 4 accompanying courses active`
                                                )
                                            ) : (
                                                <>
                                                    {selectedCourses.length}{" "}
                                                    {selectedCourses.length === 1
                                                        ? "course"
                                                        : "courses"}{" "}
                                                    selected
                                                </>
                                            )}
                                        </Text>
                                        <Stack gap="sm">
                                            {bachelorMode ? (
                                                <Paper p={16} radius="md" bg="brand.0">
                                                    <Stack gap="sm">
                                                        <Text fw={600}>
                                                            Project + accompanying courses
                                                        </Text>
                                                        <Group>
                                                            <Badge variant="light">
                                                                Core: maximum 2
                                                            </Badge>
                                                            <Badge variant="light">
                                                                Humanities: maximum 2
                                                            </Badge>
                                                        </Group>
                                                        <Text size="sm">
                                                            Humanities: German, Seminar,
                                                            Introduction to Management and Project
                                                            Management.
                                                        </Text>
                                                        <Text fw={600}>
                                                            {selectedHours} / 34 active credit hours
                                                        </Text>
                                                        {draftExtraHoursRequest &&
                                                            !draftExtraHoursRequest.activated && (
                                                                <Text size="sm">
                                                                    {
                                                                        draftExtraHoursRequest.proposedTotal
                                                                    }{" "}
                                                                    total hours after approval and
                                                                    settlement.
                                                                </Text>
                                                            )}
                                                        <Text size="sm" c="dimmed">
                                                            The project is included in this total.
                                                            Accompanying courses become selected
                                                            only after extra-hours approval and
                                                            successful payment or confirmed
                                                            deferral.
                                                        </Text>
                                                    </Stack>
                                                </Paper>
                                            ) : (
                                                <>
                                                    <Box
                                                        p={16}
                                                        style={{
                                                            background: exceedsBase
                                                                ? "var(--mantine-color-orange-0)"
                                                                : "var(--mantine-color-brand-0)",
                                                            borderRadius: 12,
                                                        }}
                                                    >
                                                        <Stack gap={10}>
                                                            <Group gap={4}>
                                                                <Text
                                                                    size="xs"
                                                                    fw={600}
                                                                    c="dimmed"
                                                                    tt="uppercase"
                                                                    style={{
                                                                        letterSpacing: "0.6px",
                                                                    }}
                                                                >
                                                                    Credit Allowance
                                                                </Text>
                                                            </Group>

                                                            <Group
                                                                justify="space-between"
                                                                align="baseline"
                                                                gap="sm"
                                                            >
                                                                <Group gap={4} align="baseline">
                                                                    <Text
                                                                        fz={30}
                                                                        fw={700}
                                                                        lh={1}
                                                                        style={{
                                                                            letterSpacing: "-0.8px",
                                                                        }}
                                                                    >
                                                                        {selectedHours}
                                                                    </Text>
                                                                    <Text
                                                                        fz={22}
                                                                        fw={500}
                                                                        c="dimmed"
                                                                        lh={1}
                                                                    >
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
                                                                        c={
                                                                            exceedsBase
                                                                                ? "orange.8"
                                                                                : "brand.8"
                                                                        }
                                                                    >
                                                                        {exceedsBase
                                                                            ? `${selectedHours - baseAllowedHours} hrs over allowance`
                                                                            : selectedHours ===
                                                                                baseAllowedHours
                                                                              ? "Active allowance reached"
                                                                              : `${baseAllowedHours - selectedHours} hrs remaining`}
                                                                    </Text>
                                                                )}
                                                            </Group>

                                                            {baseAllowedHours !== null && (
                                                                <Box
                                                                    role="progressbar"
                                                                    aria-label="Selected credits against active allowance"
                                                                    aria-valuemin={0}
                                                                    aria-valuemax={baseAllowedHours}
                                                                    aria-valuenow={Math.min(
                                                                        selectedHours,
                                                                        baseAllowedHours,
                                                                    )}
                                                                    aria-valuetext={`${selectedHours} selected out of ${baseAllowedHours} active allowed credit hours`}
                                                                    mt={2}
                                                                    style={{
                                                                        height: 5,
                                                                        borderRadius: 999,
                                                                        overflow: "hidden",
                                                                        background: exceedsBase
                                                                            ? "var(--mantine-color-orange-1)"
                                                                            : "var(--mantine-color-brand-1)",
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
                                                                            transition:
                                                                                "width 180ms ease",
                                                                        }}
                                                                    />
                                                                </Box>
                                                            )}
                                                        </Stack>
                                                    </Box>
                                                </>
                                            )}
                                            {requestStatusError && (
                                                <Alert
                                                    color="orange"
                                                    title="Extra-hours status unavailable"
                                                >
                                                    {requestStatusError}
                                                </Alert>
                                            )}
                                            {draftExtraHoursRequest && (
                                                <Paper
                                                    p={18}
                                                    radius="md"
                                                    bg="orange.0"
                                                    withBorder
                                                    style={{
                                                        borderColor:
                                                            "var(--mantine-color-orange-2)",
                                                    }}
                                                >
                                                    <Stack gap={12}>
                                                        <Group justify="space-between" gap={8}>
                                                            <Text fw={600} size="sm">
                                                                Extra hours requested
                                                            </Text>
                                                            <Badge
                                                                color={
                                                                    draftExtraHoursRequest.activated
                                                                        ? "green"
                                                                        : "orange"
                                                                }
                                                                variant="light"
                                                                tt="none"
                                                            >
                                                                {draftExtraHoursRequest.activated
                                                                    ? "Active"
                                                                    : draftExtraHoursRequest.status ===
                                                                        "Pending"
                                                                      ? "Pending coordinator review"
                                                                      : "Approved"}
                                                            </Badge>
                                                        </Group>
                                                        <Text fw={700} fz={24}>
                                                            +{draftExtraHoursRequest.extraHours}{" "}
                                                            credit hours
                                                        </Text>
                                                        {draftExtraHoursRequest.canWithdraw && (
                                                            <WithdrawExtraHoursButton
                                                                requestId={
                                                                    draftExtraHoursRequest.id
                                                                }
                                                                onWithdrawn={async () => {
                                                                    await refreshCourseLists(
                                                                        data.student.studentId,
                                                                        data.term._id,
                                                                    );
                                                                    setActiveTab("additional");
                                                                }}
                                                            />
                                                        )}
                                                        {draftExtraHoursRequest.courses.map(
                                                            (course) => (
                                                                <Box key={course.id}>
                                                                    <Text fw={600} size="sm">
                                                                        {course.courseCode} ·{" "}
                                                                        {course.creditHours ?? "—"}{" "}
                                                                        course hours
                                                                    </Text>
                                                                    <Text size="xs" c="dimmed">
                                                                        {course.courseName} ·{" "}
                                                                        {course.extraHours} extra
                                                                        hours requested
                                                                    </Text>
                                                                </Box>
                                                            ),
                                                        )}
                                                        <Text size="sm">
                                                            Proposed total:{" "}
                                                            <b>
                                                                {draftExtraHoursRequest.proposedTotal ??
                                                                    "—"}{" "}
                                                                hours
                                                            </b>{" "}
                                                            · EGP{" "}
                                                            {draftExtraHoursRequest.totalCost.toLocaleString()}
                                                        </Text>
                                                        <Text size="xs" c="dimmed">
                                                            {draftExtraHoursRequest.activated
                                                                ? `${draftExtraHoursRequest.settlementStatus}. These hours and courses are included in the active draft.`
                                                                : draftExtraHoursRequest.status ===
                                                                    "Pending"
                                                                  ? "Awaiting coordinator approval. These hours are not included in the active allowance."
                                                                  : `Settlement: ${draftExtraHoursRequest.settlementStatus ?? "Awaiting payment or confirmed deferral"}. Approval alone does not activate these hours.`}
                                                        </Text>
                                                    </Stack>
                                                </Paper>
                                            )}
                                            {data.creditSummary.isOnProbation === true && (
                                                <Text size="xs" c="orange.8">
                                                    Probation · Allowance reduced by 25% and rounded
                                                    up. No increases permitted.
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
                                            <Box
                                                className="selected-course-scroll"
                                                ref={selectedCoursesRef}
                                                role="region"
                                                aria-label="Selected draft courses"
                                                tabIndex={0}
                                            >
                                                <style>{`
                                                .draft-remove-action:hover:not(:disabled):not([data-disabled]) {
                                                    color: var(--mantine-color-red-7);
                                                    background: var(--mantine-color-red-0);
                                                }
                                                .draft-remove-action:focus-visible {
                                                    outline: 2px solid var(--mantine-color-brand-5);
                                                    outline-offset: 2px;
                                                }
                                            `}</style>
                                                {selectedCourses.map((course, index) => (
                                                    <Box
                                                        key={course.course}
                                                        data-course-row
                                                        style={{
                                                            display: "grid",
                                                            gridTemplateColumns:
                                                                "minmax(0, 1fr) auto",
                                                            columnGap: 16,
                                                            alignItems: "start",
                                                            padding: "14px 0",
                                                            borderBottom:
                                                                index < selectedCourses.length - 1
                                                                    ? "1px solid var(--mantine-color-gray-2)"
                                                                    : undefined,
                                                        }}
                                                    >
                                                        <Box style={{ minWidth: 0 }}>
                                                            <Group gap={8} align="baseline">
                                                                <Text size="sm" fw={700} lh={1.35}>
                                                                    {course.courseCode}
                                                                </Text>
                                                                <Badge
                                                                    variant="light"
                                                                    color="brand"
                                                                    size="sm"
                                                                >
                                                                    {course.category}
                                                                </Badge>
                                                            </Group>
                                                            <Text
                                                                size="sm"
                                                                c="dimmed"
                                                                mt={3}
                                                                lh={1.4}
                                                                style={{ overflowWrap: "anywhere" }}
                                                            >
                                                                {course.courseName}
                                                            </Text>
                                                        </Box>

                                                        <Box
                                                            style={{
                                                                display: "flex",
                                                                flexDirection: "row",
                                                                alignItems: "center",
                                                                gap: 8,
                                                            }}
                                                        >
                                                            <Text
                                                                size="sm"
                                                                fw={600}
                                                                lh={1.35}
                                                                style={{ whiteSpace: "nowrap" }}
                                                            >
                                                                {course.creditHours}
                                                                <Text
                                                                    component="span"
                                                                    size="xs"
                                                                    c="dimmed"
                                                                    fw={400}
                                                                >
                                                                    {" "}
                                                                    hrs
                                                                </Text>
                                                            </Text>
                                                            {(course.category === "Additional" ||
                                                                (!bachelorMode &&
                                                                    course.category ===
                                                                        "Mandatory")) &&
                                                                !isReadOnly && (
                                                                    <Tooltip
                                                                        label="Remove from draft"
                                                                        withArrow
                                                                    >
                                                                        <span
                                                                            style={{
                                                                                display:
                                                                                    "inline-flex",
                                                                            }}
                                                                        >
                                                                            <ActionIcon
                                                                                className="draft-remove-action"
                                                                                variant="subtle"
                                                                                color="gray"
                                                                                size={32}
                                                                                radius="md"
                                                                                aria-label={`Remove ${course.courseCode} from draft`}
                                                                                loading={
                                                                                    removingCourseId ===
                                                                                    course.course
                                                                                }
                                                                                disabled={
                                                                                    addingCourseId !==
                                                                                        null ||
                                                                                    removingCourseId !==
                                                                                        null ||
                                                                                    draftAction !==
                                                                                        null
                                                                                }
                                                                                onClick={() => {
                                                                                    void handleRemoveAdditionalCourse(
                                                                                        course.course,
                                                                                    );
                                                                                }}
                                                                            >
                                                                                <IconX size={16} />
                                                                            </ActionIcon>
                                                                        </span>
                                                                    </Tooltip>
                                                                )}
                                                        </Box>
                                                    </Box>
                                                ))}
                                            </Box>
                                        )}

                                        <Divider />

                                        {!isReadOnly &&
                                            (additionalLoading ||
                                                mandatoryOutstanding ||
                                                additionalError ||
                                                !additionalOptions) && (
                                                <>
                                                    <Group gap={8} align="flex-start" wrap="nowrap">
                                                        {additionalLoading ? (
                                                            <Loader size={16} color="brand" />
                                                        ) : mandatoryOutstanding ||
                                                          additionalError ||
                                                          !additionalOptions ? (
                                                            <IconAlertTriangle
                                                                size={18}
                                                                color="var(--mantine-color-orange-7)"
                                                                style={{
                                                                    flexShrink: 0,
                                                                    marginTop: 2,
                                                                }}
                                                            />
                                                        ) : (
                                                            <IconCircleCheck
                                                                size={18}
                                                                color="var(--mantine-color-green-7)"
                                                                style={{
                                                                    flexShrink: 0,
                                                                    marginTop: 2,
                                                                }}
                                                            />
                                                        )}
                                                        <Text size="sm" c="dimmed">
                                                            {additionalLoading
                                                                ? "Checking mandatory courses…"
                                                                : additionalError ||
                                                                    !additionalOptions
                                                                  ? "Mandatory-course checks are unavailable."
                                                                  : mandatoryOutstanding
                                                                    ? "Address the remaining mandatory courses before continuing."
                                                                    : "All mandatory courses are included or have an approved removal."}
                                                        </Text>
                                                    </Group>
                                                    <Divider />
                                                </>
                                            )}

                                        <Text size="xs" c="dimmed">
                                            {dirty
                                                ? "Unsaved changes"
                                                : formatSavedTime(data.schedule.updatedAt)}
                                        </Text>

                                        {!isReadOnly && (
                                            <Stack gap={12}>
                                                <Box className="schedule-draft-actions">
                                                    <Tooltip
                                                        label={
                                                            dirty
                                                                ? "Save your selected courses to this draft."
                                                                : "There are no unsaved course changes."
                                                        }
                                                        withArrow
                                                    >
                                                        <span>
                                                            <Button
                                                                fullWidth
                                                                disabled={
                                                                    !dirty || draftAction !== null
                                                                }
                                                                loading={draftAction === "save"}
                                                                onClick={() =>
                                                                    void handleSaveDraft()
                                                                }
                                                                size="md"
                                                                leftSection={
                                                                    <IconDeviceFloppy size={17} />
                                                                }
                                                            >
                                                                Save draft
                                                            </Button>
                                                        </span>
                                                    </Tooltip>
                                                    <Tooltip
                                                        label={
                                                            settlementBlocked
                                                                ? "Resolve the extra-hours request and payment or confirmed deferral before continuing."
                                                                : "Address mandatory courses and stay within the credit allowance first."
                                                        }
                                                        disabled={
                                                            !settlementBlocked &&
                                                            !mandatoryOutstanding &&
                                                            !exceedsBase &&
                                                            baseAllowedHours !== null
                                                        }
                                                        withArrow
                                                    >
                                                        <span
                                                            style={{ display: "flex", minWidth: 0 }}
                                                        >
                                                            <Button
                                                                fullWidth
                                                                color="brand"
                                                                radius="md"
                                                                size="md"
                                                                rightSection={
                                                                    <IconArrowRight size={18} />
                                                                }
                                                                loading={draftAction === "continue"}
                                                                disabled={
                                                                    settlementBlocked ||
                                                                    selectedCourses.length === 0 ||
                                                                    mandatoryOutstanding ||
                                                                    additionalLoading ||
                                                                    Boolean(additionalError) ||
                                                                    !additionalOptions ||
                                                                    baseAllowedHours === null ||
                                                                    exceedsBase ||
                                                                    addingCourseId !== null ||
                                                                    removingCourseId !== null ||
                                                                    draftAction !== null
                                                                }
                                                                onClick={() => {
                                                                    void handleContinueToSlots();
                                                                }}
                                                            >
                                                                Continue to slots
                                                            </Button>
                                                        </span>
                                                    </Tooltip>
                                                </Box>

                                                {settlementBlocked && (
                                                    <Alert
                                                        color="orange"
                                                        title="Extra-hours request unresolved"
                                                    >
                                                        Continue to slots unlocks after payment or
                                                        confirmed deferral activates the courses, or
                                                        after the request is rejected or cancelled.
                                                        A failed payment must be retried or the
                                                        request cancelled. Refresh this page after
                                                        settlement.
                                                    </Alert>
                                                )}
                                                {draftError && (
                                                    <Alert
                                                        color="red"
                                                        title="Draft could not be updated"
                                                    >
                                                        {draftError}
                                                    </Alert>
                                                )}
                                                <Text size="xs" c="dimmed" ta="center">
                                                    Select courses, then save your draft. Continuing
                                                    to slots also saves your changes.
                                                </Text>
                                            </Stack>
                                        )}
                                    </Stack>
                                </Paper>
                            </Grid.Col>
                        </Grid>
                    )}
                </>
            ) : null}
        </Stack>
    );
}
