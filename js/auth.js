// Firebase Auth + Firestore, loaded from Google's CDN only if you've filled in firebase-config.js.
import { store } from "./store.js";
import { firebaseConfig } from "./firebase-config.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
export const configured = !!firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("PASTE");

let A = null; // firebase-auth module
let auth = null;
let user = null;
let ready = false;
const listeners = new Set();
const notify = () => listeners.forEach((f) => f());

export const currentUser = () => user;
export const isReady = () => ready;
export const onAuthChange = (f) => { listeners.add(f); return () => listeners.delete(f); };

export async function initAuth() {
  if (!configured) { ready = true; return; }
  try {
    const [appM, authM, fsM] = await Promise.all([
      import(SDK + "firebase-app.js"),
      import(SDK + "firebase-auth.js"),
      import(SDK + "firebase-firestore.js"),
    ]);
    A = authM;
    const app = appM.initializeApp(firebaseConfig);
    auth = authM.getAuth(app);
    const db = fsM.getFirestore(app);

    authM.onAuthStateChanged(auth, async (u) => {
      user = u;
      if (u) {
        const ref = fsM.doc(db, "users", u.uid);
        const save = (s) => fsM.setDoc(ref, { json: JSON.stringify(s), updatedAt: Date.now() });
        try {
          const snap = await fsM.getDoc(ref);
          if (snap.exists()) store.mergeIn(JSON.parse(snap.data().json));
          await save(store.get());
          store.setCloud({ save });
        } catch (e) {
          console.error("Cloud sync failed", e);
          store.setCloud(null);
        }
      } else {
        store.setCloud(null);
      }
      ready = true;
      notify();
    });
  } catch (e) {
    console.error("Firebase failed to load", e);
    ready = true;
    notify();
  }
}

const need = () => { if (!auth) throw new Error("Accounts aren't set up yet. See docs/FIREBASE_SETUP.md."); };
export const signUp = (email, pw) => { need(); return A.createUserWithEmailAndPassword(auth, email, pw); };
export const signIn = (email, pw) => { need(); return A.signInWithEmailAndPassword(auth, email, pw); };
export const signInGoogle = () => { need(); return A.signInWithPopup(auth, new A.GoogleAuthProvider()); };
export const resetPassword = (email) => { need(); return A.sendPasswordResetEmail(auth, email); };
export const signOutUser = () => { need(); return A.signOut(auth); };
