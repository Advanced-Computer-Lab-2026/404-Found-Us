// import { describe, it, expect, beforeEach, beforeAll, afterAll } from "vitest";
// import { offeringService } from "./OfferingService.js";
// import { CourseOffering, SlotType, Day } from "./CourseOffering.js";
// import mongoose from "mongoose";
// import { startTestServer, stopTestServer } from "../../test/testServer.js";

// describe("OfferingService", () => {
//     let replSet: any;

//     beforeAll(async () => {
//         const testServer = await startTestServer();
//         replSet = testServer.replSet;
//     });

//     afterAll(async () => {
//         await stopTestServer(replSet);
//     });

//     beforeEach(async () => {
//         await CourseOffering.deleteMany({});
//     });


//     describe("checkTimetableConflict", () => {
//         it("should detect a conflict when room and time overlap on the same day", async () => {
//             const termId = new mongoose.Types.ObjectId();
//             const courseId = new mongoose.Types.ObjectId();
//             const room = "Room 101";
//             const day = "Monday" as Day;

//             await CourseOffering.create({
//                 course: courseId,
//                 term: termId,
//                 slots: [{
//                     room,
//                     day,
//                     startTime: "10:00",
//                     endTime: "12:00",
//                     id: new mongoose.Types.ObjectId(),
//                     type: "Lecture",
//                     groupNumber: "1",
//                     maxCapacity: 30
//                 }]
//             });

//             const result = await offeringService.checkTimetableConflict(
//                 termId.toString(),
//                 room,
//                 day,
//                 "11:00", // Overlaps (StartA < EndB and EndA > StartB)
//                 "13:00"
//             );

//             expect(result.hasConflict).toBe(true);
//         });

//         it("should not detect a conflict if rooms are different", async () => {
//             const termId = new mongoose.Types.ObjectId();
//             const courseId = new mongoose.Types.ObjectId();
//             await CourseOffering.create({
//                 course: courseId,
//                 term: termId,
//                 slots: [{
//                     room: "Room 101",
//                     day: "Monday" as Day,
//                     startTime: "10:00",
//                     endTime: "12:00",
//                     id: new mongoose.Types.ObjectId(),
//                     type: "Lecture",
//                     groupNumber: "1",
//                     maxCapacity: 30
//                 }]
//             });

//             const result = await offeringService.checkTimetableConflict(
//                 termId.toString(),
//                 "Room 102",
//                 "Monday",
//                 "10:00",
//                 "12:00"
//             );

//             expect(result.hasConflict).toBe(false);
//         });

//         it("should not detect a conflict if times do not overlap", async () => {
//             const termId = new mongoose.Types.ObjectId();
//             const courseId = new mongoose.Types.ObjectId();
//             await CourseOffering.create({
//                 course: courseId,
//                 term: termId,
//                 slots: [{
//                     room: "Room 101",
//                     day: "Monday" as Day,
//                     startTime: "10:00",
//                     endTime: "12:00",
//                     id: new mongoose.Types.ObjectId(),
//                     type: "Lecture",
//                     groupNumber: "1",
//                     maxCapacity: 30
//                 }]
//             });

//             const result = await offeringService.checkTimetableConflict(
//                 termId.toString(),
//                 "Room 101",
//                 "Monday",
//                 "12:00", // Starts exactly when other ends
//                 "14:00"
//             );

//             expect(result.hasConflict).toBe(false);
//         });

//         it("should exclude the current slot when updating", async () => {
//             const termId = new mongoose.Types.ObjectId();
//             const courseId = new mongoose.Types.ObjectId();
//             const offeringId = new mongoose.Types.ObjectId();
//             const slotId = new mongoose.Types.ObjectId();

//             await CourseOffering.create({
//                 _id: offeringId,
//                 course: courseId,
//                 term: termId,
//                 slots: [{
//                     id: slotId,
//                     room: "Room 101",
//                     day: "Monday" as Day,
//                     startTime: "10:00",
//                     endTime: "12:00",
//                     type: "Lecture",
//                     groupNumber: "1",
//                     maxCapacity: 30
//                 }]
//             });

//             const result = await offeringService.checkTimetableConflict(
//                 termId.toString(),
//                 "Room 101",
//                 "Monday",
//                 "10:00",
//                 "12:00",
//                 offeringId.toString(),
//                 slotId.toString()
//             );

//             expect(result.hasConflict).toBe(false);
//         });
//     });

//     describe("validateCapacity", () => {
//         it("should throw error if new capacity is less than assigned count", () => {
//             expect(() => offeringService.validateCapacity(25, 20)).toThrow(/Cannot reduce capacity/);
//         });

//         it("should not throw error if new capacity is greater or equal", () => {
//             expect(() => offeringService.validateCapacity(25, 30)).not.toThrow();
//             expect(() => offeringService.validateCapacity(25, 25)).not.toThrow();
//         });
//     });

//     describe("canDelete", () => {
//         it("should block deletion if students are assigned", async () => {
//             const offeringId = new mongoose.Types.ObjectId();
//             const courseId = new mongoose.Types.ObjectId();
//             const termId = new mongoose.Types.ObjectId();
//             await CourseOffering.create({
//                 _id: offeringId,
//                 course: courseId,
//                 term: termId,
//                 slots: [{
//                     assignedCount: 5,
//                     room: "Room 101",
//                     day: "Monday" as Day,
//                     startTime: "10:00",
//                     endTime: "12:00",
//                     type: "Lecture",
//                     groupNumber: "1",
//                     maxCapacity: 30
//                 }]
//             });

//             const result = await offeringService.canDelete(offeringId.toString());
//             expect(result.canDelete).toBe(false);
//             expect(result.reason).toContain("assigned students");
//         });

//         it("should allow deletion if no students are assigned", async () => {
//             const offeringId = new mongoose.Types.ObjectId();
//             const courseId = new mongoose.Types.ObjectId();
//             const termId = new mongoose.Types.ObjectId();
//             await CourseOffering.create({
//                 _id: offeringId,
//                 course: courseId,
//                 term: termId,
//                 slots: [{
//                     assignedCount: 0,
//                     room: "Room 101",
//                     day: "Monday" as Day,
//                     startTime: "10:00",
//                     endTime: "12:00",
//                     type: "Lecture",
//                     groupNumber: "1",
//                     maxCapacity: 30
//                 }]
//             });

//             const result = await offeringService.canDelete(offeringId.toString());
//             expect(result.canDelete).toBe(true);
//         });
//     });

//     describe("canUnpublish", () => {
//         it("should block unpublishing if students are assigned", async () => {
//             const offeringId = new mongoose.Types.ObjectId();
//             const courseId = new mongoose.Types.ObjectId();
//             const termId = new mongoose.Types.ObjectId();
//             await CourseOffering.create({
//                 _id: offeringId,
//                 course: courseId,
//                 term: termId,
//                 slots: [{
//                     assignedCount: 1,
//                     room: "Room 101",
//                     day: "Monday" as Day,
//                     startTime: "10:00",
//                     endTime: "12:00",
//                     type: "Lecture",
//                     groupNumber: "1",
//                     maxCapacity: 30
//                 }]
//             });

//             const result = await offeringService.canUnpublish(offeringId.toString());
//             expect(result.canUnpublish).toBe(false);
//             expect(result.reason).toContain("active student assignments");
//         });

//         it("should allow unpublishing if no students are assigned", async () => {
//             const offeringId = new mongoose.Types.ObjectId();
//             const courseId = new mongoose.Types.ObjectId();
//             const termId = new mongoose.Types.ObjectId();
//             await CourseOffering.create({
//                 _id: offeringId,
//                 course: courseId,
//                 term: termId,
//                 slots: [{
//                     assignedCount: 0,
//                     room: "Room 101",
//                     day: "Monday" as Day,
//                     startTime: "10:00",
//                     endTime: "12:00",
//                     type: "Lecture",
//                     groupNumber: "1",
//                     maxCapacity: 30
//                 }]
//             });

//             const result = await offeringService.canUnpublish(offeringId.toString());
//             expect(result.canUnpublish).toBe(true);
//         });
//     });
// });


import { describe, it, expect, beforeEach, beforeAll, afterAll } from "vitest";
import { offeringService } from "./OfferingService.js";
import { CourseOffering, Day, getAllOfferingSessions } from "./CourseOffering.js";
import { AdvisingSchedule } from "../advising_schedule/AdvisingSchedule.js";
import mongoose from "mongoose";
import { startTestServer, stopTestServer } from "../../test/testServer.js";

describe("OfferingService", () => {
    let replSet: any;

    beforeAll(async () => {
        const testServer = await startTestServer();
        replSet = testServer.replSet;
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    beforeEach(async () => {
        await CourseOffering.deleteMany({});
    });

    describe("checkTimetableConflict", () => {
        it("should detect a conflict when room and time overlap on the same day", async () => {
            const termId = new mongoose.Types.ObjectId();
            const courseId = new mongoose.Types.ObjectId();
            const room = "Room 101";
            const day = "Monday" as Day;

            await CourseOffering.create({
                course: courseId,
                term: termId,
                slots: [{
                    room,
                    day,
                    startTime: "10:00",
                    endTime: "12:00",
                    id: new mongoose.Types.ObjectId(),
                    type: "Lecture",
                    groupNumber: "1",
                    maxCapacity: 30
                }]
            });

            const result = await offeringService.checkTimetableConflict(
                termId.toString(),
                room,
                day,
                "11:00",
                "13:00"
            );

            expect(result.hasConflict).toBe(true);
        });

        it("should not detect a conflict if rooms are different", async () => {
            const termId = new mongoose.Types.ObjectId();
            const courseId = new mongoose.Types.ObjectId();

            await CourseOffering.create({
                course: courseId,
                term: termId,
                slots: [{
                    room: "Room 101",
                    day: "Monday" as Day,
                    startTime: "10:00",
                    endTime: "12:00",
                    id: new mongoose.Types.ObjectId(),
                    type: "Lecture",
                    groupNumber: "1",
                    maxCapacity: 30
                }]
            });

            const result = await offeringService.checkTimetableConflict(
                termId.toString(),
                "Room 102",
                "Monday",
                "10:00",
                "12:00"
            );

            expect(result.hasConflict).toBe(false);
        });

        it("should not detect a conflict if times do not overlap", async () => {
            const termId = new mongoose.Types.ObjectId();
            const courseId = new mongoose.Types.ObjectId();

            await CourseOffering.create({
                course: courseId,
                term: termId,
                slots: [{
                    room: "Room 101",
                    day: "Monday" as Day,
                    startTime: "10:00",
                    endTime: "12:00",
                    id: new mongoose.Types.ObjectId(),
                    type: "Lecture",
                    groupNumber: "1",
                    maxCapacity: 30
                }]
            });

            const result = await offeringService.checkTimetableConflict(
                termId.toString(),
                "Room 101",
                "Monday",
                "12:00",
                "14:00"
            );

            expect(result.hasConflict).toBe(false);
        });

        it("should exclude the current slot when updating", async () => {
            const termId = new mongoose.Types.ObjectId();
            const courseId = new mongoose.Types.ObjectId();
            const offeringId = new mongoose.Types.ObjectId();
            const slotId = new mongoose.Types.ObjectId();

            await CourseOffering.create({
                _id: offeringId,
                course: courseId,
                term: termId,
                slots: [{
                    id: slotId,
                    room: "Room 101",
                    day: "Monday" as Day,
                    startTime: "10:00",
                    endTime: "12:00",
                    type: "Lecture",
                    groupNumber: "1",
                    maxCapacity: 30
                }]
            });

            const result = await offeringService.checkTimetableConflict(
                termId.toString(),
                "Room 101",
                "Monday",
                "10:00",
                "12:00",
                offeringId.toString(),
                slotId.toString()
            );

            expect(result.hasConflict).toBe(false);
        });
    });

    describe("validateCapacity", () => {
        it("should throw error if new capacity is less than assigned count", () => {
            expect(() => offeringService.validateCapacity(25, 20)).toThrow(/Cannot reduce capacity/);
        });

        it("should not throw error if new capacity is greater or equal", () => {
            expect(() => offeringService.validateCapacity(25, 30)).not.toThrow();
            expect(() => offeringService.validateCapacity(25, 25)).not.toThrow();
        });
    });

    describe("canDelete", () => {
        it("should block deletion if students are assigned", async () => {
            const offeringId = new mongoose.Types.ObjectId();
            const courseId = new mongoose.Types.ObjectId();
            const termId = new mongoose.Types.ObjectId();

            await CourseOffering.create({
                _id: offeringId,
                course: courseId,
                term: termId,
                slots: [{
                    assignedCount: 5,
                    room: "Room 101",
                    day: "Monday" as Day,
                    startTime: "10:00",
                    endTime: "12:00",
                    type: "Lecture",
                    groupNumber: "1",
                    maxCapacity: 30
                }]
            });

            const result = await offeringService.canDelete(offeringId.toString());
            expect(result.canDelete).toBe(false);
            expect(result.reason).toContain("5 students are assigned to this offering");
        });

        // Req 26 + Req 76: a student in a draft advising schedule counts as assigned,
        // even before the seat counter changes.
        it("should block deletion when a draft advising schedule uses one of its slots", async () => {
            const offeringId = new mongoose.Types.ObjectId();
            const termId = new mongoose.Types.ObjectId();

            await CourseOffering.create({
                _id: offeringId,
                course: new mongoose.Types.ObjectId(),
                term: termId,
                isPublished: true,
                slots: [{
                    assignedCount: 0,
                    room: "Room 101",
                    day: "Monday" as Day,
                    startTime: "10:00",
                    endTime: "11:30",
                    type: "Lecture",
                    groupNumber: "1",
                    maxCapacity: 30
                }]
            });
            const offering = await CourseOffering.findById(offeringId);
            const slotId = getAllOfferingSessions(offering!)[0]!.id;

            // Inserted raw: only the fields the check reads matter here.
            await AdvisingSchedule.collection.insertOne({
                studentId: new mongoose.Types.ObjectId(),
                termId,
                status: "draft",
                selectedSlots: [{ course: offering!.course, offering: offeringId, slotId }],
            });

            const result = await offeringService.canDelete(offeringId.toString());
            expect(result.canDelete).toBe(false);
            expect(result.reason).toContain("1 student is assigned to this offering");

            await AdvisingSchedule.deleteMany({});
        });

        // The spec blocks on assignments, not on publication.
        it("should allow deleting a published offering with no assigned students", async () => {
            const offeringId = new mongoose.Types.ObjectId();

            await CourseOffering.create({
                _id: offeringId,
                course: new mongoose.Types.ObjectId(),
                term: new mongoose.Types.ObjectId(),
                isPublished: true,
                slots: [{
                    assignedCount: 0,
                    room: "Room 101",
                    day: "Monday" as Day,
                    startTime: "10:00",
                    endTime: "11:30",
                    type: "Lecture",
                    groupNumber: "1",
                    maxCapacity: 30
                }]
            });

            const result = await offeringService.canDelete(offeringId.toString());
            expect(result.canDelete).toBe(true);
        });

        it("should allow deletion if no students are assigned", async () => {
            const offeringId = new mongoose.Types.ObjectId();
            const courseId = new mongoose.Types.ObjectId();
            const termId = new mongoose.Types.ObjectId();

            await CourseOffering.create({
                _id: offeringId,
                course: courseId,
                term: termId,
                slots: [{
                    assignedCount: 0,
                    room: "Room 101",
                    day: "Monday" as Day,
                    startTime: "10:00",
                    endTime: "12:00",
                    type: "Lecture",
                    groupNumber: "1",
                    maxCapacity: 30
                }]
            });

            const result = await offeringService.canDelete(offeringId.toString());
            expect(result.canDelete).toBe(true);
        });
    });

    describe("canUnpublish", () => {
        it("should block unpublishing if students are assigned", async () => {
            const offeringId = new mongoose.Types.ObjectId();
            const courseId = new mongoose.Types.ObjectId();
            const termId = new mongoose.Types.ObjectId();

            await CourseOffering.create({
                _id: offeringId,
                course: courseId,
                term: termId,
                slots: [{
                    assignedCount: 1,
                    room: "Room 101",
                    day: "Monday" as Day,
                    startTime: "10:00",
                    endTime: "12:00",
                    type: "Lecture",
                    groupNumber: "1",
                    maxCapacity: 30
                }]
            });

            const result = await offeringService.canUnpublish(offeringId.toString());
            expect(result.canUnpublish).toBe(false);
            expect(result.reason).toContain("active student assignments");
        });

        it("should allow unpublishing if no students are assigned", async () => {
            const offeringId = new mongoose.Types.ObjectId();
            const courseId = new mongoose.Types.ObjectId();
            const termId = new mongoose.Types.ObjectId();

            await CourseOffering.create({
                _id: offeringId,
                course: courseId,
                term: termId,
                slots: [{
                    assignedCount: 0,
                    room: "Room 101",
                    day: "Monday" as Day,
                    startTime: "10:00",
                    endTime: "12:00",
                    type: "Lecture",
                    groupNumber: "1",
                    maxCapacity: 30
                }]
            });

            const result = await offeringService.canUnpublish(offeringId.toString());
            expect(result.canUnpublish).toBe(true);
        });
    });
});

