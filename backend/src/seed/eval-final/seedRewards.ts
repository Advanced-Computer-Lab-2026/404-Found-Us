import { connectDB, disconnectDB } from "../../config/db.js";
import { env } from "../../config/env.js";
import { User } from "../../modules/users/User.js";
import { seedEvalRewards } from "./rewards.eval.js";

/**
 * Adds only the Sponsor Rewards demo data to a database that already has the
 * evaluation accounts (from `npm run seed:eval-final`), without wiping the rest:
 *
 *   npm run seed:rewards
 *
 * It replaces any rewards data, so like seed:eval it only runs against a
 * database on this machine, never the shared Atlas cluster.
 */
async function main(): Promise<void> {
    if (!/^mongodb:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//.test(env.MONGODB_URI)) {
        throw new Error(
            "seed:rewards only runs against a local MongoDB (mongodb://127.0.0.1/...). " +
                "Point MONGODB_URI at your local instance first.",
        );
    }
    await connectDB();
    try {
        const find = async (email: string) => {
            const user = await User.findOne({ email });
            if (!user) throw new Error(`${email} not found. Run npm run seed:eval-final first.`);
            return user;
        };
        await seedEvalRewards({
            advising1: await find("advising1@student.guc.edu.eg"),
            advising2: await find("advising2@student.guc.edu.eg"),
            normal1: await find("normal1@student.guc.edu.eg"),
        });
        console.log("Sponsor Rewards demo data ready (3 sponsors, 8 tasks, 4 vouchers).");
    } finally {
        await disconnectDB();
    }
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});
