import {initializeApp, getApps, type FirebaseApp} from 'firebase/app';
import {getAuth, GoogleAuthProvider, type Auth} from 'firebase/auth';
import {doc, getDocFromServer, getFirestore, type Firestore} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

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

export const isFirebaseConfigured = Boolean(
  firebaseConfig?.projectId &&
    firebaseConfig?.apiKey &&
    firebaseConfig?.firestoreDatabaseId &&
    firebaseConfig.projectId !== 'remixed-project-id'
);

const app: FirebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);
export const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

export function getFirebaseConfigInfo() {
  return {
    configured: isFirebaseConfigured,
    projectId: firebaseConfig?.projectId ?? '',
    databaseId: firebaseConfig?.firestoreDatabaseId ?? '',
    authDomain: firebaseConfig?.authDomain ?? '',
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

let connectionTested = false;

export async function testFirestoreConnection(): Promise<{ok: boolean; message: string}> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return {
      ok: true,
      message: `Connexion Firestore active (${firebaseConfig.projectId}).`,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return {
        ok: false,
        message: 'Client Firestore hors ligne. Vérifiez votre réseau ou la configuration Firebase.',
      };
    }
    if (msg.toLowerCase().includes('missing or insufficient permissions')) {
      // Le catch-all de sécurité refuse test/connection : la base répond bien.
      return {
        ok: true,
        message: `Firestore joignable et règles de sécurité actives (${firebaseConfig.projectId}).`,
      };
    }
    return {
      ok: false,
      message: msg,
    };
  }
}

export function runStartupConnectionCheck(): void {
  if (connectionTested || !isFirebaseConfigured) return;
  connectionTested = true;
  void testFirestoreConnection();
}
