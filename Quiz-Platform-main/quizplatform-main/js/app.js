import { initializeAppData } from "./data.js";
import { db, ref, set } from "./firebase.js";

console.log("[app.js] Module loaded");
initializeAppData();
console.log("[app.js] App data initialized");

console.log("[app.js] Starting Firebase test write...");

set(ref(db, "test/1"), {
  message: "Hello Firebase"
})
  .then(() => {
    console.log("[app.js] Firebase test write successful at test/1");
  })
  .catch((error) => {
    console.error("[app.js] Firebase test write failed:", error);
  });
