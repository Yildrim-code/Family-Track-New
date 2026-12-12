import { doc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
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
export async function createPublicShare(params: { user: User; expiresInHours: number | null; initialCoords?: {latitude:number;longitude:number;accuracy:number}|null }): Promise<PublicShare> {
  const token = generateSecureId(SHARE_TOKEN_LENGTH);
  const displayName = (params.user.displayName || 'Owner').trim().slice(0,100);
  const hasLocation = Boolean(params.initialCoords);
  const latitude = params.initialCoords ? Math.max(-90,Math.min(90,params.initialCoords.latitude)) : 0;
  const longitude = params.initialCoords ? Math.max(-180,Math.min(180,params.initialCoords.longitude)) : 0;
  const accuracy = params.initialCoords ? Math.max(0,Math.min(100000,params.initialCoords.accuracy)) : 0;
  const expiresAt = params.expiresInHours && params.expiresInHours > 0
    ? Timestamp.fromDate(new Date(Date.now()+Math.min(365*24-1,params.expiresInHours)*3600000)) : null;
  const share: PublicShare = {token,displayName,hasLocation,latitude,longitude,accuracy,sharingEnabled:true,currentMessage:'',messageUpdatedAt:null,expiresAt};
  try {
    const batch = writeBatch(db);
    batch.set(doc(db,'users',params.user.uid,'shareLinks',token), {...share,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
    batch.set(doc(db,'publicShares',token), {...share,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
    await batch.commit();
  } catch(error) { handleFirestoreError(error,OperationType.CREATE,`publicShares/${token}`); }
  return share;
}
export async function updateActiveSharesLocation(params: {tokens:string[];ownerUid:string;coords:{latitude:number;longitude:number;accuracy:number};displayName?:string}): Promise<void> {
  if (!params.tokens.length) return;
  const latitude=Math.max(-90,Math.min(90,params.coords.latitude)), longitude=Math.max(-180,Math.min(180,params.coords.longitude)), accuracy=Math.max(0,Math.min(100000,params.coords.accuracy));
  try {
    const batch=writeBatch(db);
    for(const token of params.tokens.slice(0,50)) {
      const values={hasLocation:true,latitude,longitude,accuracy,updatedAt:serverTimestamp(),...(params.displayName?{displayName:params.displayName.trim().slice(0,100)}:{})};
      batch.update(doc(db,'publicShares',token),values);
      batch.update(doc(db,'users',params.ownerUid,'shareLinks',token),values);
    }
    await batch.commit();
  } catch(error) { handleFirestoreError(error,OperationType.UPDATE,'publicShares'); }
}
export async function publishOwnerMessage(tokens:string[], message:string):Promise<void> {
  const user=auth.currentUser;
  if(!user) throw new Error('Please sign in again.');
  const clean=message.trim().slice(0,500);
  if(!tokens.length) throw new Error('Create a sharing link first.');
  try {
    const batch=writeBatch(db);
    for(const token of tokens.slice(0,50)) {
      const values={currentMessage:clean,messageUpdatedAt:serverTimestamp(),updatedAt:serverTimestamp()};
      batch.update(doc(db,'publicShares',token),values);
      batch.update(doc(db,'users',user.uid,'shareLinks',token),values);
    }
    await batch.commit();
  } catch(error) { handleFirestoreError(error,OperationType.UPDATE,'publicShares'); }
}
export async function setPublicShareEnabled(token:string,enabled:boolean):Promise<void> {
  const user=auth.currentUser;
  if(!user) throw new Error('Please sign in again.');
  try {
    const batch=writeBatch(db), values={sharingEnabled:enabled,updatedAt:serverTimestamp()};
    batch.update(doc(db,'publicShares',token),values);
    batch.update(doc(db,'users',user.uid,'shareLinks',token),values);
    await batch.commit();
  } catch(error) { handleFirestoreError(error,OperationType.UPDATE,`publicShares/${token}`); }
}
export async function disableAllPublicShares(tokens:string[]):Promise<void> {
  for(const token of tokens.slice(0,50)) await setPublicShareEnabled(token,false);
}
export async function deletePublicShare(token:string):Promise<void> {
  const user=auth.currentUser;
  if(!user) throw new Error('Please sign in again.');
  try {
    const batch=writeBatch(db);
    batch.delete(doc(db,'publicShares',token));
    batch.delete(doc(db,'users',user.uid,'shareLinks',token));
    await batch.commit();
  } catch(error) { handleFirestoreError(error,OperationType.DELETE,`publicShares/${token}`); }
}
