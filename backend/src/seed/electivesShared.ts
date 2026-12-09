import { connectDB, disconnectDB } from "../config/db.js";
import { Course } from "../modules/courses/Course.js";
import { CourseOffering } from "../modules/offerings/CourseOffering.js";
import { AcademicTerm } from "../modules/terms/AcademicTerm.js";
import { AcademicRecord } from "../modules/records/AcademicRecord.js";
import { User } from "../modules/users/User.js";
import { ElectiveSelection } from "../modules/electives/ElectiveSelection.js";

/**
 * The elective data Judy's first Sprint 3 script added to the shared database
 * (10 electives, their offerings, normal9 and normal10, their records), each
 * document tagged seededBy "sprint3-electives".
 *
 *   npx tsx --env-file-if-exists=.env src/seed/electivesShared.ts migrate
 *   npx tsx --env-file-if-exists=.env src/seed/electivesShared.ts remove
 *
 * migrate: drops the fields the merged design no longer uses (the window on the
 * term, the course attributes, the old seat counts), keeping the courses,
 * offerings and students. Run `npm run seed:electives` afterwards: it reuses
 * them and adds the window, the elective profiles, priorities and the survey.
 *
 * remove: deletes everything the script added.
 */

const TAG = "sprint3-electives";

async function migrate() {
    const results = {
        courses: (
            await Course.collection.updateMany(
                { seededBy: TAG },
                { $unset: { electiveAttributes: "", description: "" } },
            )
        ).modifiedCount,
        // Seats start again from the tutorials, as offeringSeats reads them.
        offerings: (
            await CourseOffering.collection.updateMany(
                { seededBy: TAG },
                { $unset: { electiveSeats: "" } },
            )
        ).modifiedCount,
        windows: (
            await AcademicTerm.collection.updateMany(
                { electiveSelectionSeededBy: TAG },
                { $unset: { electiveSelection: "", electiveSelectionSeededBy: "" } },
            )
        ).modifiedCount,
    };
    console.log("Migrated:", JSON.stringify(results));
}

async function remove() {
    const offerings = await CourseOffering.collection.find({ seededBy: TAG }).project({ _id: 1 }).toArray();
    const users = await User.collection.find({ seededBy: TAG }).project({ _id: 1 }).toArray();
    const selections = await ElectiveSelection.deleteMany({
        $or: [
            { "choices.offering": { $in: offerings.map((o) => o._id) } },
            { student: { $in: users.map((u) => u._id) } },
        ],
    });
    const results = {
        selections: selections.deletedCount,
        records: (await AcademicRecord.collection.deleteMany({ seededBy: TAG })).deletedCount,
        users: (await User.collection.deleteMany({ seededBy: TAG })).deletedCount,
        offerings: (await CourseOffering.collection.deleteMany({ seededBy: TAG })).deletedCount,
        courses: (await Course.collection.deleteMany({ seededBy: TAG })).deletedCount,
        windows: (
            await AcademicTerm.collection.updateMany(
                { electiveSelectionSeededBy: TAG },
                { $unset: { electiveSelection: "", electiveSelectionSeededBy: "" } },
            )
        ).modifiedCount,
    };
    console.log("Removed:", JSON.stringify(results));
}

const mode = process.argv[2];
if (mode !== "migrate" && mode !== "remove") {
    console.error("Usage: electivesShared.ts migrate | remove");
    process.exit(1);
}
await connectDB();
try {
    await (mode === "migrate" ? migrate() : remove());
} finally {
    await disconnectDB();
}
