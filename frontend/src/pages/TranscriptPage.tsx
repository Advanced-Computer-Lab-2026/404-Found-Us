import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Badge, Button, Box, Group, Select, SimpleGrid, Stack, Table } from "@mantine/core";
import { IconDownload } from "@tabler/icons-react";

import { useAuth } from "../context/AuthContext.tsx";
import {
    downloadAdvisingStudentTranscriptPdf,
    getAdvisingStudentTranscript,
    type AdvisingStudentTranscript,
    type TranscriptTerm,
} from "../api/advisors.ts";
import {
    EmptyState,
    ErrorState,
    Field,
    LoadingState,
    PageBack,
    PageStack,
    Panel,
    StatStrip,
    TableFrame,
} from "../components/ui/index.tsx";
import { statusColor } from "../components/ui/status.ts";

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

// Req 55: transcript for one attended academic year
export function TranscriptPage() {
    const navigate = useNavigate();
    const { studentId: routeStudentId } = useParams<{ studentId?: string }>();
    const { user } = useAuth();

    const resolvedStudentId =
        routeStudentId ?? (user?.role === "Advising Student" ? user.studentId : undefined);

    const isStaffView = user?.role === "Advisor" || user?.role === "Coordinator";

    // Student summary and attended years (first request)
    const [summary, setSummary] = useState<AdvisingStudentTranscript | null>(null);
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
        let cancelled = false;

        async function loadYears() {
            await Promise.resolve();
            if (cancelled) return;

            if (!resolvedStudentId) {
                setLoading(false);
                setError("No student selected.");
                return;
            }

            const id = resolvedStudentId;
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
    }, [resolvedStudentId]);

    useEffect(() => {
        let cancelled = false;

        async function loadYear() {
            await Promise.resolve();
            if (cancelled) return;

            if (!resolvedStudentId || !selectedYear) {
                setTerms([]);
                return;
            }

            const id = resolvedStudentId;
            const year = selectedYear;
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
    }, [resolvedStudentId, selectedYear]);

    async function handleDownload() {
        if (!resolvedStudentId || !selectedYear) {
            return;
        }

        try {
            setDownloading(true);
            setDownloadError(null);

            await downloadAdvisingStudentTranscriptPdf(resolvedStudentId, selectedYear);
        } catch (err) {
            setDownloadError(
                err instanceof Error ? err.message : "Failed to download the transcript.",
            );
        } finally {
            setDownloading(false);
        }
    }

    function handleBack() {
        if (isStaffView && resolvedStudentId) {
            navigate(
                `/advising-students/${encodeURIComponent(resolvedStudentId)}/academic-history`,
            );
            return;
        }

        navigate("/academic-history");
    }

    return (
        <PageStack>
            {isStaffView && resolvedStudentId && (
                <Box className="print-hidden">
                    <PageBack onClick={handleBack} label="Back" />
                </Box>
            )}

            {loading && <LoadingState />}

            {error && !loading && <ErrorState message={`Unable to load transcript. ${error}`} />}

            {!loading && !error && summary && (
                <>
                    <SummaryCard summary={summary} />

                    <Panel>
                        {summary.academicYears.length === 0 ? (
                            <EmptyState title="No attended academic years found." />
                        ) : (
                            <Group justify="space-between" align="flex-end" gap="md" wrap="wrap">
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
                                    className="print-hidden"
                                    color="brand"
                                    leftSection={<IconDownload size={18} />}
                                    onClick={() => void handleDownload()}
                                    loading={downloading}
                                    disabled={!selectedYear || yearLoading || Boolean(yearError)}
                                >
                                    Download PDF
                                </Button>
                            </Group>
                        )}

                        {downloadError && (
                            <ErrorState
                                message={`Unable to download transcript. ${downloadError}`}
                            />
                        )}
                    </Panel>

                    {yearLoading && <LoadingState />}

                    {yearError && !yearLoading && (
                        <ErrorState message={`Unable to load the selected year. ${yearError}`} />
                    )}

                    {!yearLoading && !yearError && selectedYear && terms.length === 0 && (
                        <EmptyState title={`No transcript records found for ${selectedYear}.`} />
                    )}

                    {!yearLoading &&
                        !yearError &&
                        terms.map((term) => (
                            <TermCard key={`${selectedYear}-${term.season}`} term={term} />
                        ))}
                </>
            )}
        </PageStack>
    );
}

function SummaryCard({ summary }: { summary: AdvisingStudentTranscript }) {
    return (
        <>
            <StatStrip
                items={[
                    { label: "GPA", value: formatGpa(summary.gpa), tone: "brand" },
                    {
                        label: "Completed hours",
                        value: formatOptionalNumber(summary.completedHours),
                        tone: "brand",
                    },
                    {
                        label: "Current semester",
                        value: `Sem ${summary.currentSemester}`,
                        tone: "gray",
                    },
                ]}
            />

            <Panel title={summary.fullName} description={`${summary.studentId} · ${summary.major}`}>
                <Stack gap={20}>
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
                        <Field label="Assigned advisor">
                            {summary.assignedAdvisor?.fullName ?? "Unassigned"}
                        </Field>

                        <Field label="Major">{summary.major}</Field>
                    </SimpleGrid>
                </Stack>
            </Panel>
        </>
    );
}

function TermCard({ term }: { term: TranscriptTerm }) {
    return (
        <Panel flush title={term.termName} description={term.season}>
            <TableFrame>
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
            </TableFrame>
        </Panel>
    );
}
