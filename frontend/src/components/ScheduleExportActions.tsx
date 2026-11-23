import { useState } from "react";
import { Alert, Button, Group } from "@mantine/core";
import { IconDownload, IconPrinter } from "@tabler/icons-react";
import type { RegisteredCourse } from "../api/scheduleCourses.ts";
import type { WeeklySchedule } from "../api/schedules.ts";
import { buildSchedulePdf, scheduleFileName } from "../utils/schedulePdf.ts";

/** Class added to <body> so the print stylesheet can isolate the schedule container. */
const PRINT_MODE_CLASS = "printing-schedule";

export function ScheduleExportActions({
    schedule,
    courses,
    totalCreditHours,
}: {
    schedule: WeeklySchedule;
    courses: RegisteredCourse[];
    totalCreditHours: number;
}) {
    const [error, setError] = useState<string | null>(null);

    function handlePrint() {
        setError(null);
        const { body } = document;
        body.classList.add(PRINT_MODE_CLASS);

        const cleanup = () => body.classList.remove(PRINT_MODE_CLASS);
        window.addEventListener("afterprint", cleanup, { once: true });

        try {
            window.print();
        } finally {
            // Safari never fires afterprint for a cancelled dialog.
            window.setTimeout(cleanup, 1000);
        }
    }

    function handleDownload() {
        setError(null);
        try {
            const blob = buildSchedulePdf({ schedule, courses, totalCreditHours });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = scheduleFileName(schedule);
            document.body.append(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
        } catch {
            setError("Could not generate the schedule document. Please try printing instead.");
        }
    }

    return (
        <Group gap={8} className="print-hidden" wrap="nowrap">
            {error && (
                <Alert color="red" py={6}>
                    {error}
                </Alert>
            )}
            <Button
                size="sm"
                variant="default"
                leftSection={<IconPrinter size={15} />}
                onClick={handlePrint}
            >
                Print
            </Button>
            <Button size="sm" leftSection={<IconDownload size={15} />} onClick={handleDownload}>
                Download
            </Button>
        </Group>
    );
}
