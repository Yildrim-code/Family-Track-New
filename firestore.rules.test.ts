/**
 * FamilyTrack Security Rules Verification Spec
 * Run against Firebase Local Emulator Suite when installed:
 *   firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 *
 * Documents all 12 adversarial payloads from security_spec.md that must be denied.
 */
export const DIRTY_DOZEN_CASES = [
  {
    id: 1,
    name: 'Unauthenticated read of live family location',
    path: 'families/fam1/locations/user1',
    operation: 'get',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-family location snooping',
    path: 'families/fam2/locations',
    operation: 'list',
    auth: { uid: 'memberOfFam1', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'PII blanket read of another user private info',
    path: 'users/otherUid/private/info',
    operation: 'get',
    auth: { uid: 'memberOfFam1', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified email spoofing invite acceptance',
    path: 'invitations/inviteToken1234567890',
    operation: 'update',
    auth: { uid: 'spoofer', email: 'target@example.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Self-join existing family without valid invitation',
    path: 'families/fam1/members/attacker',
    operation: 'create',
    auth: { uid: 'attacker', email: 'attacker@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Replay accepted or expired invitation',
    path: 'families/fam1/members/attacker',
    operation: 'create',
    auth: { uid: 'attacker', email: 'attacker@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Hijack email-locked invitation with wrong Google email',
    path: 'invitations/emailInvite1234567890',
    operation: 'update',
    auth: { uid: 'wrongUser', email: 'wrong@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Regular member self-promotion to admin',
    path: 'families/fam1/members/regularUid',
    operation: 'update',
    payload: { role: 'admin' },
    auth: { uid: 'regularUid', email: 'member@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Spoof another family member live location',
    path: 'families/fam1/locations/victimUid',
    operation: 'update',
    auth: { uid: 'attacker', email: 'a@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Shadow field injection on location document',
    path: 'families/fam1/locations/user1',
    operation: 'create',
    payload: { isSuperAdmin: true },
    auth: { uid: 'user1', email: 'u1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Out-of-bounds GPS coordinates',
    path: 'families/fam1/locations/user1',
    operation: 'update',
    payload: { latitude: 999, longitude: -500, accuracy: -10 },
    auth: { uid: 'user1', email: 'u1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Rewrite resolved SOS alert back to active',
    path: 'families/fam1/sosAlerts/alert1',
    operation: 'update',
    payload: { status: 'active' },
    auth: { uid: 'user1', email: 'u1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
] as const;
