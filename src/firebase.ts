import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const activeFirebaseProjectId = firebaseConfig.projectId;
export const activeFirestoreDatabaseId = firebaseConfig.firestoreDatabaseId;

export const CALENDAR_EVENTS_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

const googleProvider = new GoogleAuthProvider();
googleProvider.addScope(CALENDAR_EVENTS_SCOPE);
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Keep Google OAuth access token strictly in JS memory (never localStorage/sessionStorage)
let inMemoryGoogleAccessToken: string | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    inMemoryGoogleAccessToken = null;
  }
});

export function getGoogleAccessToken(): string | null {
  return inMemoryGoogleAccessToken;
}

export function clearGoogleAccessToken(): void {
  inMemoryGoogleAccessToken = null;
}

export async function signInWithGoogle(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    inMemoryGoogleAccessToken = credential.accessToken;
  }
  return {
    user: result.user,
    accessToken: inMemoryGoogleAccessToken,
  };
}

export async function logoutFirebaseUser(): Promise<void> {
  inMemoryGoogleAccessToken = null;
  await signOut(auth);
}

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
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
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
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

void testConnection();

export function sanitizeFirestoreId(raw: string, maxLen = 64): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, maxLen);
  return cleaned || `id_${Date.now()}`;
}

export function truncateForBlueprint(value: unknown, maxLen: number): string {
  return String(value ?? '').slice(0, maxLen);
}

export { serverTimestamp };
