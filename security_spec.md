# FamilyTrack Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Verified Identity**: Every authenticated read/write requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **PII Isolation**: User emails and private emergency numbers in `/users/{userId}/private/info` are strictly owner-only.
3. **Master Gate Family Isolation**: All documents under `/families/{familyId}/**` (members, locations, locationHistory, sosAlerts, notifications) are readable ONLY by users who currently have a document at `/families/{familyId}/members/{request.auth.uid}`.
4. **Invitation-Only Joining**: A user can create `/families/{familyId}/members/{uid}` only if (a) they are atomically creating that family (`families/{familyId}.createdBy == request.auth.uid` and `role == 'admin'`), OR (b) they atomically transition a valid, pending, unexpired `/invitations/{inviteId}` targeting their email (or open link) to `status == 'accepted'`.
5. **No Self-Promotion or Shadow Fields**: Regular members cannot modify `role`, inject arbitrary extra fields, spoof `userId`/`senderId`/`actorId`, or forge client-side timestamps.
6. **Own Location Control**: A member can write ONLY their own `locations/{uid}` and `locationHistory` entries.
7. **Coordinate & Size Bounds**: Latitude must be in `[-90, 90]`, longitude in `[-180, 180]`, accuracy in `[0, 100000]`, and every string has strict min/max length bounds.
8. **Terminal State Locks**: Invitations cannot be modified after leaving `'pending'`; SOS alerts cannot be modified after reaching `'resolved'`; location history points and notifications are immutable after creation.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Location Read**: Anonymous client tries `get /families/fam1/locations/u1`.
2. **Cross-Family Location Snooping**: Member of `fam1` tries `get/list /families/fam2/locations`.
3. **PII Blanket Read**: Member of `fam1` tries `get /users/otherUid/private/info`.
4. **Unverified Email Spoof**: Token with `email_verified: false` matching an invite's `targetEmail` tries to accept the invite.
5. **Self-Join Without Invite**: Authenticated user creates `/families/fam1/members/attackerUid` with `joinedViaInviteId: ""` on an existing family.
6. **Reused / Expired Invite Replay**: User attempts to join using an invitation with `status: "accepted"` or `expiresAt < request.time`.
7. **Email-Locked Invite Hijack**: User B tries to accept an invite whose `targetEmail` is User A's email.
8. **Self-Promotion Attack**: Regular member sends `updateDoc` on `/families/fam1/members/self` with `{ role: "admin" }`.
9. **Location Spoofing**: User A tries `setDoc` on `/families/fam1/locations/userB` with fake coordinates.
10. **Shadow Field Injection**: User creates a family or location with an extra undocumented field `{ isSuperAdmin: true }`.
11. **Out-of-Bounds Coordinates / Value Poisoning**: User writes `{ latitude: 999, longitude: -500, accuracy: -10 }` or a 2KB string inside `id`.
12. **Terminal State Rewrite**: User tries to change an already `'resolved'` SOS alert back to `'active'` or mutate an `'accepted'` invitation.
