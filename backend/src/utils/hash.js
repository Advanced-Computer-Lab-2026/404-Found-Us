import bcrypt from "bcrypt";

const SALT_ROUNDS = 10;

export const hashSecret = (plain) => bcrypt.hash(plain, SALT_ROUNDS);
export const verifySecret = (plain, hash) => bcrypt.compare(plain, hash);
