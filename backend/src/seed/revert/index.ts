import { connectDB, disconnectDB } from "../../config/db.js";
import { revertReq95 } from "./req95.js";
import { revertReq103 } from "./req103.js";
import { revertReq114 } from "./req114.js";
import { revertReq115 } from "./req115.js";
import { revertReq118 } from "./req118.js";
import { revertReq119 } from "./req119.js";
import { revertReq121 } from "./req121.js";

// Usage: npm run revert -- 95        one requirement
//        npm run revert -- all       every requirement that has a revert
// Each revert only touches the demo accounts and records of its requirement and
// can be run any number of times. Run it before demonstrating that requirement.
const REVERTS: Record<string, () => Promise<string[]>> = {
    "95": revertReq95,
    "103": revertReq103,
    "114": revertReq114,
    "115": revertReq115,
    "118": revertReq118,
    "119": revertReq119,
    "121": revertReq121,
};

const wanted = process.argv.slice(2).filter((a) => a !== "--");
// 121 waits 3 minutes by design, so `all` leaves it out; run it on its own.
const targets = wanted.includes("all")
    ? Object.keys(REVERTS).filter((key) => key !== "121")
    : wanted;
if (targets.length === 0 || targets.some((t) => !REVERTS[t])) {
    console.error(`Usage: npm run revert -- <${Object.keys(REVERTS).join("|")}|all>`);
    process.exit(1);
}

await connectDB();
try {
    for (const target of targets) {
        console.log(`\n== Req ${target}`);
        for (const line of await REVERTS[target]!()) console.log(`  - ${line}`);
    }
} finally {
    await disconnectDB();
}
