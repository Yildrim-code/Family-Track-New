import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeHttpsUrl, timestampToMillis } from '../lib/helpers';
import type { PublicProfile } from '../types';

export const USERNAME_REGEX = /^[a-zA-Z0-9_][a-zA-Z0-9._]{1,28}[a-zA-Z0-9_]$/;
export const USERNAME_LOWER_REGEX = /^[a-z0-9_][a-z0-9._]{1,28}[a-z0-9_]$/;
export const ONLINE_THRESHOLD_MS = 10 * 60 * 1000; // Active within last 10 min

export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

export function isValidUsername(raw: string): boolean {
  const clean = normalizeUsername(raw);
  return clean.length >= 3 && clean.length <= 30 && USERNAME_REGEX.test(clean);
}

export function isUserOnline(profile?: PublicProfile | null, nowMs = Date.now()): boolean {
  if (!profile?.lastActiveAt) return false;
  const ms = timestampToMillis(profile.lastActiveAt);
  if (ms === null) return false;
  return nowMs - ms <= ONLINE_THRESHOLD_MS;
}

export async function getPublicProfile(uid: string): Promise<PublicProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', uid));
    return snap.exists() ? (snap.data() as PublicProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `publicProfiles/${uid}`);
  }
}

export async function fetchProfilesByIds(uids: string[]): Promise<Record<string, PublicProfile>> {
  const unique = Array.from(new Set(uids.filter(Boolean))).slice(0, 50);
  const results: Record<string, PublicProfile> = {};
  await Promise.all(
    unique.map(async (uid) => {
      try {
        const snap = await getDoc(doc(db, 'publicProfiles', uid));
        if (snap.exists()) {
          results[uid] = snap.data() as PublicProfile;
        }
      } catch {
        // Skip unreadable profiles without failing entire member view
      }
    })
  );
  return results;
}

export async function checkUsernameAvailable(
  rawUsername: string,
  currentUid?: string
): Promise<boolean> {
  const clean = normalizeUsername(rawUsername);
  if (!isValidUsername(clean)) return false;
  const lower = clean.toLowerCase();
  const snap = await getDoc(doc(db, 'usernames', lower));
  if (!snap.exists()) return true;
  return Boolean(currentUid && snap.data().uid === currentUid);
}

export async function savePublicProfile(params: {
  user: User;
  username: string;
  displayName: string;
  photoURL: string;
  bio: string;
  memberFamilyIds?: string[];
}): Promise<PublicProfile> {
  const username = normalizeUsername(params.username);
  if (!isValidUsername(username)) {
    throw new Error(
      'Username must be 3–30 characters using letters, numbers, dots, or underscores.'
    );
  }
  const usernameLower = username.toLowerCase();
  const displayName = params.displayName.trim().slice(0, 100);
  if (!displayName) {
    throw new Error('Display name is required.');
  }
  const displayNameLower = displayName.toLowerCase();
  const photoURL = sanitizeHttpsUrl(params.photoURL || params.user.photoURL);
  const bio = params.bio.trim().slice(0, 160);

  const profileRef = doc(db, 'publicProfiles', params.user.uid);
  const newUsernameRef = doc(db, 'usernames', usernameLower);

  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(profileRef);
      const existing = existingSnap.exists() ? (existingSnap.data() as PublicProfile) : null;
      const oldLower = existing?.usernameLower || '';

      if (oldLower !== usernameLower) {
        const claimedSnap = await tx.get(newUsernameRef);
        if (claimedSnap.exists() && claimedSnap.data().uid !== params.user.uid) {
          throw new Error('USERNAME_TAKEN');
        }
        tx.set(newUsernameRef, {
          usernameLower,
          uid: params.user.uid,
          createdAt: serverTimestamp(),
        });
        if (oldLower) {
          tx.delete(doc(db, 'usernames', oldLower));
        }
      }

      if (existing) {
        tx.update(profileRef, {
          username,
          usernameLower,
          displayName,
          displayNameLower,
          photoURL,
          bio,
          updatedAt: serverTimestamp(),
          lastActiveAt: serverTimestamp(),
        });
      } else {
        tx.set(profileRef, {
          uid: params.user.uid,
          username,
          usernameLower,
          displayName,
          displayNameLower,
          photoURL,
          bio,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastActiveAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'USERNAME_TAKEN') {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `publicProfiles/${params.user.uid}`);
  }

  // Sync displayName and photoURL to owner user doc & existing family member docs (non-fatal)
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', params.user.uid), {
      displayName,
      photoURL,
      updatedAt: serverTimestamp(),
    });
    const fids = Array.from(new Set(params.memberFamilyIds || [])).slice(0, 10);
    for (const fid of fids) {
      batch.update(doc(db, 'families', fid, 'members', params.user.uid), {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch {
    // Non-fatal mirror sync
  }

  const fresh = await getDoc(profileRef);
  if (fresh.exists()) {
    return fresh.data() as PublicProfile;
  }

  return {
    uid: params.user.uid,
    username,
    usernameLower,
    displayName,
    displayNameLower,
    photoURL,
    bio,
  };
}

export async function touchProfilePresence(uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      updatedAt: serverTimestamp(),
      lastActiveAt: serverTimestamp(),
    });
  } catch {
    // Non-critical presence heartbeat
  }
}

export interface ProfileSearchResult {
  profiles: PublicProfile[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}

export async function searchPublicProfiles(
  rawQuery: string,
  pageSize = 20,
  cursor?: QueryDocumentSnapshot | null
): Promise<ProfileSearchResult> {
  const safeLimit = Math.min(30, Math.max(1, pageSize));
  const clean = normalizeUsername(rawQuery).toLowerCase();

  try {
    if (!clean) {
      const q = cursor
        ? query(
            collection(db, 'publicProfiles'),
            orderBy('updatedAt', 'desc'),
            startAfter(cursor),
            limit(safeLimit)
          )
        : query(
            collection(db, 'publicProfiles'),
            orderBy('updatedAt', 'desc'),
            limit(safeLimit)
          );
      const snap = await getDocs(q);
      const profiles = snap.docs.map((d) => d.data() as PublicProfile);
      return {
        profiles,
        lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
        hasMore: snap.docs.length === safeLimit,
      };
    }

    const end = `${clean}\uf8ff`;
    const [byUsernameSnap, byNameSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'publicProfiles'),
          where('usernameLower', '>=', clean),
          where('usernameLower', '<=', end),
          limit(20)
        )
      ),
      getDocs(
        query(
          collection(db, 'publicProfiles'),
          where('displayNameLower', '>=', clean),
          where('displayNameLower', '<=', end),
          limit(20)
        )
      ),
    ]);

    const merged = new Map<string, PublicProfile>();
    byUsernameSnap.docs.forEach((d) => merged.set(d.id, d.data() as PublicProfile));
    byNameSnap.docs.forEach((d) => {
      if (!merged.has(d.id)) merged.set(d.id, d.data() as PublicProfile);
    });

    const sorted = Array.from(merged.values())
      .sort((a, b) => {
        const aExact = a.usernameLower === clean ? 0 : a.usernameLower.startsWith(clean) ? 1 : 2;
        const bExact = b.usernameLower === clean ? 0 : b.usernameLower.startsWith(clean) ? 1 : 2;
        if (aExact !== bExact) return aExact - bExact;
        return a.displayName.localeCompare(b.displayName);
      })
      .slice(0, 30);

    return {
      profiles: sorted,
      lastDoc: null,
      hasMore: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'publicProfiles');
  }
}
