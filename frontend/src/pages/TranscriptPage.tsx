import { useEffect, useState } from "react";
import {
    ActionIcon,
    Alert,
    Badge,
    Box,
    Flex,
    SegmentedControl,
    Select,
    Stack,
    Table,
    Text,
    Tooltip,
} from "@mantine/core";
import { IconAlertCircle, IconCalendar, IconDownload } from "@tabler/icons-react";

import {
    downloadAdvisingStudentTranscriptPdf,
    getAdvisingStudentTranscript,
    type TranscriptTerm,
} from "../api/advisors.ts";
import { LoadingState } from "../components/ui/PageStates.tsx";
import { statusColor } from "../utils/status.ts";

/**
 * Req 55 and 56: the Transcript tab of the Academic record page. One attended
 * academic year at a time, its parts (Winter, Spring, makeups...) one at a time,
 * and the displayed year as a PDF. The student summary is the page's, above the tabs.
 */
export function TranscriptContent({ studentId }: { studentId: string }) {
    // The attended years (first request)
    const [years, setYears] = useState<string[] | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Terms of the selected year (second request)
    const [selectedYear, setSelectedYear] = useState<string | null>(null);
    const [terms, setTerms] = useState<TranscriptTerm[]>([]);
    const [yearLoading, setYearLoading] = useState(false);
    const [yearError, setYearError] = useState<string | null>(null);

    // 6c: which part of the year (Winter, Spring, ...) is shown; defaults to the first one.
    const [selectedSeason, setSelectedSeason] = useState<TranscriptTerm["season"] | null>(null);
    const activeTerm = terms.find((term) => term.season === selectedSeason) ?? terms[0] ?? null;

    // Req 56: PDF download of the displayed year
    const [downloading, setDownloading] = useState(false);
    const [downloadError, setDownloadError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function loadYears() {
            try {
                setLoading(true);
                setError(null);

                const data = await getAdvisingStudentTranscript(studentId);

                if (!cancelled) {
                    setYears(data.academicYears);
                    setSelectedYear(data.academicYears[0] ?? null);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : "Failed to load transcript.");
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
    }, [studentId]);

    useEffect(() => {
        // No year only when there are no attended years, and then there are no terms.
        if (!selectedYear) return;

        const year = selectedYear;
        let cancelled = false;

        async function loadYear() {
            try {
                setYearLoading(true);
                setYearError(null);

                const data = await getAdvisingStudentTranscript(studentId, year);

                if (!cancelled) {
                    setTerms(data.terms);
                }
            } catch (err) {
                if (!cancelled) {
                    setTerms([]);
                    setYearError(
                        err instanceof Error ? err.message : "Failed to load the selected year.",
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
    }, [studentId, selectedYear]);

    async function handleDownload() {
        if (!selectedYear) {
            return;
        }

        try {
            setDownloading(true);
            setDownloadError(null);

            await downloadAdvisingStudentTranscriptPdf(studentId, selectedYear);
        } catch (err) {
            setDownloadError(
                err instanceof Error ? err.message : "Failed to download the transcript.",
            );
        } finally {
            setDownloading(false);
        }
    }

    if (loading) return <LoadingState />;

    if (error) {
        return (
            <Alert icon={<IconAlertCircle size={18} />} color="red" title="Unable to load transcript">
                {error}
            </Alert>
        );
    }

    if (!years || years.length === 0) {
        return (
            <Text fz="sm" c="dimmed" py={20}>
                No attended academic years found.
            </Text>
        );
    }

    return (
        <Stack gap={20}>
            {/* One row: which year, then its parts (Winter, Spring, makeups); its PDF at the end. */}
            <Flex justify="space-between" align="center" gap={12} wrap="wrap">
                <Flex align="center" gap={12} wrap="wrap">
                    <Select
                        aria-label="Academic year"
                        data={years}
                        value={selectedYear}
                        onChange={(year) => {
                            setSelectedYear(year);
                            setSelectedSeason(null);
                            setDownloadError(null);
                        }}
                        allowDeselect={false}
                        leftSection={<IconCalendar size={16} />}
                        w={160}
                        radius="md"
                    />
                    {!yearLoading && !yearError && activeTerm && terms.length > 0 && (
                        <SegmentedControl
                            aria-label="Part of the year"
                            data={terms.map((term) => term.season)}
                            value={activeTerm.season}
                            onChange={(season) =>
                                setSelectedSeason(season as TranscriptTerm["season"])
                            }
                            color="brand"
                            radius="md"
                        />
                    )}
                </Flex>
                <Tooltip label="Download PDF">
                    <ActionIcon
                        aria-label={`Download the ${selectedYear ?? ""} transcript as a PDF`}
                        size={42}
                        radius="md"
                        variant="light"
                        color="brand"
                        onClick={() => void handleDownload()}
                        loading={downloading}
                        disabled={!selectedYear || yearLoading || Boolean(yearError)}
                    >
                        <IconDownload size={22} />
                    </ActionIcon>
                </Tooltip>
            </Flex>

            {downloadError && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Unable to download transcript"
                >
                    {downloadError}
                </Alert>
            )}

            {yearLoading && <LoadingState />}

            {yearError && !yearLoading && (
                <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    title="Unable to load the selected year"
                >
                    {yearError}
                </Alert>
            )}

            {!yearLoading && !yearError && selectedYear && terms.length === 0 && (
                <Text fz="sm" c="dimmed">
                    No transcript records found for {selectedYear}.
                </Text>
            )}

            {!yearLoading && !yearError && activeTerm && <TermCourses term={activeTerm} />}
        </Stack>
    );
}

function TermCourses({ term }: { term: TranscriptTerm }) {
    const hours = term.courses.reduce((total, course) => total + course.creditHours, 0);

    return (
        <Box>
            <Flex justify="space-between" align="baseline" gap={12} wrap="wrap">
                <Text fz="lg" fw={600}>
                    {term.termName}
                </Text>
                <Text fz="xs" c="dimmed">
                    {term.courses.length} {term.courses.length === 1 ? "course" : "courses"} ·{" "}
                    {hours} credit hrs
                </Text>
            </Flex>

            <Table.ScrollContainer minWidth={560} mt={6}>
                <Table verticalSpacing={10} horizontalSpacing={0} highlightOnHover>
                    <Table.Thead>
                        <Table.Tr>
                            {["Course", "Name", "Credit hrs", "Grade", "Status"].map((column) => (
                                <Table.Th
                                    key={column}
                                    ta={column === "Name" ? "left" : undefined}
                                >
                                    {column}
                                </Table.Th>
                            ))}
                        </Table.Tr>
                    </Table.Thead>

                    <Table.Tbody>
                        {term.courses.map((course) => (
                            <Table.Tr key={course.courseCode}>
                                <Table.Td fw={700}>{course.courseCode}</Table.Td>
                                <Table.Td ta="left">{course.courseName}</Table.Td>
                                <Table.Td c="dimmed">{course.creditHours}</Table.Td>
                                <Table.Td fw={700}>{course.grade ?? "—"}</Table.Td>
                                <Table.Td>
                                    <Badge
                                        variant="light"
                                        radius="sm"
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
        </Box>
    );
}
