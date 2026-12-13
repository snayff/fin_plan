/**
 * bcrypt work factor: OWASP's recommended 12, except under the test suite,
 * where bcrypt's minimum (4) keeps the journey tests that register and sign in
 * many users from spending most of their time hashing. Verification reads the
 * cost from the stored hash, so either factor verifies correctly.
 */
export function bcryptCost(nodeEnv: string | undefined): number {
  return nodeEnv === "test" ? 4 : 12;
}

/**
 * Precomputed bcrypt hash (cost 12) of a throwaway constant. Used to run a
 * comparison of equivalent cost on login paths that have no stored hash, so
 * response timing does not reveal whether an account exists. Verification
 * against it is never treated as success.
 */
export const TIMING_EQUALIZATION_HASH =
  "$2b$12$CTbdqimOyiTuMESblLPAaOvGCJmYVSdF4cBiSLtRzg3Ioth7UKAv6";

/**
 * Hash a plain text password
 */
export async function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, {
    algorithm: "bcrypt",
    cost: bcryptCost(process.env.NODE_ENV),
  });
}

/**
 * Verify a plain text password against a hash
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return Bun.password.verify(password, hash);
}
