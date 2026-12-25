"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  doc,
  getFirestore,
  onSnapshot,
  setDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import type { ListeningEvent, Playlist, Track, UserPreferences } from "./types";

export interface FirebaseCloudSnapshot {
  tracks?: Track[];
  favoriteIds?: string[];
  playlists?: Playlist[];
  events?: ListeningEvent[];
  preferences?: UserPreferences;
  updatedAt?: number;
}

const CUSTOM_CFG_KEY = "infinity_stream_firebase_cfg_v1";

function readFirebaseWebConfig(): Record<string, string> | null {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  if (apiKey && projectId) {
    return {
      apiKey,
      projectId,
      authDomain: authDomain || `${projectId}.firebaseapp.com`,
      ...(process.env.NEXT_PUBLIC_FIREBASE_APP_ID
        ? { appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID }
        : {}),
      ...(process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
        ? { messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID }
        : {}),
    };
  }
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(CUSTOM_CFG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, string>;
        if (parsed.apiKey && parsed.projectId) return parsed;
      }
    } catch {
      // Ignore malformed stored config
    }
  }
  return null;
}

let cachedApp: FirebaseApp | null = null;
let cachedDb: Firestore | null = null;

export function isFirebaseConfigured(): boolean {
  return Boolean(readFirebaseWebConfig());
}

export function getFirebaseProjectIdClient(): string {
  return readFirebaseWebConfig()?.projectId || "";
}

export function saveCustomFirebaseConfig(cfg: Record<string, string> | null): void {
  if (typeof window === "undefined") return;
  if (!cfg) {
    window.localStorage.removeItem(CUSTOM_CFG_KEY);
  } else {
    window.localStorage.setItem(CUSTOM_CFG_KEY, JSON.stringify(cfg));
  }
  cachedApp = null;
  cachedDb = null;
}

function ensureFirebase(): { app: FirebaseApp; db: Firestore } | null {
  const cfg = readFirebaseWebConfig();
  if (!cfg) return null;
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApp() : initializeApp(cfg);
  }
  if (!cachedDb) {
    cachedDb = getFirestore(cachedApp);
  }
  return { app: cachedApp, db: cachedDb };
}

export function observeCloudAuth(cb: (user: User | null) => void): () => void {
  const fb = ensureFirebase();
  if (!fb) {
    cb(null);
    return () => {};
  }
  const auth = getAuth(fb.app);
  return onAuthStateChanged(auth, cb);
}

export async function signInCloudGoogle(): Promise<User | null> {
  const fb = ensureFirebase();
  if (!fb) throw new Error("Firebase web config is not configured yet.");
  const auth = getAuth(fb.app);
  const res = await signInWithPopup(auth, new GoogleAuthProvider());
  return res.user;
}

export async function signInCloudEmail(email: string, password: string): Promise<User | null> {
  const fb = ensureFirebase();
  if (!fb) throw new Error("Firebase web config is not configured yet.");
  const auth = getAuth(fb.app);
  const res = await signInWithEmailAndPassword(auth, email.trim(), password);
  return res.user;
}

export async function signUpCloudEmail(
  email: string,
  password: string,
  displayName?: string,
): Promise<User | null> {
  const fb = ensureFirebase();
  if (!fb) throw new Error("Firebase web config is not configured yet.");
  const auth = getAuth(fb.app);
  const res = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName?.trim() && res.user) {
    await updateProfile(res.user, { displayName: displayName.trim().slice(0, 60) }).catch(() => {});
  }
  return res.user;
}

export async function resetCloudPassword(email: string): Promise<void> {
  const fb = ensureFirebase();
  if (!fb) throw new Error("Firebase web config is not configured yet.");
  const auth = getAuth(fb.app);
  await sendPasswordResetEmail(auth, email.trim());
}

export async function getCloudIdToken(): Promise<string | null> {
  const fb = ensureFirebase();
  if (!fb) return null;
  const user = getAuth(fb.app).currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export async function signOutCloud(): Promise<void> {
  const fb = ensureFirebase();
  if (!fb) return;
  await signOut(getAuth(fb.app));
}

export function subscribeCloudLibrary(
  uid: string,
  onSnap: (snap: FirebaseCloudSnapshot) => void,
): Unsubscribe {
  const fb = ensureFirebase();
  if (!fb || !uid) return () => {};
  const ref = doc(fb.db, "users", uid, "musicflow", "library_v2");
  return onSnapshot(
    ref,
    (docSnap) => {
      if (docSnap.exists()) {
        onSnap(docSnap.data() as FirebaseCloudSnapshot);
      }
    },
    () => {
      // Fall back silently to local IndexedDB
    },
  );
}

export async function pushCloudLibrarySnapshot(
  uid: string,
  payload: FirebaseCloudSnapshot,
): Promise<void> {
  const fb = ensureFirebase();
  if (!fb || !uid) return;
  const ref = doc(fb.db, "users", uid, "musicflow", "library_v2");
  await setDoc(
    ref,
    {
      tracks: (payload.tracks ?? []).slice(0, 250),
      favoriteIds: payload.favoriteIds ?? [],
      playlists: payload.playlists ?? [],
      events: (payload.events ?? []).slice(0, 200),
      ...(payload.preferences ? { preferences: payload.preferences } : {}),
      updatedAt: Date.now(),
    },
    { merge: true },
  );
}
