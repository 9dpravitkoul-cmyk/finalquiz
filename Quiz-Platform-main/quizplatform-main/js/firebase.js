import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getDatabase, ref, set } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyAg77kL8sTVFWaEygOg-wrksG-ldTOiZak",
  authDomain: "quizplatform-fc770.firebaseapp.com",
  databaseURL: "https://quizplatform-fc770-default-rtdb.firebaseio.com",
  projectId: "quizplatform-fc770",
  storageBucket: "quizplatform-fc770.firebasestorage.app",
  messagingSenderId: "667742131344",
  appId: "1:667742131344:web:fdd1ee78caf79fd56e3415",
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

console.log("[firebase.js] Firebase app initialized:", app.name);
console.log("[firebase.js] Realtime Database initialized");

export { db, ref, set };
