import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updatePassword,
} from 'firebase/auth';
import defaultFirebaseConfig from '../../firebase-applet-config.json';

const env = import.meta.env as Record<string, string | undefined>;
const firebaseConfig = {
  apiKey: env['VITE_FIREBASE_API_KEY'] || defaultFirebaseConfig.apiKey,
  authDomain: env['VITE_FIREBASE_AUTH_DOMAIN'] || defaultFirebaseConfig.authDomain,
  projectId: env['VITE_FIREBASE_PROJECT_ID'] || defaultFirebaseConfig.projectId,
  storageBucket: env['VITE_FIREBASE_STORAGE_BUCKET'] || defaultFirebaseConfig.storageBucket,
  messagingSenderId: env['VITE_FIREBASE_MESSAGING_SENDER_ID'] || defaultFirebaseConfig.messagingSenderId,
  appId: env['VITE_FIREBASE_APP_ID'] || defaultFirebaseConfig.appId,
  measurementId: env['VITE_FIREBASE_MEASUREMENT_ID'] || defaultFirebaseConfig.measurementId,
};

export const API_BASE_URL = (env['VITE_API_BASE_URL'] || '').replace(/\/+$/, '');

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const signInWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email, password);
export const registerWithEmail = (email: string, password: string) =>
  createUserWithEmailAndPassword(auth, email, password);
export const sendResetEmail = (email: string) => sendPasswordResetEmail(auth, email);
export const changeAccountPassword = async (newPassword: string) => {
  if (!auth.currentUser) {
    throw new Error('You must be signed in to update your password.');
  }
  return updatePassword(auth.currentUser, newPassword);
};
export const logOut = () => signOut(auth);

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const target = API_BASE_URL && input.startsWith('/') ? `${API_BASE_URL}${input}` : input;
  return fetch(target, { ...init, headers });
}
