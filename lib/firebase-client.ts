// Browser side. These values are public by design; access is limited by Firestore rules.
import { getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const configured = Boolean(config.apiKey && config.projectId);

const app = () => getApps()[0] ?? initializeApp(config);
export const auth = () => getAuth(app());
export const db = () => getFirestore(app());
