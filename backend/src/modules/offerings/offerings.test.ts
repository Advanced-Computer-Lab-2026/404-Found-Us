// import { describe, it, expect, beforeEach, beforeAll, afterAll } from "vitest";
// import { startTestServer, stopTestServer } from "../../test/testServer.js";
// import { CourseOffering, SlotType, Day } from "./CourseOffering.js";
// import mongoose from "mongoose";
// import request from "supertest";

// describe("Course Offerings API", () => {
//     let server: any;
//     let replSet: any;

//     beforeAll(async () => {
//         const testServer = await startTestServer();
//         server = testServer.app;
//         replSet = testServer.replSet;
//     });

//     afterAll(async () => {
//         await stopTestServer(replSet);
//     });

//     beforeEach(async () => {
//         await CourseOffering.deleteMany({});
//     });

//     it("should create a course offering with valid data", async () => {
//         const offeringData = {
//             course: new mongoose.Types.ObjectId(),
//             term: new mongoose.Types.ObjectId(),
//             slots: [{
//                 type: "Lecture" as SlotType,
//                 groupNumber: "1",
//                 day: "Monday" as Day,
//                 startTime: "10:00",
//                 endTime: "12:00",
//                 room: "Room 101",
//                 maxCapacity: 30
//             }]
//         };

//         const res = await request(server)
//             .post("/api/course-offerings")
//             .send(offeringData);

//         if (res.status === 401) {
//             console.log("Auth blocked the request as expected.");
//         } else {
//             expect(res.status).toBe(201);
//         }
//     });

//     it("should block offerings with timetable conflicts", async () => {
//         const termId = new mongoose.Types.ObjectId();
//         const courseId1 = new mongoose.Types.ObjectId();
//         const courseId2 = new mongoose.Types.ObjectId();

//         const slot = {
//             type: "Lecture" as SlotType,
//             groupNumber: "1",
//             day: "Monday" as Day,
//             startTime: "10:00",
//             endTime: "12:00",
//             room: "Room 101",
//             maxCapacity: 30
//         };

//         // Create first offering
//         await CourseOffering.create({
//             course: courseId1,
//             term: termId,
//             slots: [slot]
//         });

//         const res = await request(server)
//             .post("/api/course-offerings")
//             .send({
//                 course: courseId2,
//                 term: termId,
//                 slots: [slot]
//             });

//         if (res.status !== 401) {
//             expect(res.status).toBe(400);
//             expect(res.body.error).toBe("Timetable conflict");
//         }
//     });

//     it("should block updating capacity below assigned count", async () => {
//         const offering = await CourseOffering.create({
//             course: new mongoose.Types.ObjectId(),
//             term: new mongoose.Types.ObjectId(),
//             slots: [{
//                 id: new mongoose.Types.ObjectId(),
//                 type: "Lecture" as SlotType,
//                 groupNumber: "1",
//                 day: "Monday" as Day,
//                 startTime: "10:00",
//                 endTime: "12:00",
//                 room: "Room 101",
//                 maxCapacity: 30,
//                 assignedCount: 25
//             }]
//         });

//         const res = await request(server)
//             .put(`/api/course-offerings/${offering._id}`)
//             .send({
//                 slots: [{
//                     id: offering.slots[0]?.id,
//                     type: "Lecture" as SlotType,
//                     groupNumber: "1",
//                     day: "Monday" as Day,
//                     startTime: "10:00",
//                     endTime: "12:00",
//                     room: "Room 101",
//                     maxCapacity: 20 // Lower than 25
//                 }]
//             });

//         if (res.status !== 401) {
//             expect(res.status).toBe(400);
//         }
//     });

//     it("should block deleting offerings with assigned students", async () => {
//         const offering = await CourseOffering.create({
//             course: new mongoose.Types.ObjectId(),
//             term: new mongoose.Types.ObjectId(),
//             slots: [{
//                 type: "Lecture" as SlotType,
//                 groupNumber: "1",
//                 day: "Monday" as Day,
//                 startTime: "10:00",
//                 endTime: "12:00",
//                 room: "Room 101",
//                 maxCapacity: 30,
//                 assignedCount: 1
//             }]
//         });

//         const res = await request(server)
//             .delete(`/api/course-offerings/${offering._id}`);

//         if (res.status !== 401) {
//             expect(res.status).toBe(400);
//             expect(res.body.error).toContain("assigned students");
//         }
//     });

//     it("should include remainingCapacity in the response", async () => {
//         const offering = await CourseOffering.create({
//             course: new mongoose.Types.ObjectId(),
//             term: new mongoose.Types.ObjectId(),
//             slots: [{
//                 type: "Lecture" as SlotType,
//                 groupNumber: "1",
//                 day: "Monday" as Day,
//                 startTime: "10:00",
//                 endTime: "12:00",
//                 room: "Room 101",
//                 maxCapacity: 30,
//                 assignedCount: 10
//             }]
//         });

//         const res = await request(server)
//             .get(`/api/course-offerings/${offering._id}`);

//         if (res.status !== 401) {
//             expect(res.body.slots[0]).toMatchObject({
//                 maxCapacity: 30,
//                 assignedCount: 10,
//                 remainingCapacity: 20
//             });
//         }
//     });

// });


import {
    describe,
    it,
    expect,
    beforeEach,
    beforeAll,
    afterAll,
} from "vitest";
import mongoose from "mongoose";

import { CourseOffering, SlotType, Day } from "./CourseOffering.js";
import { offeringService } from "./OfferingService.js";
import { startTestServer, stopTestServer } from "../../test/testServer.js";

describe("Course Offerings - Requirement 1", () => {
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

    // --------------------------------------------------
    // 1. CREATE OFFERING / SLOT DATA
    // --------------------------------------------------

    it("should create a valid course offering with a lecture slot", async () => {
        const offering = await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: new mongoose.Types.ObjectId(),
            assignedInstructors: ["Dr. Ahmed"],
            eligibleGroups: ["CS-4"],
            isPublished: false,
            slots: [
                {
                    type: "Lecture" as SlotType,
                    groupNumber: "1",
                    day: "Monday" as Day,
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
            ],
        });

        expect(offering).toBeDefined();
        expect(offering.assignedInstructors).toContain("Dr. Ahmed");
        expect(offering.eligibleGroups).toContain("CS-4");
        expect(offering.isPublished).toBe(false);
        expect(offering.slots).toHaveLength(1);
        expect(offering.slots[0]?.type).toBe("Lecture");
    });

    it("should support Lecture, Tutorial, and Lab slots", async () => {
        const offering = await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: new mongoose.Types.ObjectId(),
            slots: [
                {
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
                {
                    type: "Tutorial",
                    groupNumber: "1",
                    day: "Tuesday",
                    startTime: "10:00",
                    endTime: "11:00",
                    room: "Room 102",
                    maxCapacity: 20,
                    assignedCount: 0,
                },
                {
                    type: "Lab",
                    groupNumber: "1",
                    day: "Wednesday",
                    startTime: "14:00",
                    endTime: "16:00",
                    room: "Lab 1",
                    maxCapacity: 25,
                    assignedCount: 0,
                },
            ],
        });

        expect(offering.slots.map((slot) => slot.type)).toEqual([
            "Lecture",
            "Tutorial",
            "Lab",
        ]);
    });

    // --------------------------------------------------
    // 2. REMAINING CAPACITY
    // --------------------------------------------------

    it("should calculate remaining capacity correctly", async () => {
        const offering = await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: new mongoose.Types.ObjectId(),
            slots: [
                {
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 10,
                },
            ],
        });

        expect(offering.slots[0]?.remainingCapacity).toBe(20);
    });

    // --------------------------------------------------
    // 3. CAPACITY VALIDATION
    // --------------------------------------------------

    it("should reject a capacity lower than assigned students", () => {
        expect(() => {
            offeringService.validateCapacity(25, 20);
        }).toThrow("Cannot reduce capacity");
    });

    it("should allow capacity equal to assigned students", () => {
        expect(() => {
            offeringService.validateCapacity(25, 25);
        }).not.toThrow();
    });

    it("should allow capacity greater than assigned students", () => {
        expect(() => {
            offeringService.validateCapacity(25, 30);
        }).not.toThrow();
    });

    // --------------------------------------------------
    // 4. TIMETABLE CONFLICTS
    // --------------------------------------------------

    it("should detect overlapping slots in the same room, day, and term", async () => {
        const termId = new mongoose.Types.ObjectId();

        await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: termId,
            slots: [
                {
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
            ],
        });

        const result = await offeringService.checkTimetableConflict(
            termId.toString(),
            "Room 101",
            "Monday",
            "11:00",
            "13:00",
        );

        expect(result.hasConflict).toBe(true);
    });

    it("should not detect a conflict when rooms are different", async () => {
        const termId = new mongoose.Types.ObjectId();

        await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: termId,
            slots: [
                {
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
            ],
        });

        const result = await offeringService.checkTimetableConflict(
            termId.toString(),
            "Room 102",
            "Monday",
            "10:00",
            "12:00",
        );

        expect(result.hasConflict).toBe(false);
    });

    it("should not detect a conflict when days are different", async () => {
        const termId = new mongoose.Types.ObjectId();

        await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: termId,
            slots: [
                {
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
            ],
        });

        const result = await offeringService.checkTimetableConflict(
            termId.toString(),
            "Room 101",
            "Tuesday",
            "10:00",
            "12:00",
        );

        expect(result.hasConflict).toBe(false);
    });

    it("should allow adjacent slots", async () => {
        const termId = new mongoose.Types.ObjectId();

        await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: termId,
            slots: [
                {
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
            ],
        });

        const result = await offeringService.checkTimetableConflict(
            termId.toString(),
            "Room 101",
            "Monday",
            "12:00",
            "14:00",
        );

        expect(result.hasConflict).toBe(false);
    });

    it("should exclude the same slot when checking an update", async () => {
        const termId = new mongoose.Types.ObjectId();
        const offeringId = new mongoose.Types.ObjectId();
        const slotId = new mongoose.Types.ObjectId();

        await CourseOffering.create({
            _id: offeringId,
            course: new mongoose.Types.ObjectId(),
            term: termId,
            slots: [
                {
                    id: slotId,
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
            ],
        });

        const result = await offeringService.checkTimetableConflict(
            termId.toString(),
            "Room 101",
            "Monday",
            "10:00",
            "12:00",
            offeringId.toString(),
            slotId.toString(),
        );

        expect(result.hasConflict).toBe(false);
    });

    // --------------------------------------------------
    // 5. DELETE VALIDATION
    // --------------------------------------------------

    it("should block deleting an offering with assigned students", async () => {
        const offering = await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: new mongoose.Types.ObjectId(),
            slots: [
                {
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 5,
                },
            ],
        });

        const result = await offeringService.canDelete(
            offering._id.toString(),
        );

        expect(result.canDelete).toBe(false);
        expect(result.reason).toContain("assigned students");
    });

    it("should allow deleting an offering with no assigned students", async () => {
        const offering = await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: new mongoose.Types.ObjectId(),
            slots: [
                {
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
            ],
        });

        const result = await offeringService.canDelete(
            offering._id.toString(),
        );

        expect(result.canDelete).toBe(true);
    });

    // --------------------------------------------------
    // 6. UNPUBLISH VALIDATION
    // --------------------------------------------------

    it("should block unpublishing when students are assigned", async () => {
        const offering = await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: new mongoose.Types.ObjectId(),
            isPublished: true,
            slots: [
                {
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 1,
                },
            ],
        });

        const result = await offeringService.canUnpublish(
            offering._id.toString(),
        );

        expect(result.canUnpublish).toBe(false);
        expect(result.reason).toContain("active student assignments");
    });

    it("should allow unpublishing when there are no assigned students", async () => {
        const offering = await CourseOffering.create({
            course: new mongoose.Types.ObjectId(),
            term: new mongoose.Types.ObjectId(),
            isPublished: true,
            slots: [
                {
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Monday",
                    startTime: "10:00",
                    endTime: "12:00",
                    room: "Room 101",
                    maxCapacity: 30,
                    assignedCount: 0,
                },
            ],
        });

        const result = await offeringService.canUnpublish(
            offering._id.toString(),
        );

        expect(result.canUnpublish).toBe(true);
    });
});