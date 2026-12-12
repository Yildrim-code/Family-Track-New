import type { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'bn';
export type ThemeMode = 'light' | 'dark';
export type MapStyle = 'light' | 'dark';
export type TabId =
  | 'map'
  | 'messages'
  | 'people'
  | 'family'
  | 'notifications'
  | 'history'
  | 'sos'
  | 'shares'
  | 'settings';
export type MemberRole = 'admin' | 'member';
export type SharingStatus = 'active' | 'paused' | 'stopped';
export type InvitationStatus = 'pending' | 'accepted' | 'rejected' | 'revoked';
export type MembershipRequestStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';
export type UserNotificationType =
  | 'membership_request'
  | 'request_accepted'
  | 'request_declined'
  | 'member_joined'
  | 'member_removed';
export type NotificationType =
  | 'invite_sent'
  | 'member_joined'
  | 'sharing_stopped'
  | 'sos_triggered'
  | 'sos_resolved'
  | 'location_stale'
  | 'member_removed';

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  language: Language;
  activeFamilyId: string;
  updatedAt?: Timestamp | null;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone: string;
  updatedAt?: Timestamp | null;
}

export interface UserMembership {
  familyId: string;
  familyName: string;
  role: MemberRole;
  joinedAt?: Timestamp | null;
}

export interface Family {
  id: string;
  name: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FamilyMember {
  uid: string;
  familyId: string;
  displayName: string;
  photoURL: string;
  phone: string;
  role: MemberRole;
  sharingStatus: SharingStatus;
  shareHistory?: boolean;
  joinedViaInviteId: string;
  joinedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Invitation {
  id: string;
  familyId: string;
  familyName: string;
  createdBy: string;
  targetEmail: string;
  roleToGrant: MemberRole;
  status: InvitationStatus;
  acceptedBy: string;
  createdAt?: Timestamp | null;
  expiresAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MemberLocation {
  userId: string;
  familyId: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  sharingStatus: SharingStatus;
  timestamp?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface LocationHistoryPoint {
  id: string;
  userId: string;
  familyId: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  recordedAt?: Timestamp | null;
}

export interface SosAlert {
  id: string;
  familyId: string;
  senderId: string;
  senderName: string;
  senderPhone: string;
  hasLocation: boolean;
  latitude: number;
  longitude: number;
  accuracy: number;
  message: string;
  status: 'active' | 'resolved';
  resolvedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FamilyNotification {
  id: string;
  familyId: string;
  type: NotificationType;
  actorId: string;
  actorName: string;
  title: string;
  body: string;
  createdAt?: Timestamp | null;
}

export type GeoPermissionState = 'granted' | 'prompt' | 'denied' | 'unavailable' | 'unknown';

export interface PublicShare {
  token: string;
  displayName: string;
  hasLocation: boolean;
  latitude: number;
  longitude: number;
  accuracy: number;
  sharingEnabled: boolean;
  currentMessage?: string;
  messageUpdatedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  expiresAt?: Timestamp | null;
}

export interface PublicProfile {
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  displayNameLower: string;
  photoURL: string;
  bio: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  lastActiveAt?: Timestamp | null;
}

export interface MembershipRequest {
  id: string;
  familyId: string;
  familyName: string;
  requesterUid: string;
  requesterName: string;
  requesterUsername: string;
  requesterPhotoURL: string;
  targetUid: string;
  targetName: string;
  targetUsername: string;
  targetPhotoURL: string;
  roleToGrant: MemberRole;
  status: MembershipRequestStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface UserNotification {
  id: string;
  recipientUid: string;
  actorUid: string;
  actorName: string;
  actorPhotoURL: string;
  type: UserNotificationType;
  familyId: string;
  familyName: string;
  requestId: string;
  title: string;
  body: string;
  read: boolean;
  createdAt?: Timestamp | null;
}

export interface FamilyMessage {
  id: string;
  familyId: string;
  threadId?: string;
  senderId: string;
  senderName: string;
  senderPhotoURL: string;
  recipientUid?: string;
  text: string;
  createdAt?: Timestamp | null;
}
