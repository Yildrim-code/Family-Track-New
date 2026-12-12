import {
  doc,
  serverTimestamp,
  setDoc,
  deleteDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateSecureId, sanitizeHttpsUrl } from '../lib/helpers';
import type { FamilyMessage, PublicProfile } from '../types';

export function buildDirectThreadId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

export async function sendFamilyMessage(params: {
  familyId: string;
  sender: User;
  senderProfile?: PublicProfile | null;
  text: string;
}): Promise<FamilyMessage> {
  const cleanText = params.text.trim().slice(0, 1000);
  if (!cleanText) {
    throw new Error('Message cannot be empty.');
  }
  const id = `msg_${generateSecureId(20)}`;
  const senderName = (
    params.senderProfile?.displayName ||
    params.sender.displayName ||
    'Family Member'
  )
    .trim()
    .slice(0, 100);
  const senderPhotoURL = sanitizeHttpsUrl(
    params.senderProfile?.photoURL || params.sender.photoURL
  );
  const path = `families/${params.familyId}/messages/${id}`;

  const payload = {
    id,
    familyId: params.familyId,
    senderId: params.sender.uid,
    senderName,
    senderPhotoURL,
    text: cleanText,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id,
    familyId: params.familyId,
    senderId: params.sender.uid,
    senderName,
    senderPhotoURL,
    text: cleanText,
  };
}

export async function sendDirectMessage(params: {
  familyId: string;
  sender: User;
  senderProfile?: PublicProfile | null;
  recipientUid: string;
  text: string;
}): Promise<FamilyMessage> {
  const cleanText = params.text.trim().slice(0, 1000);
  if (!cleanText) {
    throw new Error('Message cannot be empty.');
  }
  if (!params.recipientUid || params.recipientUid === params.sender.uid) {
    throw new Error('Invalid recipient.');
  }

  const threadId = buildDirectThreadId(params.sender.uid, params.recipientUid);
  const id = `dm_${generateSecureId(20)}`;
  const senderName = (
    params.senderProfile?.displayName ||
    params.sender.displayName ||
    'Family Member'
  )
    .trim()
    .slice(0, 100);
  const senderPhotoURL = sanitizeHttpsUrl(
    params.senderProfile?.photoURL || params.sender.photoURL
  );
  const path = `families/${params.familyId}/directThreads/${threadId}/messages/${id}`;

  const payload = {
    id,
    familyId: params.familyId,
    threadId,
    senderId: params.sender.uid,
    senderName,
    senderPhotoURL,
    recipientUid: params.recipientUid,
    text: cleanText,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id,
    familyId: params.familyId,
    threadId,
    senderId: params.sender.uid,
    senderName,
    senderPhotoURL,
    recipientUid: params.recipientUid,
    text: cleanText,
  };
}

export async function deleteFamilyMessage(
  familyId: string,
  messageId: string,
  threadId?: string
): Promise<void> {
  const path = threadId
    ? `families/${familyId}/directThreads/${threadId}/messages/${messageId}`
    : `families/${familyId}/messages/${messageId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
