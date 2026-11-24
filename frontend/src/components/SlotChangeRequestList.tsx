import { useState } from "react";
import { Alert, Button, Modal, Stack } from "@mantine/core";
import { withdrawSlotChangeRequest, type SlotChangeRequest } from "../api/slotChanges.ts";
import { errorMessage } from "../utils/errors.ts";
import { formatDate } from "../utils/format.ts";
import { showSuccess } from "../utils/feedback.ts";
import { SlotChangeFields } from "./SlotChangeFields.tsx";
import { DataTable } from "./ui/DataTable.tsx";
import { StatusBadge } from "./ui/StatusBadge.tsx";

// Req 41 and 42: the advising student's slot-change requests, in the table their
// advisor has. Opening one shows it in full, with withdraw while it is pending.
export function SlotChangeRequestList({
    requests,
    onUpdated,
    emptyText = "You have not requested any slot changes.",
    filtered = false,
    resetKey,
}: {
    requests: SlotChangeRequest[] | null;
    onUpdated: (request: SlotChangeRequest) => void;
    emptyText?: string;
    /** Whether a search or filter narrowed the requests. */
    filtered?: boolean;
    /** The filters, so that changing them returns to page 1. */
    resetKey?: string;
}) {
    const [openId, setOpenId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [withdrawing, setWithdrawing] = useState(false);
    const opened = requests?.find((request) => request.id === openId) ?? null;

    function open(id: string | null) {
        setError(null);
        setOpenId(id);
    }

    async function handleWithdraw(id: string) {
        setWithdrawing(true);
        setError(null);
        try {
            const { request } = await withdrawSlotChangeRequest(id);
            onUpdated(request);
            showSuccess("Request withdrawn");
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setWithdrawing(false);
        }
    }

    return (
        <>
            <DataTable<SlotChangeRequest>
                rows={requests}
                rowKey={(request) => request.id}
                noun="request"
                pageSize={10}
                resetKey={resetKey}
                minWidth={560}
                onRowClick={(request) => open(request.id)}
                rowLabel={(request) =>
                    `Open your request for ${request.courseCode} ${request.sessionType}`
                }
                empty={
                    filtered
                        ? {
                              title: "No slot-change requests match these filters",
                              text: "Clear a filter to see more.",
                          }
                        : { title: "No slot-change requests", text: emptyText }
                }
                columns={[
                    {
                        key: "course",
                        header: "Course",
                        render: (request) => `${request.courseCode} ${request.sessionType}`,
                    },
                    {
                        key: "slot",
                        header: "Current slot",
                        render: (request) =>
                            `${request.currentSlot.day} ${request.currentSlot.startTime}`,
                    },
                    {
                        key: "submitted",
                        header: "Submitted",
                        nowrap: true,
                        render: (request) => formatDate(request.createdAt),
                    },
                    {
                        key: "status",
                        header: "Status",
                        render: (request) => <StatusBadge status={request.status} />,
                    },
                ]}
            />
            <Modal
                opened={opened !== null}
                onClose={() => {
                    if (!withdrawing) open(null);
                }}
                title="Slot-change request"
                size="lg"
            >
                {opened && (
                    <Stack gap={12}>
                        <SlotChangeFields request={opened} />
                        {error && <Alert color="red">{error}</Alert>}
                        {opened.status === "pending" && (
                            <Button
                                variant="light"
                                color="red"
                                w="fit-content"
                                loading={withdrawing}
                                onClick={() => void handleWithdraw(opened.id)}
                            >
                                Withdraw request
                            </Button>
                        )}
                    </Stack>
                )}
            </Modal>
        </>
    );
}
