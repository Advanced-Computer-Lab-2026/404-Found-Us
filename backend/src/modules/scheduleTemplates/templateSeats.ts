import { type ClientSession } from "mongoose";
import { CourseOffering } from "../offerings/CourseOffering.js";
import type { IAllocatedSlot } from "./ScheduleTemplate.js";

export class TemplateSeatError extends Error {
    constructor(message: string, readonly status = 409) { super(message); }
}

export async function adjustAssignedSeatCounts(
    allocatedSlots: readonly IAllocatedSlot[],
    change: number,
    session: ClientSession,
): Promise<void> {
    if (change === 0) return;

    const allocationsByOffering = new Map<string, IAllocatedSlot[]>();
    for (const allocation of allocatedSlots) {
        const offeringId = allocation.offeringId.toString();
        const allocations = allocationsByOffering.get(offeringId) ?? [];
        allocations.push(allocation);
        allocationsByOffering.set(offeringId, allocations);
    }

    for (const [offeringId, allocations] of allocationsByOffering) {
        const offering = await CourseOffering.findById(offeringId).session(session);
        if (!offering) {
            throw new TemplateSeatError("An allocated course offering no longer exists", 409);
        }

        for (const allocation of allocations) {
            const slot = offering.slots.find((item) => item.id.equals(allocation.slotId));
            if (!slot) {
                throw new TemplateSeatError("An allocated course slot no longer exists", 409);
            }

            if (change > 0 && slot.assignedCount + change > slot.maxCapacity) {
                throw new TemplateSeatError(
                    `Group ${slot.groupNumber} does not have enough remaining seats`,
                    409,
                );
            }
            if (change < 0 && slot.assignedCount < -change) {
                throw new TemplateSeatError(
                    `The assigned seat count for group ${slot.groupNumber} is inconsistent`,
                    409,
                );
            }

            slot.assignedCount += change;
        }

        await offering.save({ session });
    }
}
