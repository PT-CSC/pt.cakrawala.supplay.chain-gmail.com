import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(
  app,
  {
    experimentalAutoDetectLongPolling: true,
    ignoreUndefinedProperties: true,
  },
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'pt.cakrawala.supplay.chain@gmail.com';

let cloudServiceBlocked = false;
let cloudServiceBlockedWarned = false;

export const CLOUD_SERVICE_BLOCKED_MESSAGE =
  'Akses layanan Firebase/Google Cloud pada proyek ini sedang ditolak oleh Google (permission-denied-on-the-service). Data tetap aman tersimpan di server & browser.';

export function isCloudServiceBlocked(): boolean {
  return cloudServiceBlocked;
}

export function isCloudServiceDeniedError(error: unknown): boolean {
  if (!error) return false;
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code || '')
    : '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'auth/permission-denied-on-the-service' ||
    code === 'auth/permission-denied-on-the-service.' ||
    /permission-denied-on-the-service|permission denied on the service|access_denied.*(securetoken|identitytoolkit|firestore)/i.test(
      `${code} ${msg}`
    )
  );
}

export function markCloudServiceBlocked(reason?: unknown): void {
  cloudServiceBlocked = true;
  if (!cloudServiceBlockedWarned) {
    cloudServiceBlockedWarned = true;
    const detail = reason instanceof Error ? reason.message : reason ? String(reason) : '';
    console.warn(
      'Layanan Firebase/Google Cloud menolak akses (permission-denied-on-the-service). Sinkronisasi cloud dijeda otomatis agar aplikasi tetap cepat; data aman di server & browser.',
      detail ? `Detail: ${detail}` : ''
    );
  }
  // Halt Firestore's background backoff loop against securetoken/firestore
  void disableNetwork(db).catch(() => {
    // Ignore disableNetwork failures silently
  });
}

export async function resetCloudServiceBlock(): Promise<void> {
  cloudServiceBlocked = false;
  cloudServiceBlockedWarned = false;
  try {
    await enableNetwork(db);
  } catch {
    // Ignore enableNetwork failures — subsequent request will report actual status
  }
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

export function isFirestoreOfflineError(error: unknown): boolean {
  if (!error) return false;
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code || '')
    : '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    /client is offline|unavailable|network request failed|could not reach cloud firestore/i.test(msg)
  );
}

export function isTransientCloudError(error: unknown): boolean {
  if (isCloudServiceDeniedError(error) || isFirestoreOfflineError(error)) return true;
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code || '')
    : '';
  const msg = error instanceof Error ? error.message : String(error);
  return code === 'deadline-exceeded' || /timeout|deadline-exceeded|aborted/i.test(msg);
}

export function withCloudTimeout<T>(promise: Promise<T>, label: string, ms = 10_000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Koneksi Cloud Firestore timeout saat ${label}. Data tetap tersimpan di server & browser.`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function isDocNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err);
  return code === 'not-found' || /no document to update|not-found/i.test(msg);
}

/**
 * Fast write path: try updateDoc directly (avoids a preliminary getDoc read round-trip),
 * and fall back to setDoc only when the document does not exist yet.
 */
export async function upsertDocFast(
  ref: ReturnType<typeof doc>,
  uid: string,
  createOnlyFields: Record<string, unknown>,
  updateFields: Record<string, unknown>
): Promise<void> {
  try {
    await updateDoc(ref, {
      ...updateFields,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isDocNotFoundError(err)) {
      await setDoc(ref, {
        ownerId: uid,
        ...createOnlyFields,
        ...updateFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }
    throw err;
  }
}

export async function retryOnceWhenOnline<T>(fn: () => Promise<T>, delayMs = 700): Promise<T> {
  if (cloudServiceBlocked) {
    throw new Error(CLOUD_SERVICE_BLOCKED_MESSAGE);
  }
  try {
    return await fn();
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      throw error;
    }
    if (!isFirestoreOfflineError(error)) throw error;
    try {
      await enableNetwork(db);
    } catch {
      // Ignore enableNetwork errors and proceed with single retry
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    try {
      return await fn();
    } catch (retryError) {
      if (isCloudServiceDeniedError(retryError)) {
        markCloudServiceBlocked(retryError);
      }
      throw retryError;
    }
  }
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isCloudServiceDeniedError(error)) {
      markCloudServiceBlocked(error);
      return;
    }
    if (isFirestoreOfflineError(error)) {
      try {
        await enableNetwork(db);
        await new Promise((resolve) => setTimeout(resolve, 900));
        await getDocFromServer(doc(db, 'test', 'connection'));
        return;
      } catch (retryError) {
        if (isCloudServiceDeniedError(retryError)) {
          markCloudServiceBlocked(retryError);
          return;
        }
        if (retryError instanceof Error && retryError.message.includes('the client is offline')) {
          console.warn('Koneksi Firestore sedang offline sementara — sistem tetap berjalan dengan cache lokal.');
        }
      }
    }
  }
}

void testConnection();

export const BOOTSTRAPPED_EXECUTIVE_EMAILS = [
  'pt.cakrawala.supplay.chain@gmail.com',
  'lisuryasaputra1997@gmail.com',
  'licandrasatria.official@gmail.com',
] as const;

export function isBootstrappedAdminUser(user: User | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
}

export function isAuthorizedCloudExecutive(user: User | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  const email = user.email.trim().toLowerCase();
  return (BOOTSTRAPPED_EXECUTIVE_EMAILS as readonly string[]).includes(email);
}

export async function signInCloudWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutCloud(): Promise<void> {
  await signOut(auth);
}

export function subscribeCloudAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}
