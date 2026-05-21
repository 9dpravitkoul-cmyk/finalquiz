import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getDatabase,
  ref,
  set,
  get,
  update,
  push,
  remove
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyAg77kL8sTVFWaEygOg-wrksG-ldTOiZak",
  authDomain: "quizplatform-fc770.firebaseapp.com",
  databaseURL: "https://quizplatform-fc770-default-rtdb.firebaseio.com",
  projectId: "quizplatform-fc770",
  storageBucket: "quizplatform-fc770.firebasestorage.app",
  messagingSenderId: "667742131344",
  appId: "1:667742131344:web:fdd1ee78caf79fd56e3415"
};

console.log("[db.js] Initializing Firebase app...");
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
console.log("[db.js] Firebase initialized");

async function dbSet(path, value) {
  console.log("[db.js] set() start:", path);
  await set(ref(db, path), value);
  console.log("[db.js] set() success:", path);
}

async function dbUpdate(path, value) {
  console.log("[db.js] update() start:", path);
  await update(ref(db, path), value);
  console.log("[db.js] update() success:", path);
}

async function dbGet(path) {
  console.log("[db.js] get() start:", path);
  const snapshot = await get(ref(db, path));
  const value = snapshot.exists() ? snapshot.val() : null;
  console.log("[db.js] get() success:", path, "exists:", snapshot.exists());
  return value;
}

async function dbRemove(path) {
  console.log("[db.js] remove() start:", path);
  await remove(ref(db, path));
  console.log("[db.js] remove() success:", path);
}

function dbPush(path) {
  console.log("[db.js] push() key generate:", path);
  return push(ref(db, path));
}

export {
  app,
  auth,
  db,
  ref,
  set,
  get,
  update,
  push,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  dbSet,
  dbUpdate,
  dbGet,
  dbPush,
  dbRemove
};
