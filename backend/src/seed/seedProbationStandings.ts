import mongoose from "mongoose";
import { env } from "../config/env.js";
import { applyProbationStandings } from "./probationStandings.seed.js";

// Adds the per-semester standings (Req 118) to a database that is already
// seeded, without touching anything else:   npm run seed:standings
await mongoose.connect(env.MONGODB_URI);
try {
    await applyProbationStandings();
} finally {
    await mongoose.disconnect();
}
