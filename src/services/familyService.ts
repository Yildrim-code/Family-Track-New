import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  generateSecureId,
  HISTORY_RETENTION_MS,
  isValidEmail,
  sanitizeHttpsUrl,
  sanitizePhone,
  timestampToMillis,
} from '../lib/helpers';
import type {
  Invitation,
  Language,
  MemberRole,
  NotificationType,
  SharingStatus,
  UserPrivateInfo,
  UserProfile,
} from '../types';

export async function syncUserOnSignIn(
  user: User,
  defaultLang: Language
): Promise<{ profile: UserProfile; privateInfo: UserPrivateInfo }> {
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Family Member').trim().slice(0, 100);
  const photoURL = sanitizeHttpsUrl(user.photoURL);
  const email = (user.email || '').trim().toLowerCase().slice(0, 254);

  let existingProfile: Partial<UserProfile> | null = null;
  let existingPrivate: Partial<UserPrivateInfo> | null = null;

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) existingProfile = snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
  }

  try {
    const privSnap = await getDoc(privateRef);
    if (privSnap.exists()) existingPrivate = privSnap.data() as UserPrivateInfo;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${user.uid}/private/info`);
  }

  const profilePayload = {
    uid: user.uid,
    displayName,
    photoURL,
    language: (existingProfile?.language === 'bn' ? 'bn' : existingProfile?.language === 'en' ? 'en' : defaultLang) as Language,
    activeFamilyId: existingProfile?.activeFamilyId || '',
    updatedAt: serverTimestamp(),
  };

  const privatePayload = {
    uid: user.uid,
    email,
    phone: sanitizePhone(existingPrivate?.phone || ''),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(userRef, profilePayload);
    batch.set(privateRef, privatePayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }

  return {
    profile: {
      uid: user.uid,
      displayName,
      photoURL,
      language: profilePayload.language,
      activeFamilyId: profilePayload.activeFamilyId,
    },
    privateInfo: {
      uid: user.uid,
      email,
      phone: privatePayload.phone,
    },
  };
}

export async function updateUserLanguage(uid: string, language: Language): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      language,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateUserActiveFamily(uid: string, familyId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeFamilyId: familyId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateUserPhone(
  uid: string,
  phone: string,
  activeFamilyId: string
): Promise<string> {
  const cleanPhone = sanitizePhone(phone);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'private', 'info'), {
      phone: cleanPhone,
      updatedAt: serverTimestamp(),
    });
    if (activeFamilyId) {
      batch.update(doc(db, 'families', activeFamilyId, 'members', uid), {
        phone: cleanPhone,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/private/info`);
  }
  return cleanPhone;
}

export async function createFamilyGroup(
  user: User,
  rawName: string,
  phone: string
): Promise<string> {
  const name = rawName.trim().slice(0, 80);
  if (name.length < 2) {
    throw new Error('Family name must be at least 2 characters.');
  }
  const familyId = `fam_${generateSecureId(18)}`;
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Admin').trim().slice(0, 100);
  const photoURL = sanitizeHttpsUrl(user.photoURL);
  const cleanPhone = sanitizePhone(phone);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'families', familyId), {
      id: familyId,
      name,
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', familyId, 'members', user.uid), {
      uid: user.uid,
      familyId,
      displayName,
      photoURL,
      phone: cleanPhone,
      role: 'admin',
      sharingStatus: 'stopped',
      joinedViaInviteId: '',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'memberships', familyId), {
      familyId,
      familyName: name,
      role: 'admin',
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid), {
      activeFamilyId: familyId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return familyId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${familyId}`);
  }
}

export async function renameFamilyGroup(familyId: string, rawName: string): Promise<void> {
  const name = rawName.trim().slice(0, 80);
  if (name.length < 2) throw new Error('Family name must be at least 2 characters.');
  try {
    await updateDoc(doc(db, 'families', familyId), {
      name,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `families/${familyId}`);
  }
}

export async function syncOwnMembershipIndex(
  uid: string,
  familyId: string,
  familyName: string,
  role: MemberRole
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'memberships', familyId), {
      familyName: familyName.trim().slice(0, 80),
      role,
    });
  } catch {
    // Non-fatal index sync
  }
}

export async function createInvitation(params: {
  familyId: string;
  familyName: string;
  actor: User;
  targetEmail: string;
  roleToGrant: MemberRole;
  expiresInDays: number;
}): Promise<Invitation> {
  const cleanEmail = params.targetEmail.trim().toLowerCase();
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  const days = Math.min(30, Math.max(1, Math.round(params.expiresInDays)));
  const inviteId = `inv_${generateSecureId(28)}`;
  const expiryMs =
    days === 30 ? (30 * 24 - 1) * 60 * 60 * 1000 : days * 24 * 60 * 60 * 1000;
  const expiresAtDate = new Date(Date.now() + expiryMs);
  const expiresAt = Timestamp.fromDate(expiresAtDate);
  const notifId = `ntf_${generateSecureId(18)}`;
  const actorName = (params.actor.displayName || 'Admin').trim().slice(0, 100);

  const payload = {
    id: inviteId,
    familyId: params.familyId,
    familyName: params.familyName.trim().slice(0, 80),
    createdBy: params.actor.uid,
    targetEmail: cleanEmail,
    roleToGrant: params.roleToGrant,
    status: 'pending' as const,
    acceptedBy: '',
    createdAt: serverTimestamp(),
    expiresAt,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'invitations', inviteId), payload);
    batch.set(doc(db, 'families', params.familyId, 'notifications', notifId), {
      id: notifId,
      familyId: params.familyId,
      type: 'invite_sent',
      actorId: params.actor.uid,
      actorName,
      title: cleanEmail ? 'Email invitation created' : 'Expiring invite link created',
      body: cleanEmail
        ? `${actorName} created an invitation for ${cleanEmail}.`
        : `${actorName} created a ${days}-day expiring invite link.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invitations/${inviteId}`);
  }

  return {
    id: inviteId,
    familyId: params.familyId,
    familyName: payload.familyName,
    createdBy: params.actor.uid,
    targetEmail: cleanEmail,
    roleToGrant: params.roleToGrant,
    status: 'pending',
    acceptedBy: '',
    expiresAt,
  };
}

export async function fetchInvitationById(inviteId: string): Promise<Invitation | null> {
  const cleanId = inviteId.trim();
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(cleanId)) return null;
  try {
    const snap = await getDoc(doc(db, 'invitations', cleanId));
    if (!snap.exists()) return null;
    return snap.data() as Invitation;
  } catch {
    return null;
  }
}

export async function acceptInvitation(
  user: User,
  invite: Invitation,
  phone: string
): Promise<string> {
  const displayName = (user.displayName || user.email?.split('@')[0] || 'Family Member').trim().slice(0, 100);
  const photoURL = sanitizeHttpsUrl(user.photoURL);
  const cleanPhone = sanitizePhone(phone);
  const notifId = `ntf_${generateSecureId(18)}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'invitations', invite.id), {
      status: 'accepted',
      acceptedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', invite.familyId, 'members', user.uid), {
      uid: user.uid,
      familyId: invite.familyId,
      displayName,
      photoURL,
      phone: cleanPhone,
      role: invite.roleToGrant,
      sharingStatus: 'stopped',
      joinedViaInviteId: invite.id,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'memberships', invite.familyId), {
      familyId: invite.familyId,
      familyName: invite.familyName,
      role: invite.roleToGrant,
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid), {
      activeFamilyId: invite.familyId,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', invite.familyId, 'notifications', notifId), {
      id: notifId,
      familyId: invite.familyId,
      type: 'member_joined',
      actorId: user.uid,
      actorName: displayName,
      title: 'Member joined family',
      body: `${displayName} joined ${invite.familyName}.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return invite.familyId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invitations/${invite.id}`);
  }
}

export async function rejectInvitation(user: User, inviteId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'invitations', inviteId), {
      status: 'rejected',
      acceptedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invitations/${inviteId}`);
  }
}

export async function revokeInvitation(inviteId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'invitations', inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invitations/${inviteId}`);
  }
}

export async function updateMemberRole(
  familyId: string,
  memberUid: string,
  role: MemberRole
): Promise<void> {
  try {
    await updateDoc(doc(db, 'families', familyId, 'members', memberUid), {
      role,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `families/${familyId}/members/${memberUid}`);
  }
}

export async function removeFamilyMember(
  familyId: string,
  memberUid: string,
  memberName: string,
  actor: User,
  familyName = 'your family group'
): Promise<void> {
  const notifId = `ntf_${generateSecureId(18)}`;
  const personalNotifId = `un_${generateSecureId(20)}`;
  const actorName = (actor.displayName || 'Admin').trim().slice(0, 100);
  const actorPhotoURL = sanitizeHttpsUrl(actor.photoURL);
  const safeFamilyName = familyName.trim().slice(0, 80) || 'Family';
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', memberUid, 'notifications', personalNotifId), {
      id: personalNotifId,
      recipientUid: memberUid,
      actorUid: actor.uid,
      actorName,
      actorPhotoURL,
      type: 'member_removed',
      familyId,
      familyName: safeFamilyName,
      requestId: '',
      title: 'Removed from family',
      body: `${actorName} removed you from ${safeFamilyName}.`,
      read: false,
      createdAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'families', familyId, 'members', memberUid));
    batch.delete(doc(db, 'families', familyId, 'locations', memberUid));
    batch.delete(doc(db, 'users', memberUid, 'memberships', familyId));
    batch.set(doc(db, 'families', familyId, 'notifications', notifId), {
      id: notifId,
      familyId,
      type: 'member_removed',
      actorId: actor.uid,
      actorName,
      title: 'Member removed',
      body: `${actorName} removed ${memberName.slice(0, 80)} from the group.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `families/${familyId}/members/${memberUid}`);
  }
}

export async function leaveFamilyGroup(familyId: string, user: User): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'families', familyId, 'members', user.uid));
    batch.delete(doc(db, 'families', familyId, 'locations', user.uid));
    batch.delete(doc(db, 'users', user.uid, 'memberships', familyId));
    batch.update(doc(db, 'users', user.uid), {
      activeFamilyId: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `families/${familyId}/members/${user.uid}`);
  }
}

export async function updateMemberHistoryPermission(
  familyId: string,
  userId: string,
  shareHistory: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'families', familyId, 'members', userId), {
      shareHistory,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `families/${familyId}/members/${userId}`);
  }
}

export async function setSharingStatus(
  familyId: string,
  user: User,
  status: SharingStatus,
  lastCoords?: { latitude: number; longitude: number; accuracy: number } | null
): Promise<void> {
  const displayName = (user.displayName || 'Member').trim().slice(0, 100);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'families', familyId, 'members', user.uid), {
      sharingStatus: status,
      updatedAt: serverTimestamp(),
    });
    if (lastCoords) {
      batch.set(doc(db, 'families', familyId, 'locations', user.uid), {
        userId: user.uid,
        familyId,
        latitude: Math.max(-90, Math.min(90, lastCoords.latitude)),
        longitude: Math.max(-180, Math.min(180, lastCoords.longitude)),
        accuracy: Math.max(0, Math.min(100000, lastCoords.accuracy)),
        sharingStatus: status,
        timestamp: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (status === 'stopped') {
      const notifId = `ntf_${generateSecureId(18)}`;
      batch.set(doc(db, 'families', familyId, 'notifications', notifId), {
        id: notifId,
        familyId,
        type: 'sharing_stopped',
        actorId: user.uid,
        actorName: displayName,
        title: 'Location sharing stopped',
        body: `${displayName} stopped sharing their live location.`,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${familyId}/members/${user.uid}`);
  }
}

export async function uploadLocationSample(params: {
  familyId: string;
  userId: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  recordHistory: boolean;
}): Promise<void> {
  const lat = Math.max(-90, Math.min(90, params.latitude));
  const lng = Math.max(-180, Math.min(180, params.longitude));
  const acc = Math.max(0, Math.min(100000, Number.isFinite(params.accuracy) ? params.accuracy : 0));

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'families', params.familyId, 'locations', params.userId), {
      userId: params.userId,
      familyId: params.familyId,
      latitude: lat,
      longitude: lng,
      accuracy: acc,
      sharingStatus: 'active',
      timestamp: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'families', params.familyId, 'members', params.userId), {
      sharingStatus: 'active',
      updatedAt: serverTimestamp(),
    });
    if (params.recordHistory) {
      const pointId = `pt_${generateSecureId(20)}`;
      batch.set(doc(db, 'families', params.familyId, 'locationHistory', pointId), {
        id: pointId,
        userId: params.userId,
        familyId: params.familyId,
        latitude: lat,
        longitude: lng,
        accuracy: acc,
        recordedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${params.familyId}/locations/${params.userId}`);
  }
}

export async function cleanupOldOwnHistory(familyId: string, userId: string): Promise<number> {
  const cutoffMs = Date.now() - HISTORY_RETENTION_MS;
  try {
    const q = query(
      collection(db, 'families', familyId, 'locationHistory'),
      where('userId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    let deleted = 0;
    const toDelete = snap.docs.filter((d) => {
      const ms = timestampToMillis(d.data().recordedAt as Timestamp | undefined);
      return ms !== null && ms < cutoffMs;
    });
    for (const d of toDelete.slice(0, 25)) {
      await deleteDoc(d.ref);
      deleted++;
    }
    return deleted;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `families/${familyId}/locationHistory`);
  }
}

export async function sendSosAlert(params: {
  familyId: string;
  user: User;
  phone: string;
  message: string;
  location: { latitude: number; longitude: number; accuracy: number } | null;
}): Promise<string> {
  const alertId = `sos_${generateSecureId(20)}`;
  const notifId = `ntf_${generateSecureId(18)}`;
  const senderName = (params.user.displayName || 'Family Member').trim().slice(0, 100);
  const cleanMsg = params.message.trim().slice(0, 280);
  const cleanPhone = sanitizePhone(params.phone);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'families', params.familyId, 'sosAlerts', alertId), {
      id: alertId,
      familyId: params.familyId,
      senderId: params.user.uid,
      senderName,
      senderPhone: cleanPhone,
      hasLocation: Boolean(params.location),
      latitude: params.location ? Math.max(-90, Math.min(90, params.location.latitude)) : 0,
      longitude: params.location ? Math.max(-180, Math.min(180, params.location.longitude)) : 0,
      accuracy: params.location ? Math.max(0, Math.min(100000, params.location.accuracy)) : 0,
      message: cleanMsg,
      status: 'active',
      resolvedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', params.familyId, 'notifications', notifId), {
      id: notifId,
      familyId: params.familyId,
      type: 'sos_triggered',
      actorId: params.user.uid,
      actorName: senderName,
      title: 'SOS Emergency Alert',
      body: cleanMsg
        ? `${senderName}: ${cleanMsg}`
        : `${senderName} activated an emergency SOS alert.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return alertId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `families/${params.familyId}/sosAlerts/${alertId}`);
  }
}

export async function resolveSosAlert(
  familyId: string,
  alertId: string,
  user: User,
  senderName: string
): Promise<void> {
  const notifId = `ntf_${generateSecureId(18)}`;
  const actorName = (user.displayName || 'Member').trim().slice(0, 100);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'families', familyId, 'sosAlerts', alertId), {
      status: 'resolved',
      resolvedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', familyId, 'notifications', notifId), {
      id: notifId,
      familyId,
      type: 'sos_resolved',
      actorId: user.uid,
      actorName,
      title: 'SOS alert resolved',
      body: `${actorName} marked ${senderName.slice(0, 60)}'s SOS alert as resolved.`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `families/${familyId}/sosAlerts/${alertId}`);
  }
}

export async function postFamilyNotification(params: {
  familyId: string;
  actor: User;
  type: NotificationType;
  title: string;
  body: string;
}): Promise<void> {
  const notifId = `ntf_${generateSecureId(18)}`;
  try {
    await setDoc(doc(db, 'families', params.familyId, 'notifications', notifId), {
      id: notifId,
      familyId: params.familyId,
      type: params.type,
      actorId: params.actor.uid,
      actorName: (params.actor.displayName || 'Member').trim().slice(0, 100),
      title: params.title.trim().slice(0, 120),
      body: params.body.trim().slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-critical event log failure should not break core UI flow
  }
}
