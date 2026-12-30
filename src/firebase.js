import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getFirestore,
  onSnapshot,
  query,
  setDoc,
  where
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId ?? null,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email
        })) || []
    }
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneUrl() {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export function isEmbeddedIframe() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGoogle() {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return null;
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser() {
  await signOut(auth);
}

export function observeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export function subscribeUserScans(uid, onData, onError) {
  const q = query(
    collection(db, 'scans'),
    where('ownerId', '==', uid)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'scans');
      } catch (wrapped) {
        onError?.(wrapped);
      }
    }
  );
}

export async function saveScanToCloud(scanPayload) {
  let user = auth.currentUser;
  if (!user) {
    user = await signInWithGoogle();
    if (!user) return null;
  }

  const nowIso = new Date().toISOString();
  const docData = {
    ownerId: user.uid,
    objectName: String(scanPayload.objectName || 'Vật thể đã quét').slice(0, 120),
    category: String(scanPayload.category || 'Đo lường chung').slice(0, 60),
    widthMm: Number(scanPayload.widthMm) || 0.1,
    heightMm: Number(scanPayload.heightMm) || 0.1,
    depthMm: Number(scanPayload.depthMm) || 0,
    areaCm2: Number(scanPayload.areaCm2) || 0,
    volumeCm3: Number(scanPayload.volumeCm3) || 0,
    accuracyPct: Number(scanPayload.accuracyPct) || 98,
    uncertaintyMm: Number(scanPayload.uncertaintyMm) || 0.5,
    sensorMode: String(scanPayload.sensorMode || 'camera-homography').slice(0, 40),
    devicePlatform: String(scanPayload.devicePlatform || 'android').slice(0, 20),
    referenceType: String(scanPayload.referenceType || 'iso-card').slice(0, 60),
    unit: ['mm', 'cm', 'in'].includes(scanPayload.unit) ? scanPayload.unit : 'mm',
    aiSummary: String(scanPayload.aiSummary || '').slice(0, 600),
    notes: String(scanPayload.notes || '').slice(0, 500),
    thumbnailDataUrl:
      typeof scanPayload.thumbnailDataUrl === 'string'
        ? scanPayload.thumbnailDataUrl.slice(0, 155000)
        : '',
    createdAt: nowIso,
    updatedAt: nowIso
  };

  try {
    const ref = await addDoc(collection(db, 'scans'), docData);
    return { id: ref.id, ...docData };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'scans');
  }
}

export async function deleteScanFromCloud(scanId) {
  if (!auth.currentUser) throw new Error('Cần đăng nhập để xóa bản ghi.');
  try {
    await deleteDoc(doc(db, 'scans', scanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `scans/${scanId}`);
  }
}

export function subscribeUserCalibration(uid, onData, onError) {
  const q = query(collection(db, 'calibrations'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const first = snapshot.docs[0];
      onData(first ? { id: first.id, ...first.data() } : null);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'calibrations');
      } catch (wrapped) {
        onError?.(wrapped);
      }
    }
  );
}

export async function saveCalibrationToCloud(profile) {
  let user = auth.currentUser;
  if (!user) {
    user = await signInWithGoogle();
    if (!user) return null;
  }

  const docId = `cal_${user.uid}`;
  const factor = Math.max(0.8, Math.min(1.2, Number(profile.scaleCorrectionFactor) || 1.0));
  const payload = {
    ownerId: user.uid,
    deviceLabel: String(profile.deviceLabel || 'Mobile Scanner').slice(0, 80),
    platform: ['ios', 'android', 'desktop'].includes(profile.platform) ? profile.platform : 'android',
    hasLidar: Boolean(profile.hasLidar),
    scaleCorrectionFactor: Number(factor.toFixed(4)),
    defaultReference: String(profile.defaultReference || 'iso-card').slice(0, 40),
    preferredUnit: ['mm', 'cm', 'in'].includes(profile.preferredUnit) ? profile.preferredUnit : 'mm',
    updatedAt: new Date().toISOString()
  };

  try {
    await setDoc(doc(db, 'calibrations', docId), payload, { merge: false });
    return { id: docId, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `calibrations/${docId}`);
  }
}
