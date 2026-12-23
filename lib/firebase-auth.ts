import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, connectAuthEmulator } from 'firebase/auth';

// Kept apart from Firestore (lib/firebase.ts), which is large and not needed to sign in or call /api/room

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

// Initialize Firebase
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Local emulators for the e2e tests (see playwright.config.ts); never set in production
if (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}

let signInInFlight: Promise<string> | null = null;

/**
 * Sign in anonymously and return the Firebase UID. Concurrent callers share one sign-in;
 * otherwise each would create its own anonymous user and the page could track a different
 * user from the one its API calls are made as.
 */
export const ensureAnonymousAuth = (): Promise<string> => {
  signInInFlight ??= (async () => {
    // Wait for Firebase Auth to restore persisted state before checking currentUser
    await auth.authStateReady();
    if (auth.currentUser) return auth.currentUser.uid;
    const { user } = await signInAnonymously(auth);
    return user.uid;
  })().finally(() => {
    signInInFlight = null;
  });
  return signInInFlight;
};
