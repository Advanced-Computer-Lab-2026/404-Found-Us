import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Flex,
    Paper,
    Stack,
    Tabs,
    Text,
    ActionIcon,
    Tooltip,
    Group,
} from "@mantine/core";
import { IconArrowsLeftRight, IconCalendarOff, IconLock } from "@tabler/icons-react";
import { ApiError } from "../api/client.ts";
import {
    getRegisteredCourses,
    type RegisteredCourses as RegisteredCoursesPayload,
} from "../api/scheduleCourses.ts";
import {
    getMyPreferences,
    getMySchedule,
    type MyPreferences,
    type ScheduleMeeting,
    type UnmetPreference,
    type WeeklySchedule,
} from "../api/schedules.ts";
import { getMySlotChangeRequests, type SlotChangeRequest } from "../api/slotChanges.ts";
import { MyPreferencesForm, UnmetPreferencesAlert } from "./CreatePreference.tsx";
import { RegisteredCourses } from "./RegisteredCourses.tsx";
import { GoogleCalendarButton } from "./GoogleCalendarButton.tsx";
import { NextClassLine } from "./schedule/NextClassLine.tsx";
import { ScheduleExportActions } from "./ScheduleExportActions.tsx";
import { SlotChangeRequestList } from "./SlotChangeRequestList.tsx";
import { SlotChangePanel } from "./SlotChangePanel.tsx";
import { meetingKey } from "./meetingKey.ts";
import type { ScheduleCardState } from "./schedule/ScheduleCard.tsx";
import { SCHEDULE_SESSION_STYLES } from "./scheduleSessionStyles.ts";
import { WeeklyScheduleCalendar } from "./WeeklySchedule.tsx";
import { errorMessage } from "../utils/errors.ts";
import { formatDate, formatDateTime } from "../utils/format.ts";
import { LoadingState } from "./ui/PageStates.tsx";
import { StatusBadge } from "./ui/StatusBadge.tsx";

const TABS = ["schedule", "courses", "requests", "preferences"] as const;
type TabValue = (typeof TABS)[number];

function isTab(value: string | null): value is TabValue {
    return (TABS as readonly string[]).includes(value ?? "");
}

function daysLeft(value: string): number {
    return Math.ceil((new Date(value).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
}

type Phase = "preparing" | "review" | "processed";

const STEPS = ["Your preferences", "Advisor's draft", "Your review", "Processed"];

function currentStep(phase: Phase, preferencesSent: boolean): number {
    if (phase === "processed") return 4;
    if (phase === "review") return 3;
    return preferencesSent ? 2 : 1;
}

function ProgressSteps({ step }: { step: number }) {
    return (
        <Box
            component="ol"
            aria-label="Advising progress"
            m={0}
            p={0}
            style={{
                listStyle: "none",
                display: "grid",
                gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                gap: 10,
            }}
        >
            {STEPS.map((label, index) => {
                const number = index + 1;
                const reached = number <= step;
                return (
                    <Box
                        component="li"
                        key={label}
                        aria-current={number === step ? "step" : undefined}
                    >
                        <Box
                            h={4}
                            mb={8}
                            style={{
                                borderRadius: 999,
                                background: reached
                                    ? "var(--mantine-color-brand-5)"
                                    : "var(--mantine-color-gray-1)",
                            }}
                        />
                        <Text
                            fz="xs"
                            fw={number === step ? 700 : 400}
                            c={reached ? undefined : "dimmed"}
                        >
                            {label}
                        </Text>
                    </Box>
                );
            })}
        </Box>
    );
}

/**
 * The advising student's "My schedule": one status card that says where they
 * are and what to do next, then tabs for the schedule, courses, slot-change
 * requests (Req 40-42) and preferences (Req 57). Processing the schedule is
 * the Advisor's or Coordinator's step, so the student only sends it back or
 * asks for a different slot.
 */
export function AdvisingStudentSchedule() {
    const [params, setParams] = useSearchParams();

    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
    const [unavailable, setUnavailable] = useState<string | null>(null);
    const [scheduleError, setScheduleError] = useState<string | null>(null);
    const [scheduleLoaded, setScheduleLoaded] = useState(false);

    const [courses, setCourses] = useState<RegisteredCoursesPayload | null>(null);
    const [coursesError, setCoursesError] = useState<string | null>(null);

    const [preferences, setPreferences] = useState<MyPreferences | null>(null);
    const [unmetPreferences, setUnmetPreferences] = useState<UnmetPreference[]>([]);

    const [requests, setRequests] = useState<SlotChangeRequest[]>([]);
    const [requestsError, setRequestsError] = useState<string | null>(null);

    // Req 40 on the timetable: pick a class, then send from the side panel.
    // ?pick=1 (from the Slot-change requests page) opens pick mode straight away.
    const [picking, setPicking] = useState(() => params.get("pick") === "1");
    const [picked, setPicked] = useState<ScheduleMeeting | null>(null);
    const [sentFor, setSentFor] = useState<string | null>(null);

    const loadRequests = useCallback(() => {
        getMySlotChangeRequests()
            .then((result) => setRequests(result.requests))
            .catch((err: unknown) => setRequestsError(errorMessage(err)));
    }, []);

    useEffect(() => {
        let cancelled = false;

        getMySchedule()
            .then((result) => {
                if (!cancelled) setSchedule(result);
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                if (err instanceof ApiError && err.status === 404) {
                    setUnavailable(err.message);
                } else {
                    setScheduleError(errorMessage(err));
                }
            })
            .finally(() => {
                if (!cancelled) setScheduleLoaded(true);
            });

        getRegisteredCourses()
            .then((result) => {
                if (!cancelled) setCourses(result);
            })
            .catch((err: unknown) => {
                if (!cancelled && !(err instanceof ApiError && err.status === 404)) {
                    setCoursesError(errorMessage(err));
                }
            });

        getMyPreferences()
            .then((result) => {
                if (cancelled) return;
                setPreferences(result);
                setUnmetPreferences(result.unmetPreferences);
            })
            .catch(() => undefined);

        loadRequests();

        return () => {
            cancelled = true;
        };
    }, [loadRequests]);

    const phase: Phase =
        schedule?.status === "processed"
            ? "processed"
            : schedule?.status === "ready_for_review"
              ? "review"
              : "preparing";

    const pendingRequests = requests.filter((request) => request.status === "pending");
    const pendingKeys = new Set(
        pendingRequests.map((request) =>
            meetingKey({
                courseCode: request.courseCode,
                sessionType: request.sessionType,
                day: request.currentSlot.day,
                startTime: request.currentSlot.startTime,
            }),
        ),
    );
    const canRespond = phase === "review" && Boolean(schedule?.canRespond);

    const requestedTab = params.get("tab");
    const defaultTab: TabValue = phase === "preparing" ? "preferences" : "schedule";
    const tab: TabValue = isTab(requestedTab) ? requestedTab : defaultTab;

    function selectTab(value: string | null) {
        if (!isTab(value)) return;
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                next.set("tab", value);
                next.delete("pick");
                return next;
            },
            { replace: true },
        );
    }

    // Drops ?pick=1 so a reload doesn't reopen pick mode.
    function clearPickParam() {
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                next.delete("pick");
                return next;
            },
            { replace: true },
        );
    }

    function openSlotChange(meeting: ScheduleMeeting | null) {
        setPicked(meeting);
        setSentFor(null);
        setPicking(true);
        selectTab("schedule");
    }

    function cancelSlotChange() {
        setPicking(false);
        setPicked(null);
        clearPickParam();
    }

    if (!scheduleLoaded) {
        return <LoadingState variant="schedule" />;
    }

    if (scheduleError) return <Alert color="red">{scheduleError}</Alert>;

    const deadline = preferences?.advisingDeadline ?? null;
    const remaining = deadline ? daysLeft(deadline) : null;
    // In review, but the advising deadline has passed: no more slot-change requests.
    const reviewClosed = phase === "review" && preferences !== null && !preferences.isOpen;
    const step = currentStep(phase, Boolean(preferences?.preferences));

    const title =
        phase === "processed"
            ? "Your schedule is final"
            : phase === "review"
              ? "Your schedule is ready for review"
              : "Your advisor is preparing your schedule";

    let subtitle: string;
    if (phase === "processed") {
        subtitle =
            "Your advisor has processed it. You can print or download it from the Schedule tab.";
    } else if (phase === "review") {
        subtitle = reviewClosed
            ? "The review period has ended. Your advisor will process your schedule."
            : deadline && remaining !== null && remaining >= 0
              ? `Review it before ${formatDateTime(deadline)} · ${remaining} ${remaining === 1 ? "day" : "days"} left`
              : "Check your classes. You can ask for a different slot before the deadline.";
    } else if (preferences?.isOpen && deadline) {
        subtitle = `You can send scheduling preferences until ${formatDateTime(deadline)}.`;
    } else {
        subtitle = "You'll see it here once your advisor marks it ready for review.";
    }

    // Req 40: what each class on the timetable offers. In pick mode the class itself
    // is the button; otherwise a small control asks for a different slot.
    function slotChangeCardState(meeting: ScheduleMeeting): ScheduleCardState {
        const pending = pendingKeys.has(meetingKey(meeting));
        const note = pending ? { text: "Change pending", color: "orange.8" } : undefined;
        if (!canRespond) return { note };

        const session = SCHEDULE_SESSION_STYLES[meeting.sessionType].label;
        if (picking) {
            if (pending) return { note, dimmed: true };
            const selected = picked !== null && meetingKey(picked) === meetingKey(meeting);
            return {
                onClick: () => setPicked(meeting),
                ariaLabel: `Change ${meeting.courseCode} ${session}, ${meeting.day} ${meeting.startTime}`,
                ariaPressed: selected,
                selected,
            };
        }
        return {
            note,
            action: pending ? undefined : (
                <Tooltip label="Ask for a different slot" withArrow>
                    <ActionIcon
                        size={22}
                        variant="subtle"
                        color="gray"
                        className="print-hidden"
                        aria-label={`Request a different slot for ${meeting.courseCode} ${session}`}
                        onClick={() => openSlotChange(meeting)}
                    >
                        <IconArrowsLeftRight size={13} />
                    </ActionIcon>
                </Tooltip>
            ),
        };
    }

    return (
        <Stack gap={16}>
            {phase === "processed" && schedule && !schedule.projectOnly ? (
                // Every step is done, so the next class takes the progress card's place.
                <NextClassLine schedule={schedule} />
            ) : (
                <Paper px={20} py={10} className="print-hidden">
                    <Stack gap={10}>
                        <Flex justify="space-between" align="center" gap={20} wrap="wrap">
                            <Group gap={12} align="baseline" flex={1}>
                                <Text fz="md" fw={600}>
                                    {title}
                                </Text>
                                <Text fz="sm" c="dimmed">
                                    {subtitle}
                                </Text>
                            </Group>

                            {canRespond && (
                                <Button
                                    leftSection={<IconArrowsLeftRight size={16} />}
                                    onClick={() => openSlotChange(null)}
                                >
                                    Request slot change
                                </Button>
                            )}
                        </Flex>

                        <ProgressSteps step={step} />

                        {reviewClosed && deadline && (
                            <Alert color="gray" variant="light" icon={<IconLock size={18} />}>
                                Slot-change requests closed on {formatDateTime(deadline)}.
                            </Alert>
                        )}

                        {(schedule?.revisionComments?.length ?? 0) > 0 && phase !== "processed" && (
                            <Box>
                                <Text fz="xs" fw={600} c="dimmed" mb={6}>
                                    Your earlier comments
                                </Text>
                                <Stack gap={6}>
                                    {schedule!.revisionComments.map((item) => (
                                        <Text key={`${item.createdAt}-${item.body}`} fz="sm">
                                            “{item.body}”{" "}
                                            <Text component="span" fz="xs" c="dimmed">
                                                · {formatDate(item.createdAt)}
                                            </Text>
                                        </Text>
                                    ))}
                                </Stack>
                            </Box>
                        )}
                    </Stack>
                </Paper>
            )}

            <Tabs value={tab} onChange={selectTab} color="brand" keepMounted={false}>
                <Tabs.List className="print-hidden" mb={12}>
                    <Tabs.Tab value="schedule">Schedule</Tabs.Tab>
                    <Tabs.Tab value="courses">Courses</Tabs.Tab>
                    <Tabs.Tab
                        value="requests"
                        rightSection={
                            pendingRequests.length > 0 ? (
                                <Badge size="sm" color="orange" variant="filled" circle>
                                    {pendingRequests.length}
                                </Badge>
                            ) : undefined
                        }
                    >
                        Slot changes
                    </Tabs.Tab>
                    <Tabs.Tab
                        value="preferences"
                        rightSection={
                            unmetPreferences.length > 0 ? (
                                <Badge size="sm" color="orange" variant="light" circle>
                                    !
                                </Badge>
                            ) : undefined
                        }
                    >
                        Preferences
                    </Tabs.Tab>
                    {tab === "schedule" && !picking && (
                        <Group gap={8} ml="auto" my={2} wrap="nowrap">
                            {phase === "processed" && (
                                <StatusBadge status="Processed" label="Final" size="lg" />
                            )}
                            <GoogleCalendarButton />
                            {schedule && phase !== "preparing" && (
                                <ScheduleExportActions schedule={schedule} />
                            )}
                        </Group>
                    )}
                </Tabs.List>

                <Tabs.Panel value="schedule">
                    {schedule && phase !== "preparing" ? (
                        <Stack gap={20}>
                            {sentFor && (
                                <Alert
                                    color="green"
                                    variant="light"
                                    className="print-hidden"
                                    withCloseButton
                                    onClose={() => setSentFor(null)}
                                >
                                    Request sent for {sentFor}. It's marked “Change pending” on your
                                    timetable until your advisor answers. You can follow it, or
                                    withdraw it, in the Slot changes tab.
                                </Alert>
                            )}

                            {picking && canRespond && (
                                <Flex
                                    className="print-hidden"
                                    justify="space-between"
                                    align="center"
                                    gap={12}
                                    p="12px 18px"
                                    bg="brand.6"
                                    c="white"
                                    style={{ borderRadius: 16 }}
                                >
                                    <Flex align="center" gap={10}>
                                        <IconArrowsLeftRight size={18} />
                                        <Text fz="sm" fw={600}>
                                            Click the lecture, tutorial or lab you want to change
                                        </Text>
                                    </Flex>
                                    <Button
                                        variant="outline"
                                        color="white"
                                        size="sm"
                                        onClick={cancelSlotChange}
                                    >
                                        Cancel
                                    </Button>
                                </Flex>
                            )}

                            <Flex
                                gap={16}
                                align="stretch"
                                direction={{ base: "column", lg: "row" }}
                            >
                                <Box id="printable-schedule" style={{ flex: 1, minWidth: 0 }}>
                                    <Paper px={20} py={14}>
                                        <WeeklyScheduleCalendar
                                            schedule={schedule}
                                            cardState={slotChangeCardState}
                                        />
                                    </Paper>
                                </Box>

                                {picking && canRespond && (
                                    <Box w={{ base: "100%", lg: 330 }} style={{ flexShrink: 0 }}>
                                        <SlotChangePanel
                                            meeting={picked}
                                            deadlineLabel={
                                                deadline ? formatDateTime(deadline) : null
                                            }
                                            onSent={(meeting) => {
                                                setPicking(false);
                                                clearPickParam();
                                                setPicked(null);
                                                setSentFor(
                                                    `${meeting.courseCode} ${meeting.sessionType}`,
                                                );
                                                loadRequests();
                                            }}
                                        />
                                    </Box>
                                )}
                            </Flex>
                        </Stack>
                    ) : (
                        <Paper p={40}>
                            <Stack align="center" gap={10}>
                                <IconCalendarOff size={30} color="var(--mantine-color-gray-5)" />
                                <Text fw={600}>Your schedule isn't available yet</Text>
                                <Text fz="sm" c="dimmed" ta="center" maw={440}>
                                    {unavailable ??
                                        "Your advisor is working on it. Meanwhile, make sure your preferences are up to date."}
                                </Text>
                                {preferences?.isOpen && (
                                    <Button
                                        variant="light"
                                        mt={6}
                                        onClick={() => selectTab("preferences")}
                                    >
                                        Review my preferences
                                    </Button>
                                )}
                            </Stack>
                        </Paper>
                    )}
                </Tabs.Panel>

                <Tabs.Panel value="courses">
                    <Stack gap={20}>
                        {coursesError && <Alert color="red">{coursesError}</Alert>}
                        {courses ? (
                            <RegisteredCourses
                                courses={courses.courses}
                                totalCreditHours={courses.totalRegisteredCreditHours}
                                creditHoursComplete={courses.creditHoursComplete}
                            />
                        ) : (
                            !coursesError && (
                                <Paper p={32}>
                                    <Text c="dimmed">No registered courses yet.</Text>
                                </Paper>
                            )
                        )}
                    </Stack>
                </Tabs.Panel>

                <Tabs.Panel value="requests">
                    <Stack gap={20}>
                        {canRespond && (
                            <Flex justify="flex-end">
                                <Button
                                    leftSection={<IconArrowsLeftRight size={16} />}
                                    onClick={() => openSlotChange(null)}
                                >
                                    {requests.length > 0
                                        ? "Request another slot change"
                                        : "Request slot change"}
                                </Button>
                            </Flex>
                        )}
                        {requestsError && <Alert color="red">{requestsError}</Alert>}
                        <SlotChangeRequestList
                            requests={requests}
                            onUpdated={(request) =>
                                setRequests((current) =>
                                    current.map((item) =>
                                        item.id === request.id ? request : item,
                                    ),
                                )
                            }
                            emptyText={
                                canRespond
                                    ? "No slot-change requests yet. Use the ⇄ button on a class, or “Request slot change” above, to ask for a different slot."
                                    : "No slot-change requests. You can ask for a different slot while your schedule is ready for review."
                            }
                        />
                    </Stack>
                </Tabs.Panel>

                <Tabs.Panel value="preferences">
    {preferences !== null && !preferences.isOpen ? (
        <Paper px={22} py={16}>
            <Flex justify="space-between" align="center" gap={12} wrap="wrap" pb={12}>
                <Text fz={17} fw={600}>
                    Scheduling preferences
                </Text>
                <Badge color="gray" variant="light" size="lg" radius="xl">
                    {deadline ? `Closed ${formatDateTime(deadline)}` : "Closed"}
                </Badge>
            </Flex>
            <Stack
                align="center"
                gap={4}
                py={28}
                style={{ borderTop: "1px solid var(--mantine-color-gray-2)" }}
            >
                <IconLock size={24} color="var(--mantine-color-gray-6)" />
                <Text fw={600}>The deadline has passed</Text>
                <Text fz="sm" c="dimmed" ta="center">
                    {deadline
                        ? `Scheduling preferences closed on ${formatDateTime(deadline)}. `
                        : ""}
                    You can no longer make changes.
                </Text>
            </Stack>
        </Paper>
    ) : (
        <Stack gap={20}>
            <UnmetPreferencesAlert items={unmetPreferences} />
            <MyPreferencesForm onUnmetChange={setUnmetPreferences} />
        </Stack>
    )}
</Tabs.Panel>
            </Tabs>
        </Stack>
    );
}
