import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import {
    Alert,
    Badge,
    Box,
    Button,
    Flex,
    Loader,
    Paper,
    Select,
    Stack,
    Table,
    Text,
} from "@mantine/core";
import {
    IconAlertCircle,
    IconChevronLeft,
    IconDownload,
} from "@tabler/icons-react";

import { AppHeader } from "../components/AppHeader.tsx";
import { useAuth } from "../context/AuthContext.tsx";
import {
    downloadAdvisingStudentTranscriptPdf,
    getAdvisingStudentTranscript,
    type AdvisingStudentTranscript,
    type TranscriptTerm,
} from "../api/advisors.ts";

function formatOptionalNumber(value: number | null): string {
    if (value == null || Number.isNaN(value)) {
        return "—";
    }

    return String(value);
}

function formatGpa(value: number | null): string {
    if (value == null || Number.isNaN(value)) {
        return "—";
    }

    return value.toFixed(2);
}

function statusColor(status: string): string {
    switch (status) {
        case "completed":
            return "green";
        case "failed":
            return "red";
        case "current":
            return "blue";
        default:
            return "gray";
    }
}

// Req 55: transcript for one attended academic year
export function TranscriptPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const { studentId: routeStudentId } = useParams<{ studentId?: string }>();
    const { user } = useAuth();

    const resolvedStudentId =
        routeStudentId ??
        (user?.role === "Advising Student" ? user.studentId : undefined);

    const isStaffView =
        user?.role === "Advisor" || user?.role === "Coordinator";

    // Student summary and attended years (first request)
    const [summary, setSummary] =
        useState<AdvisingStudentTranscript | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Terms of the selected year (second request)
    const [selectedYear, setSelectedYear] = useState<string | null>(null);
    const [terms, setTerms] = useState<TranscriptTerm[]>([]);
    const [yearLoading, setYearLoading] = useState(false);
    const [yearError, setYearError] = useState<string | null>(null);

    // Req 56: PDF download of the displayed year
    const [downloading, setDownloading] = useState(false);
    const [downloadError, setDownloadError] = useState<string | null>(null);

    useEffect(() => {
        if (!resolvedStudentId) {
            setLoading(false);
            setError("No student selected.");
            return;
        }

        const id = resolvedStudentId;
        let cancelled = false;

        async function loadYears() {
            try {
                setLoading(true);
                setError(null);

                const data = await getAdvisingStudentTranscript(id);

                if (!cancelled) {
                    setSummary(data);
                    setSelectedYear(data.academicYears[0] ?? null);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load transcript.",
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadYears();

        return () => {
            cancelled = true;
        };
    }, [resolvedStudentId]);

    useEffect(() => {
        if (!resolvedStudentId || !selectedYear) {
            setTerms([]);
            return;
        }

        const id = resolvedStudentId;
        const year = selectedYear;
        let cancelled = false;

        async function loadYear() {
            try {
                setYearLoading(true);
                setYearError(null);

                const data = await getAdvisingStudentTranscript(id, year);

                if (!cancelled) {
                    setTerms(data.terms);
                }
            } catch (err) {
                if (!cancelled) {
                    setTerms([]);
                    setYearError(
                        err instanceof Error
                            ? err.message
                            : "Failed to load the selected year.",
                    );
                }
            } finally {
                if (!cancelled) {
                    setYearLoading(false);
                }
            }
        }

        void loadYear();

        return () => {
            cancelled = true;
        };
    }, [resolvedStudentId, selectedYear]);

    async function handleDownload() {
        if (!resolvedStudentId || !selectedYear) {
            return;
        }

        try {
            setDownloading(true);
            setDownloadError(null);

            await downloadAdvisingStudentTranscriptPdf(
                resolvedStudentId,
                selectedYear,
            );
        } catch (err) {
            setDownloadError(
                err instanceof Error
                    ? err.message
                    : "Failed to download the transcript.",
            );
        } finally {
            setDownloading(false);
        }
    }

    function handleBack() {
        // Return to wherever the transcript was opened from
        if (location.key !== "default") {
            navigate(-1);
            return;
        }

        if (isStaffView && resolvedStudentId) {
            navigate(
                `/advising-students/${encodeURIComponent(resolvedStudentId)}/academic-history`,
            );
            return;
        }

        navigate("/academic-history");
    }

    return (
        <Stack gap={24}>
            <Stack gap={8} align="flex-start">
                <Button
                    variant="subtle"
                    color="brand"
                    size="compact-md"
                    leftSection={<IconChevronLeft size={18} />}
                    onClick={handleBack}
                    styles={{ root: { paddingLeft: 0 } }}
                >
                    Back
                </Button>

                <AppHeader
                    title="Transcript"
                    subtitle="Results for an attended academic year, including makeup exams"
                />
            </Stack>

            {loading && (
                <Flex justify="center" py={60}>
                    <Loader color="brand" />
                </Flex>
            )}

            {error && !loading && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Unable to load transcript"
                >
                    {error}
                </Alert>
            )}

            {!loading && !error && summary && (
                <>
                    <SummaryCard summary={summary} />

                    <Paper
                        bg="white"
                        radius={24}
                        p="lg"
                        withBorder
                        style={{ borderColor: "var(--mantine-color-gray-1)" }}
                    >
                        {summary.academicYears.length === 0 ? (
                            <Text fz={14} c="dimmed">
                                No attended academic years found.
                            </Text>
                        ) : (
                            <Flex
                                justify="space-between"
                                align="flex-end"
                                gap="md"
                                wrap="wrap"
                            >
                                <Select
                                    label="Academic year"
                                    data={summary.academicYears}
                                    value={selectedYear}
                                    onChange={(year) => {
                                        setSelectedYear(year);
                                        setDownloadError(null);
                                    }}
                                    allowDeselect={false}
                                    w={260}
                                    maw="100%"
                                />

                                <Button
                                    color="brand"
                                    radius="md"
                                    leftSection={<IconDownload size={18} />}
                                    onClick={() => void handleDownload()}
                                    loading={downloading}
                                    disabled={
                                        !selectedYear ||
                                        yearLoading ||
                                        Boolean(yearError)
                                    }
                                >
                                    Download PDF
                                </Button>
                            </Flex>
                        )}

                        {downloadError && (
                            <Alert
                                icon={<IconAlertCircle size={18} />}
                                color="red"
                                title="Unable to download transcript"
                                mt="md"
                            >
                                {downloadError}
                            </Alert>
                        )}
                    </Paper>

                    {yearLoading && (
                        <Flex justify="center" py={40}>
                            <Loader color="brand" />
                        </Flex>
                    )}

                    {yearError && !yearLoading && (
                        <Alert
                            icon={<IconAlertCircle size={18} />}
                            color="red"
                            title="Unable to load the selected year"
                        >
                            {yearError}
                        </Alert>
                    )}

                    {!yearLoading &&
                        !yearError &&
                        selectedYear &&
                        terms.length === 0 && (
                            <Text fz={14} c="dimmed">
                                No transcript records found for {selectedYear}.
                            </Text>
                        )}

                    {!yearLoading &&
                        !yearError &&
                        terms.map((term) => (
                            <TermCard
                                key={`${selectedYear}-${term.season}`}
                                term={term}
                            />
                        ))}
                </>
            )}
        </Stack>
    );
}

function SummaryCard({ summary }: { summary: AdvisingStudentTranscript }) {
    return (
        <Paper
            bg="white"
            radius={24}
            p="lg"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <Stack gap={20}>
                <div>
                    <Text fw={600} fz={20}>
                        {summary.fullName}
                    </Text>
                    <Text fz={13} c="dimmed" mt={4}>
                        {summary.studentId} · {summary.major}
                    </Text>
                </div>

                <Box
                    style={{
                        display: "grid",
                        gridTemplateColumns:
                            "repeat(auto-fit, minmax(160px, 1fr))",
                        gap: 20,
                        borderTop: "1px solid var(--mantine-color-gray-2)",
                        paddingTop: 20,
                    }}
                >
                    <SummaryField label="Assigned advisor">
                        {summary.assignedAdvisor?.fullName ?? "Unassigned"}
                    </SummaryField>

                    <SummaryField label="Major">{summary.major}</SummaryField>

                    <SummaryField label="GPA">
                        {formatGpa(summary.gpa)}
                    </SummaryField>

                    <SummaryField label="Completed hours">
                        {formatOptionalNumber(summary.completedHours)}
                    </SummaryField>

                    <SummaryField label="Current semester">
                        Sem {summary.currentSemester}
                    </SummaryField>
                </Box>
            </Stack>
        </Paper>
    );
}

function SummaryField({
    label,
    children,
}: {
    label: string;
    children: ReactNode;
}) {
    return (
        <div>
            <Text fz={12} c="dimmed" mb={6}>
                {label}
            </Text>
            <Text fz={14} fw={600}>
                {children}
            </Text>
        </div>
    );
}

function TermCard({ term }: { term: TranscriptTerm }) {
    return (
        <Paper
            bg="white"
            radius={24}
            p="lg"
            withBorder
            style={{ borderColor: "var(--mantine-color-gray-1)" }}
        >
            <Text fz={18} fw={600}>
                {term.termName}
            </Text>
            <Text fz={13} c="dimmed" mt={4} mb={16}>
                {term.season}
            </Text>

            <Table.ScrollContainer minWidth={560}>
                <Table verticalSpacing="sm">
                    <Table.Thead>
                        <Table.Tr>
                            <Table.Th>Course</Table.Th>
                            <Table.Th>Course name</Table.Th>
                            <Table.Th>Credit hours</Table.Th>
                            <Table.Th>Grade</Table.Th>
                            <Table.Th>Status</Table.Th>
                        </Table.Tr>
                    </Table.Thead>

                    <Table.Tbody>
                        {term.courses.map((course) => (
                            <Table.Tr key={course.courseCode}>
                                <Table.Td fw={600}>{course.courseCode}</Table.Td>
                                <Table.Td>{course.courseName}</Table.Td>
                                <Table.Td>{course.creditHours}</Table.Td>
                                <Table.Td>{course.grade ?? "—"}</Table.Td>
                                <Table.Td>
                                    <Badge
                                        variant="light"
                                        color={statusColor(course.status)}
                                        tt="capitalize"
                                    >
                                        {course.status}
                                    </Badge>
                                </Table.Td>
                            </Table.Tr>
                        ))}
                    </Table.Tbody>
                </Table>
            </Table.ScrollContainer>
        </Paper>
    );
}
