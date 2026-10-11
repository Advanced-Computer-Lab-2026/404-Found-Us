import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import type { Express } from "express";
import type { MongoMemoryReplSet } from "mongodb-memory-server";
import { startTestServer, stopTestServer } from "../../test/testServer.js";
import { hashSecret } from "../../utils/hash.js";
import { User } from "../users/User.js";
import { StandardSchedule } from "./ScheduleTemplate.js";

const PASSWORD = "Password123!";

describe("Unpublishing schedule templates", () => {
    let app: Express;
    let replSet: MongoMemoryReplSet;

    beforeAll(async () => {
        ({ app, replSet } = await startTestServer());

        const password = await hashSecret(PASSWORD);
        await User.create({
            email: "template.unpublish.coordinator@guc.edu.eg",
            password,
            fullName: "Template Coordinator",
            role: "Coordinator",
        });
    });

    afterAll(async () => {
        await stopTestServer(replSet);
    });

    it("clears assignments to the unpublished template only", async () => {
        const term = new mongoose.Types.ObjectId();
        const template = await StandardSchedule.create({
            term,
            major: "CS",
            semester: 5,
            studyGroup: "A",
            isPublished: true,
            allocatedSlots: [{
                offeringId: new mongoose.Types.ObjectId(),
                slotId: new mongoose.Types.ObjectId(),
            }],
        });
        const otherTemplate = await StandardSchedule.create({
            term,
            major: "CS",
            semester: 5,
            studyGroup: "B",
            isPublished: true,
            allocatedSlots: [{
                offeringId: new mongoose.Types.ObjectId(),
                slotId: new mongoose.Types.ObjectId(),
            }],
        });

        const password = await hashSecret(PASSWORD);
        const assignedStudent = await User.create({
            email: "assigned.template.student@student.guc.edu.eg",
            password,
            fullName: "Assigned Student",
            role: "Normal Student",
            student: {
                studentId: "64-12345",
                studentType: "Normal",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedScheduleId: template._id,
                workflow: { status: "Schedule Assigned" },
            },
        });
        const otherStudent = await User.create({
            email: "other.template.student@student.guc.edu.eg",
            password,
            fullName: "Other Student",
            role: "Normal Student",
            student: {
                studentId: "64-12346",
                studentType: "Normal",
                major: "CS",
                currentSemester: 5,
                academicStanding: "Good Academic Standing",
                assignedScheduleId: otherTemplate._id,
                workflow: { status: "Schedule Assigned" },
            },
        });

        const agent = request.agent(app);
        await agent.post("/api/auth/login").send({
            email: "template.unpublish.coordinator@guc.edu.eg",
            password: PASSWORD,
        });

        const response = await agent
            .patch(`/api/schedule-templates/${template._id}/publish`)
            .send({ isPublished: false });

        expect(response.status).toBe(200);
        expect(response.body.isPublished).toBe(false);

        const updatedAssignedStudent = await User.findById(assignedStudent._id);
        const unchangedOtherStudent = await User.findById(otherStudent._id);
        expect(updatedAssignedStudent?.student?.assignedScheduleId).toBeNull();
        expect(unchangedOtherStudent?.student?.assignedScheduleId?.toString())
            .toBe(otherTemplate._id.toString());
    });
});
