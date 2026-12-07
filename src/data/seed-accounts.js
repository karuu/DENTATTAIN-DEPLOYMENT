/**
 * Seeded login accounts. Only salted PBKDF2-SHA256 hashes are stored here; plaintext demo
 * credentials are documented in README.md for evaluators. Regenerate a record with
 * `npm run hash -- "<password>"`.
 *
 * These records are also the trust anchor for staff roles: if the stored account table fails its
 * integrity check, staff privileges are restored from this list only (see security/auth.js).
 */
export const SEED_ACCOUNTS = Object.freeze([
  { id: 'u1', email: 'admin@ngiti.ph', role: 'Admin', name: 'Carmela Reyes', title: 'Clinic administrator',
    password: { alg: 'PBKDF2-SHA256', iter: 600000, salt: 'Ra7By7oFE3jUcKvpr6eYgw==', hash: 'wKRjBLt/q/Q9n2622PlrAg+dw2ao7l5VTnbzpGJmFLo=' } },
  { id: 'u2', email: 'frontdesk@ngiti.ph', role: 'Receptionist', name: 'Ana Cruz', title: 'Front desk',
    password: { alg: 'PBKDF2-SHA256', iter: 600000, salt: 'cWP+R33YV/lvTLLEaG1xtQ==', hash: 'aVPyQJg6ja9bV0knbEqIAyObZLbxkvYrVs35Xwk2yhI=' } },
  { id: 'u5', email: 'jose.ramirez@email.com', role: 'Patient', name: 'Jose Ramirez', title: 'Patient', patientId: 'p1',
    password: { alg: 'PBKDF2-SHA256', iter: 600000, salt: 'dPgm0q1YUz93IBwaEquVGg==', hash: 'E1EqFpX2cI/Ne4LtneLMkxthP37dRdzDs01ImcnJ2B0=' } },
  { id: 'u6', email: 'trisha.javier@email.com', role: 'Patient', name: 'Trisha Javier', title: 'Patient', patientId: 'p35',
    password: { alg: 'PBKDF2-SHA256', iter: 600000, salt: 'NI7wTSNxwyx4ynOIgWMvkA==', hash: '3dy4q+a7EfaiUVj2CIGsujYE40TxtNHDci5Ik3o9+nY=' } }
]);

export const SEED_STAFF_IDS = Object.freeze(SEED_ACCOUNTS.filter((a) => a.role !== 'Patient').map((a) => a.id));

/** Deep copy so callers can mutate safely. */
export const seedAccounts = () => SEED_ACCOUNTS.map((a) => JSON.parse(JSON.stringify(a)));
