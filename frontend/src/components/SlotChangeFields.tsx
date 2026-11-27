import { DetailGrid, DetailField } from "./ui/RecordDetails.tsx";
import { Alert, Stack, Text } from "@mantine/core";
import {
    formatSlot,
    type SlotChangeRequest,
    type StaffSlotChangeRequest,
} from "../api/slotChanges.ts";
import { formatDateTime } from "../utils/format.ts";
import { statusColor } from "../utils/status.ts";
import { StatusBadge } from "./ui/StatusBadge.tsx";

/** One slot-change request in full. Staff also see whose it is; the student knows. */
export function SlotChangeFields({
    request,
    staff = false,
}: {
    request: SlotChangeRequest | StaffSlotChangeRequest;
    staff?: boolean;
}) {
    const people = staff && "student" in request ? request : null;

    return (
        <>
            <StatusBadge status={request.status} w="fit-content" />
            <DetailGrid>
                {people && (
                    <>
                        <DetailField label="Student">
                            {people.student?.fullName ?? "Student"} (
                            {people.student?.studentId ?? people.student?.email ?? "No student ID"})
                        </DetailField>
                        <DetailField label="Advisor">
                            {people.advisor?.fullName ?? "Not assigned"}
                        </DetailField>
                    </>
                )}
                <DetailField label="Course">
                    {request.courseCode} {request.courseName}
                </DetailField>
                <DetailField label="Component">{request.sessionType}</DetailField>
                <DetailField label="Current slot" full>
                    {formatSlot(request.currentSlot)}
                </DetailField>
                <DetailField label="Submitted">{formatDateTime(request.createdAt)}</DetailField>
                {request.withdrawnAt && (
                    <DetailField label="Withdrawn">
                        {formatDateTime(request.withdrawnAt)}
                    </DetailField>
                )}
                {request.note && (
                    <DetailField label={staff ? "Student note" : "Your note"} full>
                        {request.note}
                    </DetailField>
                )}
            </DetailGrid>
            {request.response && (
                <Alert
                    color={statusColor(request.status)}
                    title={staff ? "Response" : "Advisor response"}
                >
                    <Stack gap={4}>
                        {request.response.message && (
                            <Text fz="sm">{request.response.message}</Text>
                        )}
                        {request.response.replacementSlot && (
                            <Text fz="sm">
                                Replacement slot: {formatSlot(request.response.replacementSlot)}
                            </Text>
                        )}
                    </Stack>
                </Alert>
            )}
        </>
    );
}
