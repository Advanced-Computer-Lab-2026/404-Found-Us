import mongoose from "mongoose";
import { connectDB, disconnectDB } from "../../config/db.js";
import { env } from "../../config/env.js";
import { seedEvalBaseData } from "./baseData.eval.js";
import { seedEvalNotifications } from "./notifications.eval.js";
import { EVAL_PASSWORD, seedEvalUsers } from "./users.eval.js";
import { renameTermsSeasonYear, shiftTermsOneYear } from "./terms.eval.js";
import { seedEvalCurriculum } from "./curriculum.eval.js";
import { applyProbationStandings } from "./probationStandings.eval.js";
import { seedEvalOfferings } from "./offerings.eval.js";
import { seedEvalScenarios } from "./scenarios.eval.js";
import { seedEvalRewards } from "./rewards.eval.js";
import { seedElectives } from "../electives.seed.js";
import { seedEvalInternships } from "./internships.eval.js";
import { seedEvalAnalyticsQueries } from "./analyticsQueries.eval.js";
import { seedEvalForms } from "./forms.eval.js";

/**
 * Builds the evaluation database: wipes the LOCAL database and fills it with the
 * fixed accounts and scenarios the Sprint 2 test checklist relies on.
 *
 *   npm run seed:eval
 *
 * It deletes every document, so it refuses to run against anything but a
 * database on this machine (never the shared Atlas cluster).
 */
function assertLocalDatabase(): void {
    const local = /^mongodb:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//.test(env.MONGODB_URI);
    if (!local) {
        throw new Error(
            "seed:eval only runs against a local MongoDB (mongodb://127.0.0.1/...). " +
                "Point MONGODB_URI at your local instance first.",
        );
    }
}

/** Empties every collection but keeps the indexes Mongoose created. */
async function wipe(): Promise<void> {
    const collections = await mongoose.connection.db!.collections();
    for (const collection of collections) await collection.deleteMany({});
}

async function main(): Promise<void> {
    assertLocalDatabase();
    await connectDB();
    try {
        await wipe();
        const { admin, coordinator, advisors, advisingStudents, normal1, inactive1, instructorIds } =
            await seedEvalUsers();
        await seedEvalNotifications(advisingStudents[0]!, normal1);
        await seedEvalBaseData({ advisingStudents, normal1, inactive1, instructorIds });
        // Active term Winter 2026 (2026/2027): every term moves one year, by id.
        await shiftTermsOneYear();
        // Requirements.xlsx Evaluation DB: advising14-18, normal2-8, electives, session hours.
        const curriculumStudents = await seedEvalCurriculum();
        await applyProbationStandings(); // again, for the students added above
        // One offering per curriculum course in Winter 2026 and Spring 2027.
        await seedEvalOfferings();
        // Templates, swaps, advising cases, removals, slot changes, extra hours,
        // graduation plans and exit exams, all through the real API.
        await seedEvalScenarios();
        // Sprint 3 extra feature: sponsors, tasks, vouchers and some student history.
        // By email, so reordering the advising students cannot pick the wrong ones.
        const advising = (name: string) => {
            const user = advisingStudents.find((s) => s.email === `${name}@student.guc.edu.eg`);
            if (!user) throw new Error(`Rewards seed: ${name} was not created`);
            return user;
        };
        await seedEvalRewards({
            advising1: advising("advising1"),
            advising2: advising("advising2"),
            normal1,
        });
        // Req 129-143: elective window, priorities, survey questions and normal9.
        await seedElectives({ studentPassword: EVAL_PASSWORD });
        // Req 129-135: finished internships, the open "AI System" posting and its applicants.
        await seedEvalInternships();
        // Ask Your Data: questions reported as not helpful, for the admin questions log.
        await seedEvalAnalyticsQueries();
        // Forms: one per status and audience kind, with answers for the results pages.
        await seedEvalForms();
        // Last: "Season Year" names (Winter 2026, Spring 2027, ...).
        await renameTermsSeasonYear();

        const users = [admin, coordinator, ...advisors, ...advisingStudents, ...curriculumStudents, normal1, inactive1];
        console.log(`\nEvaluation database ready. Password for every account: ${EVAL_PASSWORD}\n`);
        for (const user of users) {
            console.log(
                `  ${user.role.padEnd(17)} ${user.email}${user.isActive ? "" : "  (inactive)"}`,
            );
        }
    } finally {
        await disconnectDB();
    }
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
