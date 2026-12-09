import { connectDB, disconnectDB } from "../config/db.js";
import { ELECTIVE_STUDENT_EMAIL, seedElectives } from "./electives.seed.js";
import { EVAL_PASSWORD } from "./eval/users.eval.js";

/**
 * Adds the elective data (Req 129-143) to the database you already have,
 * without wiping anything. `npm run seed:eval` runs it too.
 *
 *   npm run seed:electives
 */
async function main(): Promise<void> {
    await connectDB();
    try {
        await seedElectives({ studentPassword: EVAL_PASSWORD });
        console.log(
            `Elective data ready. Try it as ${ELECTIVE_STUDENT_EMAIL} (password ${EVAL_PASSWORD}).`,
        );
    } finally {
        await disconnectDB();
    }
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
