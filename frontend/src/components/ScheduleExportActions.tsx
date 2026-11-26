import { useState } from "react";
import { ActionIcon, Alert, Group, Tooltip } from "@mantine/core";
import { IconDownload, IconPrinter } from "@tabler/icons-react";
import type { WeeklySchedule } from "../api/schedules.ts";
import { buildSchedulePdf, scheduleFileName } from "../utils/schedulePdf.ts";

/** Classes with which the print stylesheet leaves only this schedule on the page. */
const PRINT_MODE_CLASS = "printing-schedule";
const PRINT_TARGET_CLASS = "printing-schedule-target";
const SMALLEST_PRINT_SCALE = 0.4;

/** Shrinks the text of a schedule laid out for printing until it fits on one sheet. */
function fitToSheet(target: HTMLElement) {
    const sheetHeight = parseFloat(getComputedStyle(target).minHeight);
    for (let scale = 1; scale >= SMALLEST_PRINT_SCALE; scale -= 0.05) {
        target.style.setProperty("--print-scale", String(scale));
        if (target.getBoundingClientRect().height <= sheetHeight + 1) return;
    }
}

export function ScheduleExportActions({ schedule }: { schedule: WeeklySchedule }) {
    const [error, setError] = useState<string | null>(null);

    function handlePrint() {
        setError(null);
        const { body } = document;
        const target = document.getElementById("printable-schedule");
        body.classList.add(PRINT_MODE_CLASS);
        target?.classList.add(PRINT_TARGET_CLASS);
        if (target) fitToSheet(target);

        const cleanup = () => {
            body.classList.remove(PRINT_MODE_CLASS);
            target?.classList.remove(PRINT_TARGET_CLASS);
            target?.style.removeProperty("--print-scale");
        };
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
            const blob = buildSchedulePdf(schedule);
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
            <Tooltip label="Print">
                <ActionIcon
                    size={32}
                    radius="md"
                    variant="default"
                    aria-label="Print schedule"
                    onClick={handlePrint}
                >
                    <IconPrinter size={18} />
                </ActionIcon>
            </Tooltip>
            <Tooltip label="Download">
                <ActionIcon
                    size={32}
                    radius="md"
                    aria-label="Download schedule"
                    onClick={handleDownload}
                >
                    <IconDownload size={18} />
                </ActionIcon>
            </Tooltip>
        </Group>
    );
}
