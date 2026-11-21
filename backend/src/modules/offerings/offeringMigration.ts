import {
    CourseOffering,
    groupsFromLegacySlots,
    type ICourseOfferingSlot,
} from "./CourseOffering.js";
import { StudentSchedule } from "../schedules/StudentSchedule.js";
import { StandardSchedule } from "../scheduleTemplates/ScheduleTemplate.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";

function legacyNumber(label: string): number {
    const suffix = /(\d+)\s*$/.exec(label)?.[1];
    return suffix ? Number(suffix) : 1;
}

async function redirectSessionReference(
    offeringId: unknown,
    oldSlotId: unknown,
    retainedSlotId: unknown,
): Promise<void> {
    await Promise.all([
        StandardSchedule.collection.updateMany(
            { allocatedSlots: { $elemMatch: { offeringId, slotId: oldSlotId } } },
            { $set: { "allocatedSlots.$[slot].slotId": retainedSlotId } },
            { arrayFilters: [{ "slot.offeringId": offeringId, "slot.slotId": oldSlotId }] },
        ),
        AdvisingSchedule.collection.updateMany(
            { selectedSlots: { $elemMatch: { offering: offeringId, slotId: oldSlotId } } },
            { $set: { "selectedSlots.$[slot].slotId": retainedSlotId } },
            { arrayFilters: [{ "slot.offering": offeringId, "slot.slotId": oldSlotId }] },
        ),
    ]);
}

/** Idempotent online migration. Session ids are preserved so allocatedSlots and
 * selectedSlots continue to resolve after the offering hierarchy changes. */
export async function migrateOfferingTutorialGroups(): Promise<void> {
    const legacy = await CourseOffering.collection
        .find({ groups: { $exists: false }, slots: { $type: "array", $ne: [] } })
        .toArray();

    if (legacy.length > 0) {
        const operations = [];
        for (const offering of legacy) {
            const oldSlots = offering.slots as ICourseOfferingSlot[];
            const groups = groupsFromLegacySlots(oldSlots);
            const retainedIds = new Set(
                groups.flatMap((group) => [
                    ...group.lectureSlots.map((slot) => String(slot.id)),
                    ...group.tutorials.flatMap((tutorial) => [
                        ...tutorial.tutorialSlots.map((slot) => String(slot.id)),
                        ...tutorial.labSlots.map((slot) => String(slot.id)),
                    ]),
                ]),
            );

            for (const dropped of oldSlots.filter(
                (slot) => slot.type === "Lecture" && !retainedIds.has(String(slot.id)),
            )) {
                const groupNumber = Math.floor((legacyNumber(dropped.groupNumber) - 1) / 8) + 1;
                const candidates = groups.find(
                    (group) => group.groupNumber === groupNumber,
                )?.lectureSlots;
                const retained =
                    candidates?.find(
                        (slot) =>
                            slot.day === dropped.day &&
                            slot.startTime === dropped.startTime &&
                            slot.endTime === dropped.endTime &&
                            slot.room === dropped.room,
                    ) ?? candidates?.[0];
                if (retained) {
                    await redirectSessionReference(offering._id, dropped.id, retained.id);
                }
            }

            operations.push({
                updateOne: {
                    filter: { _id: offering._id, groups: { $exists: false } },
                    // Keep the legacy field for one deployment as a rollback copy.
                    // The Mongoose schema ignores it and serves the nested virtual instead.
                    update: { $set: { groups } },
                },
            });
        }
        const result = await CourseOffering.collection.bulkWrite(operations, { ordered: false });
        console.log(`Migrated ${result.modifiedCount} course offering(s) to tutorial groups`);
    }

    // Keep the old groupNumber during compatibility, while making its meaning explicit.
    await StudentSchedule.collection.updateMany(
        { "meetings.lectureGroupNumber": { $exists: false } },
        [
            {
                $set: {
                    meetings: {
                        $map: {
                            input: "$meetings",
                            as: "meeting",
                            in: {
                                $mergeObjects: [
                                    "$$meeting",
                                    {
                                        lectureGroupNumber: {
                                            $cond: [
                                                { $eq: ["$$meeting.sessionType", "lecture"] },
                                                "$$meeting.groupNumber",
                                                {
                                                    $ceil: {
                                                        $divide: ["$$meeting.groupNumber", 8],
                                                    },
                                                },
                                            ],
                                        },
                                    },
                                    {
                                        $cond: [
                                            { $in: ["$$meeting.sessionType", ["tutorial", "lab"]] },
                                            { tutorialNumber: "$$meeting.groupNumber" },
                                            {},
                                        ],
                                    },
                                ],
                            },
                        },
                    },
                },
            },
        ],
    );

    await StandardSchedule.collection.updateMany(
        { tutorialNumber: { $exists: false }, studyGroup: { $regex: /^\d+$/ } },
        [
            {
                $set: {
                    tutorialNumber: {
                        $convert: { input: "$studyGroup", to: "int", onError: null },
                    },
                },
            },
        ],
    );
}
