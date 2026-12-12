import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateSecureId } from '../lib/helpers';
import type { PublicShare } from '../types';

export const SHARE_TOKEN_LENGTH = 40;

export function buildPublicShareUrl(token: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://familytrack-bd.pages.dev';
  return `${origin}/?share=${encodeURIComponent(token)}`;
}

export function isValidShareToken(raw: string): boolean {
  return /^[a-zA-Z0-9_-]{32,128}$/.test(raw.trim());
}

export async function createPublicShare(params: {
  user: User;
  expiresInHours: number | null;
  initialCoords?: { latitude: number; longitude: number; accuracy: number } | null;
}): Promise<PublicShare> {
  const token = generateSecureId(SHARE_TOKEN_LENGTH);
  const displayName = (params.user.displayName || 'Owner').trim().slice(0, 100);
  const hasLocation = Boolean(params.initialCoords);
  const lat = params.initialCoords ? Math.max(-90, Math.min(90, params.initialCoords.latitude)) : 0;
  const lng = params.initialCoords ? Math.max(-180, Math.min(180, params.initialCoords.longitude)) : 0;
  const acc = params.initialCoords
    ? Math.max(0, Math.min(100000, Number.isFinite(params.initialCoords.accuracy) ? params.initialCoords.accuracy : 0))
    : 0;

  let expiresAt: Timestamp | null = null;
  if (params.expiresInHours && params.expiresInHours > 0) {
    const clampedHours = Math.min(365 * 24 - 1, params.expiresInHours);
    expiresAt = Timestamp.fromDate(new Date(Date.now() + clampedHours * 60 * 60 * 1000));
  }

  const payload = {
    token,
    ownerUid: params.user.uid,
    displayName,
    hasLocation,
    latitude: lat,
    longitude: lng,
    accuracy: acc,
    sharingEnabled: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    expiresAt,
  };

  try {
    await setDoc(doc(db, 'publicShares', token), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `publicShares/${token}`);
  }

  return {
    token,
    ownerUid: params.user.uid,
    displayName,
    hasLocation,
    latitude: lat,
    longitude: lng,
    accuracy: acc,
    sharingEnabled: true,
    expiresAt,
  };
}

export async function updateActiveSharesLocation(params: {
  tokens: string[];
  coords: { latitude: number; longitude: number; accuracy: number };
  displayName?: string;
}): Promise<void> {
  if (params.tokens.length === 0) return;
  const lat = Math.max(-90, Math.min(90, params.coords.latitude));
  const lng = Math.max(-180, Math.min(180, params.coords.longitude));
  const acc = Math.max(0, Math.min(100000, Number.isFinite(params.coords.accuracy) ? params.coords.accuracy : 0));

  try {
    const batch = writeBatch(db);
    for (const token of params.tokens.slice(0, 50)) {
      const updates: Record<string, unknown> = {
        hasLocation: true,
        latitude: lat,
        longitude: lng,
        accuracy: acc,
        updatedAt: serverTimestamp(),
      };
      if (params.displayName) {
        updates.displayName = params.displayName.trim().slice(0, 100);
      }
      batch.update(doc(db, 'publicShares', token), updates);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'publicShares');
  }
}

export async function setPublicShareEnabled(token: string, enabled: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'publicShares', token), {
      sharingEnabled: enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `publicShares/${token}`);
  }
}

export async function disableAllPublicShares(tokens: string[]): Promise<void> {
  if (tokens.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const token of tokens.slice(0, 50)) {
      batch.update(doc(db, 'publicShares', token), {
        sharingEnabled: false,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'publicShares');
  }
}

export async function deletePublicShare(token: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'publicShares', token));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `publicShares/${token}`);
  }
}
