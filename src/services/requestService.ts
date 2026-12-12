import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateSecureId, sanitizeHttpsUrl, sanitizePhone } from '../lib/helpers';
import type {
  MemberRole,
  MembershipRequest,
  PublicProfile,
} from '../types';

export function buildMembershipRequestId(familyId: string, targetUid: string): string {
  return `${familyId}__${targetUid}`;
}

export async function sendMembershipRequest(params: {
  familyId: string;
  familyName: string;
  requester: User;
  requesterProfile: PublicProfile;
  targetProfile: PublicProfile;
  roleToGrant?: MemberRole;
}): Promise<MembershipRequest> {
  if (params.requester.uid === params.targetProfile.uid) {
    throw new Error('You cannot send a request to yourself.');
  }

  const requestId = buildMembershipRequestId(params.familyId, params.targetProfile.uid);
  const reqRef = doc(db, 'membershipRequests', requestId);
  const memberRef = doc(db, 'families', params.familyId, 'members', params.targetProfile.uid);

  const memberSnap = await getDoc(memberRef);
  if (memberSnap.exists()) {
    throw new Error('ALREADY_MEMBER');
  }

  const existingReqSnap = await getDoc(reqRef);
  const existingReq = existingReqSnap.exists()
    ? (existingReqSnap.data() as MembershipRequest)
    : null;
  if (existingReq && existingReq.status === 'pending') {
    throw new Error('ALREADY_PENDING');
  }

  const roleToGrant: MemberRole = params.roleToGrant || 'member';
  const familyName = params.familyName.trim().slice(0, 80);
  const requesterName = (params.requesterProfile.displayName || params.requester.displayName || 'Admin')
    .trim()
    .slice(0, 100);
  const requesterUsername = (params.requesterProfile.username || '').trim().slice(0, 30);
  const requesterPhotoURL = sanitizeHttpsUrl(params.requesterProfile.photoURL || params.requester.photoURL);
  const targetName = (params.targetProfile.displayName || 'Member').trim().slice(0, 100);
  const targetUsername = (params.targetProfile.username || '').trim().slice(0, 30);
  const targetPhotoURL = sanitizeHttpsUrl(params.targetProfile.photoURL);

  const notifId = `un_${generateSecureId(20)}`;
  const reqPayload = {
    id: requestId,
    familyId: params.familyId,
    familyName,
    requesterUid: params.requester.uid,
    requesterName,
    requesterUsername,
    requesterPhotoURL,
    targetUid: params.targetProfile.uid,
    targetName,
    targetUsername,
    targetPhotoURL,
    roleToGrant,
    status: 'pending' as const,
    createdAt: existingReq ? existingReq.createdAt || serverTimestamp() : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    if (existingReq) {
      batch.update(reqRef, {
        familyName,
        requesterUid: params.requester.uid,
        requesterName,
        requesterUsername,
        requesterPhotoURL,
        targetName,
        targetUsername,
        targetPhotoURL,
        roleToGrant,
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(reqRef, reqPayload);
    }

    batch.set(doc(db, 'users', params.targetProfile.uid, 'notifications', notifId), {
      id: notifId,
      recipientUid: params.targetProfile.uid,
      actorUid: params.requester.uid,
      actorName: requesterName,
      actorPhotoURL: requesterPhotoURL,
      type: 'membership_request',
      familyId: params.familyId,
      familyName,
      requestId,
      title: `Family request: ${familyName}`,
      body: requesterUsername
        ? `${requesterName} (@${requesterUsername}) wants to add you to ${familyName}.`
        : `${requesterName} wants to add you to ${familyName}.`,
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `membershipRequests/${requestId}`);
  }

  return {
    id: requestId,
    familyId: params.familyId,
    familyName,
    requesterUid: params.requester.uid,
    requesterName,
    requesterUsername,
    requesterPhotoURL,
    targetUid: params.targetProfile.uid,
    targetName,
    targetUsername,
    targetPhotoURL,
    roleToGrant,
    status: 'pending',
  };
}

export async function acceptMembershipRequest(params: {
  user: User;
  profile: PublicProfile;
  request: MembershipRequest;
  phone: string;
}): Promise<string> {
  const { user, profile, request } = params;
  const displayName = (profile.displayName || user.displayName || 'Family Member')
    .trim()
    .slice(0, 100);
  const photoURL = sanitizeHttpsUrl(profile.photoURL || user.photoURL);
  const cleanPhone = sanitizePhone(params.phone);
  const famNotifId = `ntf_${generateSecureId(18)}`;
  const adminNotifId = `un_${generateSecureId(20)}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'membershipRequests', request.id), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', request.familyId, 'members', user.uid), {
      uid: user.uid,
      familyId: request.familyId,
      displayName,
      photoURL,
      phone: cleanPhone,
      role: request.roleToGrant,
      sharingStatus: 'stopped',
      joinedViaInviteId: `req:${request.id}`,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'memberships', request.familyId), {
      familyId: request.familyId,
      familyName: request.familyName,
      role: request.roleToGrant,
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid), {
      activeFamilyId: request.familyId,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', request.familyId, 'notifications', famNotifId), {
      id: famNotifId,
      familyId: request.familyId,
      type: 'member_joined',
      actorId: user.uid,
      actorName: displayName,
      title: 'New family member',
      body: `${displayName} (@${profile.username}) joined ${request.familyName}.`,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', request.requesterUid, 'notifications', adminNotifId), {
      id: adminNotifId,
      recipientUid: request.requesterUid,
      actorUid: user.uid,
      actorName: displayName,
      actorPhotoURL: photoURL,
      type: 'request_accepted',
      familyId: request.familyId,
      familyName: request.familyName,
      requestId: request.id,
      title: 'Request accepted',
      body: `${displayName} (@${profile.username}) joined ${request.familyName}.`,
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return request.familyId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `membershipRequests/${request.id}`);
  }
}

export async function declineMembershipRequest(params: {
  user: User;
  profile: PublicProfile;
  request: MembershipRequest;
}): Promise<void> {
  const { user, profile, request } = params;
  const displayName = (profile.displayName || user.displayName || 'User').trim().slice(0, 100);
  const photoURL = sanitizeHttpsUrl(profile.photoURL || user.photoURL);
  const adminNotifId = `un_${generateSecureId(20)}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'membershipRequests', request.id), {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', request.requesterUid, 'notifications', adminNotifId), {
      id: adminNotifId,
      recipientUid: request.requesterUid,
      actorUid: user.uid,
      actorName: displayName,
      actorPhotoURL: photoURL,
      type: 'request_declined',
      familyId: request.familyId,
      familyName: request.familyName,
      requestId: request.id,
      title: 'Request declined',
      body: `${displayName} (@${profile.username}) declined your request for ${request.familyName}.`,
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `membershipRequests/${request.id}`);
  }
}

export async function cancelMembershipRequest(requestId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'membershipRequests', requestId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `membershipRequests/${requestId}`);
  }
}

export async function markUserNotificationRead(uid: string, notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notifId), {
      read: true,
    });
  } catch {
    // Non-fatal
  }
}

export async function markAllUserNotificationsRead(
  uid: string,
  notifIds: string[]
): Promise<void> {
  const batchIds = notifIds.slice(0, 40);
  if (batchIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of batchIds) {
      batch.update(doc(db, 'users', uid, 'notifications', id), { read: true });
    }
    await batch.commit();
  } catch {
    // Non-fatal
  }
}

export async function deleteUserNotification(uid: string, notifId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'notifications', notifId));
  } catch {
    // Non-fatal
  }
}
