import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { Alert, Avatar, Badge, Box, Button, Grid, Group, Loader, Paper, Stack, Text, Title } from "@mantine/core";
import { IconArrowLeft, IconArrowRight, IconChevronRight } from "@tabler/icons-react";
import { AppHeader } from "../../components/AppHeader.tsx";
import { AdvisingInteractiveCalendar } from "../../components/AdvisingInteractiveCalendar.tsx";
import { assignAdvisingSlot, changeAdvisingSlot, getAdvisingCourseSlots, getAdvisingScheduleDetails, removeAdvisingSlot, type AdvisingCourseSlots, type AdvisingOfferingSlot, type AdvisingScheduleDetails } from "../../api/advisingSchedules.ts";
import { getActiveTerm, getTerm } from "../../api/terms.ts";
import { getStudentById, type StudentDetails } from "../../api/students.ts";

type PageData = AdvisingScheduleDetails & { student: StudentDetails; termName: string; termSeason: string; termActive: boolean };

export function AdvisingSlotSelectionPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const requestedTermId = searchParams.get("termId");
    const [data, setData] = useState<PageData | null>(null);
    const [catalogue, setCatalogue] = useState<Record<string, AdvisingCourseSlots>>({});
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [focusedCourseId, setFocusedCourseId] = useState<string | null>(null);
    const [selectedAssignedSlotId, setSelectedAssignedSlotId] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [slotError, setSlotError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        async function load() {
            if (!studentId) { setError("Student ID is missing."); setLoading(false); return; }
            setLoading(true); setError(null);
            try {
                const [student, term] = await Promise.all([getStudentById(studentId), requestedTermId ? getTerm(requestedTermId) : getActiveTerm()]);
                if (!term) throw new Error("No active academic term is configured.");
                const details = await getAdvisingScheduleDetails(studentId, term._id);
                if (!details) throw new Error("No advising draft exists for this student and term.");
                const courses = [...details.schedule.mandatoryCourses, ...details.schedule.additionalCourses];
                const entries = await Promise.all(courses.map(async (course) => [course.course, await getAdvisingCourseSlots(studentId, term._id, course.course)] as const));
                if (!cancelled) { setData({ ...details, student, termName: term.name, termSeason: term.season, termActive: term.isActive }); setCatalogue(Object.fromEntries(entries)); }
            } catch (reason) { if (!cancelled) setError(reason instanceof Error ? reason.message : "Unable to load slot selection."); }
            finally { if (!cancelled) setLoading(false); }
        }
        void load(); return () => { cancelled = true; };
    }, [studentId, requestedTermId]);

    const studentPath = `/advising-students/${encodeURIComponent(studentId ?? "")}`;
    const reviewPath = `/advising-students/${encodeURIComponent(studentId ?? "")}/advising-schedule/review?termId=${encodeURIComponent(data?.schedule.termId ?? requestedTermId ?? "")}`;
    const courses = data ? [...data.schedule.mandatoryCourses, ...data.schedule.additionalCourses] : [];
    const focusedCourse = courses.find((course) => course.course === focusedCourseId) ?? null;
    const selectedAssignment = data?.schedule.selectedSlots.find((slot) => slot.slotId === selectedAssignedSlotId);
    async function chooseCandidate(slot: AdvisingOfferingSlot) {
        if (!data || !focusedCourse || busy) return;
        setBusy(true); setSlotError(null);
        try {
            const old = data.schedule.selectedSlots.find((entry) => entry.course === focusedCourse.course && catalogue[focusedCourse.course]?.offering.slots.find((candidate) => candidate.id === entry.slotId)?.type === slot.type);
            const payload = { termId: data.schedule.termId, courseId: focusedCourse.course, offeringId: catalogue[focusedCourse.course]!.offering._id, slotId: slot.id };
            const schedule = old ? await changeAdvisingSlot(data.student.studentId, old.slotId, payload) : await assignAdvisingSlot(data.student.studentId, payload);
            setData((current) => current ? { ...current, schedule } : current); setSelectedAssignedSlotId(null);
        } catch (reason) { setSlotError(reason instanceof Error ? reason.message : "Unable to save this slot."); }
        finally { setBusy(false); }
    }
    async function removeSelected() {
        if (!data || !selectedAssignment || busy) return;
        if (!window.confirm("Remove this assigned slot?")) return;
        setBusy(true); setSlotError(null);
        try { const schedule = await removeAdvisingSlot(data.student.studentId, selectedAssignment.slotId, data.schedule.termId, selectedAssignment.course); setData((current) => current ? { ...current, schedule } : current); setSelectedAssignedSlotId(null); }
        catch (reason) { setSlotError(reason instanceof Error ? reason.message : "Unable to remove this slot."); }
        finally { setBusy(false); }
    }
    return <Stack gap="lg">
        <Button component={Link} to={studentPath} variant="subtle" color="gray" size="compact-sm" leftSection={<IconArrowLeft size={16} />} style={{ alignSelf: "flex-start", paddingLeft: 0 }}>Back to Student</Button>
        <AppHeader title="Create advising schedule." subtitle="Select the slots for this student’s schedule" />
        {loading ? <Group justify="center" py={60}><Loader /><Text c="dimmed">Loading draft slots…</Text></Group> : error ? <Alert color="red" title="Unable to open slot selection">{error}</Alert> : data ? <>
            <Group justify="space-between" align="center" gap="md" py={8}>
                <Group gap={12} wrap="nowrap"><Avatar color="brand" radius="xl" size={46}>{data.student.fullName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</Avatar><Box><Text fw={600} size="md">{data.student.fullName}</Text><Text size="sm" c="dimmed">{data.student.studentId} · {data.student.major === "CS" ? "Computer Science" : "Digital Media Engineering"}</Text></Box></Group>
                <Group gap={24}><Box><Text size="xs" c="dimmed">Current semester</Text><Text size="sm" fw={600}>Semester {data.student.currentSemester}</Text></Box><Box><Text size="xs" c="dimmed">Academic term</Text><Text size="sm" fw={600}>{data.termName}</Text></Box></Group>
            </Group>
            <Group gap="sm" pb="md" style={{ borderBottom: "1px solid var(--mantine-color-gray-3)" }}><Text size="sm" c="dimmed">1 · Courses</Text><IconChevronRight size={14} color="gray" /><Badge color="brand" variant="light" size="lg" radius="sm" tt="none">2 · Slots</Badge><IconChevronRight size={14} color="gray" /><Text size="sm" c="dimmed">3 · Review</Text></Group>
            <Grid align="flex-start"><Grid.Col span={{ base: 12, lg: 8 }}><Paper withBorder p="md" radius="md"><AdvisingInteractiveCalendar schedule={data.schedule} catalogue={catalogue} courses={courses} activeCourse={focusedCourse} onSlotClick={chooseCandidate} onAssignedClick={setSelectedAssignedSlotId} busy={busy} message={slotError} /></Paper></Grid.Col><Grid.Col span={{ base: 12, lg: 4 }}><Paper withBorder p="md" radius="md"><Stack><Title order={3}>Selected courses</Title><Text size="sm" c="dimmed">Select a course, then click its available sessions on the calendar.</Text>{courses.map((course) => { const details = catalogue[course.course]; const assigned = data.schedule.selectedSlots.filter((slot) => slot.course === course.course); const required = details?.course.requiredSessionCounts; return <Paper key={course.course} p="sm" withBorder radius="sm" style={{ cursor: "pointer", borderColor: focusedCourse?.course === course.course ? "var(--mantine-color-brand-5)" : undefined }} onClick={() => { setFocusedCourseId(course.course); setSelectedAssignedSlotId(null); }}><Text fw={700}>{course.courseCode}</Text><Text size="sm" c="dimmed">{course.courseName} · {course.creditHours} hrs</Text>{required && <Text size="xs" mt={4}>L {assigned.filter((entry) => catalogue[course.course]?.offering.slots.find((slot) => slot.id === entry.slotId)?.type === "Lecture").length}/{required.Lecture} · T {assigned.filter((entry) => catalogue[course.course]?.offering.slots.find((slot) => slot.id === entry.slotId)?.type === "Tutorial").length}/{required.Tutorial} · Lab {assigned.filter((entry) => catalogue[course.course]?.offering.slots.find((slot) => slot.id === entry.slotId)?.type === "Lab").length}/{required.Lab}</Text>}</Paper>; })}{selectedAssignment && <Alert color="blue" title="Assigned session selected"><Group><Button size="xs" color="red" onClick={() => void removeSelected()} loading={busy}>Remove slot</Button><Text size="xs">Click another available session of the same type to change it.</Text></Group></Alert>}</Stack></Paper></Grid.Col></Grid>
            <Group justify="flex-end"><Button color="brand" rightSection={<IconArrowRight size={18} />} onClick={() => navigate(reviewPath)}>Continue to review</Button></Group>
        </> : null}
    </Stack>;
}
