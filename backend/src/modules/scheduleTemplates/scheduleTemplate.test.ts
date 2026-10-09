import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { StandardSchedule } from "./ScheduleTemplate.js";
import { CourseOffering } from "../offerings/CourseOffering.js";
import { User } from "../users/User.js";
import { app } from "../../index.js"; // Assuming app is exported from index.ts

// Mocking middleware for simplicity in unit tests,
// or we can use a test user token if we have a setup.
// For this a la carte test, we'll mock requireAuth and requireCoordinator.
vi.mock("../../middleware/requireAuth.js", () => ({
    requireAuth: (req, res, next) => {
        req.user = { role: "Coordinator", _id: new mongoose.Types.ObjectId() };
        next();
    },
}));

vi.mock("../../middleware/requireCoordinator.js", () => ({
    requireCoordinator: (req, res, next) => next(),
}));

describe("StandardSchedule API", () => {
    let mockTermId = new mongoose.Types.ObjectId();
    let mockOffering1Id = new mongoose.Types.ObjectId();
    let mockOffering2Id = new mongoose.Types.ObjectId();

    beforeEach(async () => {
        await StandardSchedule.deleteMany({});
        await CourseOffering.deleteMany({});
        await User.deleteMany({});

        // Setup: Create two offerings in the same term
        await CourseOffering.create([
            {
                _id: mockOffering1Id,
                course: new mongoose.Types.ObjectId(),
                term: mockTermId,
                isPublished: true,
                slots: [{
                    id: new mongoose.Types.ObjectId(),
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Sunday",
                    startTime: "08:00",
                    endTime: "10:00",
                    room: "R1",
                    maxCapacity: 30,
                    assignedCount: 0
                }]
            },
            {
                _id: mockOffering2Id,
                course: new mongoose.Types.ObjectId(),
                term: mockTermId,
                isPublished: true,
                slots: [{
                    id: new mongoose.Types.ObjectId(),
                    type: "Lecture",
                    groupNumber: "1",
                    day: "Sunday",
                    startTime: "09:00", // Overlaps with Offering 1
                    endTime: "11:00",
                    room: "R2",
                    maxCapacity: 30,
                    assignedCount: 0
                }]
            }
        ]);
    });

    it("should create a valid schedule template (Req 32)", async () => {
        const offering = await CourseOffering.findById(mockOffering1Id);
        const slot = offering.slots[0];

        const response = await request(app)
            .post("/api/schedule-templates") // Adjust path as per your actual index.ts routing
            .send({
                term: mockTermId.toString(),
                major: "CS",
                semester: 1,
                studyGroup: "G1",
                allocatedSlots: [{
                    offeringId: mockOffering1Id.toString(),
                    slotId: slot.id.toString()
                }]
            });

        expect(response.status).toBe(201);
        expect(response.body.studyGroup).toBe("G1");
    });

    it("should reject a template with overlapping slots (Student Conflict)", async () => {
        const off1 = await CourseOffering.findById(mockOffering1Id);
        const off2 = await CourseOffering.findById(mockOffering2Id);

        const response = await request(app)
            .post("/api/schedule-templates")
            .send({
                term: mockTermId.toString(),
                major: "CS",
                semester: 1,
                studyGroup: "G1",
                allocatedSlots: [
                    { offeringId: mockOffering1Id.toString(), slotId: off1.slots[0].id.toString() },
                    { offeringId: mockOffering2Id.toString(), slotId: off2.slots[0].id.toString() }
                ]
            });

        expect(response.status).toBe(400);
        expect(response.body.error).toContain("Timetable conflict");
    });

    it("should reject offerings from a different term", async () => {
        const otherTermId = new mongoose.Types.ObjectId();
        const wrongOfferingId = new mongoose.Types.ObjectId();

        await CourseOffering.create({
            _id: wrongOfferingId,
            course: new mongoose.Types.ObjectId(),
            term: otherTermId,
            isPublished: true,
            slots: [{
                id: new mongoose.Types.ObjectId(),
                type: "Lecture",
                groupNumber: "1",
                day: "Monday",
                startTime: "08:00",
                endTime: "10:00",
                room: "R1",
                maxCapacity: 30,
                assignedCount: 0
            }]
        });

        const offering = await CourseOffering.findById(wrongOfferingId);

        const response = await request(app)
            .post("/api/schedule-templates")
            .send({
                term: mockTermId.toString(),
                major: "CS",
                semester: 1,
                studyGroup: "G1",
                allocatedSlots: [{
                    offeringId: wrongOfferingId.toString(),
                    slotId: offering.slots[0].id.toString()
                }]
            });

        expect(response.status).toBe(400);
        expect(response.body.error).toContain("does not belong to the selected academic term");
    });

    it("should assign a Normal Student to a template (Req 34)", async () => {
        const template = await StandardSchedule.create({
            term: mockTermId,
            major: "CS",
            semester: 1,
            studyGroup: "G1",
            allocatedSlots: []
        });

        const student = await User.create({
            email: "test@student.guc.edu.eg",
            password: "hashed_password",
            fullName: "Test Student",
            role: "Normal Student",
            isActive: true,
            student: {
                studentId: "20-12345",
                studentType: "Normal",
                major: "CS",
                currentSemester: 1,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Not Started" }
            }
        });

        const response = await request(app)
            .patch("/api/schedule-templates/assign")
            .send({
                studentId: student._id.toString(),
                scheduleId: template._id.toString()
            });

        expect(response.status).toBe(200);

        const updatedUser = await User.findById(student._id);
        expect(updatedUser.student.assignedScheduleId.toString()).toBe(template._id.toString());
        expect(updatedUser.student.workflow.status).toBe("Schedule Assigned");
    });

    it("should block assigning an Advising Student to a template", async () => {
        const template = await StandardSchedule.create({
            term: mockTermId,
            major: "CS",
            semester: 1,
            studyGroup: "G1",
            allocatedSlots: []
        });

        const student = await User.create({
            email: "advise@student.guc.edu.eg",
            password: "hashed_password",
            fullName: "Advise Student",
            role: "Advising Student",
            isActive: true,
            student: {
                studentId: "20-54321",
                studentType: "Advising",
                major: "CS",
                currentSemester: 1,
                academicStanding: "Good Academic Standing",
                workflow: { status: "Not Started" }
            }
        });

        const response = await request(app)
            .patch("/api/schedule-templates/assign")
            .send({
                studentId: student._id.toString(),
                scheduleId: template._id.toString()
            });

        expect(response.status).toBe(400);
        expect(response.body.error).toContain("Only Normal Students can be assigned");
    });
});
