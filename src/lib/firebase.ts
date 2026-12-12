import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
import bundledConfig from '../../firebase-applet-config.json';

interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  firestoreDatabaseId?: string;
}

function resolveConfig(): FirebaseWebConfig | null {
  const env = import.meta.env;
  const envApiKey = env.VITE_FIREBASE_API_KEY?.trim();
  const envProjectId = env.VITE_FIREBASE_PROJECT_ID?.trim();
  const envAuthDomain = env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const envAppId = env.VITE_FIREBASE_APP_ID?.trim();

  if (envApiKey && envProjectId && envAuthDomain && envAppId) {
    return {
      apiKey: envApiKey,
      authDomain: envAuthDomain,
      projectId: envProjectId,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || '',
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
      appId: envAppId,
      firestoreDatabaseId: env.VITE_FIREBASE_DATABASE_ID?.trim() || undefined,
    };
  }

  const fileCfg = bundledConfig as Partial<FirebaseWebConfig>;
  if (fileCfg?.apiKey && fileCfg?.projectId && fileCfg?.authDomain && fileCfg?.appId) {
    if (fileCfg.projectId === 'remixed-project-id' || fileCfg.apiKey.includes('MY_')) {
      return null;
    }
    return {
      apiKey: fileCfg.apiKey,
      authDomain: fileCfg.authDomain,
      projectId: fileCfg.projectId,
      storageBucket: fileCfg.storageBucket || '',
      messagingSenderId: fileCfg.messagingSenderId || '',
      appId: fileCfg.appId,
      firestoreDatabaseId: fileCfg.firestoreDatabaseId || undefined,
    };
  }

  return null;
}

export const firebaseConfig = resolveConfig();
export const isFirebaseConfigured = Boolean(firebaseConfig);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;

if (firebaseConfig) {
  appInstance = initializeApp(firebaseConfig);
  authInstance = getAuth(appInstance);
  setPersistence(authInstance, browserLocalPersistence).catch(() => {
    // Browser may restrict local persistence in private browsing contexts.
  });
  try {
    dbInstance = initializeFirestore(
      appInstance,
      { experimentalAutoDetectLongPolling: true },
      firebaseConfig.firestoreDatabaseId || undefined
    );
  } catch {
    dbInstance = firebaseConfig.firestoreDatabaseId
      ? getFirestore(appInstance, firebaseConfig.firestoreDatabaseId)
      : getFirestore(appInstance);
  }
  googleProviderInstance = new GoogleAuthProvider();
  googleProviderInstance.setCustomParameters({ prompt: 'select_account' });
}

export const app = appInstance;
export const auth = authInstance as Auth;
export const db = dbInstance as Firestore;
export const googleProvider = googleProviderInstance as GoogleAuthProvider;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = authInstance?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  if (!dbInstance) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await getDocFromServer(doc(dbInstance, 'test', 'connection'));
      return true;
    } catch (error) {
      const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
      if (msg.includes('the client is offline') || msg.includes('unavailable')) {
        if (attempt === 0) {
          await new Promise((resolve) => window.setTimeout(resolve, 1500));
          continue;
        }
        console.warn('Firestore is temporarily unreachable. Will retry when network stabilizes.');
        return false;
      }
      // A permission-denied response confirms Firestore is reachable and rules are enforced.
      return true;
    }
  }
  return false;
}

export function isQuotaExceededError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.toLowerCase().includes('quota exceeded');
}
