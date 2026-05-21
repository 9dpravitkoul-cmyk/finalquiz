import {
  auth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  dbGet,
  dbSet
} from "./db.js";

const SUPERADMIN_EMAIL = "9dpravitkoul@gmail.com";
const SUPERADMIN_PASSWORD = "Pavit@221";
const STORAGE_PREFIX = "menti_mentor_local_v1";
const USERS_KEY = `${STORAGE_PREFIX}_users`;
const SESSION_KEY = `${STORAGE_PREFIX}_session`;

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_error) {
    return fallback;
  }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function formatRole(role) {
  if (role === "superadmin") return "Super Admin";
  if (role === "admin") return "Admin";
  return "User";
}

function setMessage(element, text, isError = false) {
  if (!element) return;
  element.textContent = text;
  element.style.color = isError ? "var(--danger)" : "var(--muted)";
}

function formatAuthError(error, context = "login") {
  const code = String(error?.code || "").trim();

  if (code === "auth/configuration-not-found") {
    return "Firebase Authentication is not configured. Open Firebase Console > Authentication, click Get started, and enable Email/Password sign-in.";
  }

  if (code === "auth/operation-not-allowed") {
    return "Email/Password login is disabled in Firebase. Enable it from Authentication > Sign-in method.";
  }

  if (code === "auth/invalid-api-key") {
    return "Firebase API key is invalid. Check firebase config in js/db.js.";
  }

  if (code === "auth/app-not-authorized") {
    return "This app domain is not authorized in Firebase Auth settings. Add your current domain in Authentication > Settings > Authorized domains.";
  }

  if (code === "auth/invalid-credential" || code === "auth/invalid-login-credentials") {
    return context === "signup"
      ? "Could not create account with provided credentials."
      : "Invalid email or password.";
  }

  return error?.message || (context === "signup" ? "Signup failed." : "Login failed.");
}

function syncLocalSession({ uid, email, role, name }) {
  console.log("[auth.js] syncLocalSession() start:", { uid, email, role });
  const users = readJson(USERS_KEY, []);
  const existingIndex = users.findIndex((entry) => entry.id === uid);
  const mergedUser = {
    id: uid,
    email,
    name: name || (role === "superadmin" ? "Super Admin" : "User"),
    role,
    createdAt: users[existingIndex]?.createdAt || new Date().toISOString()
  };

  if (existingIndex >= 0) users[existingIndex] = mergedUser;
  else users.push(mergedUser);

  writeJson(USERS_KEY, users);
  writeJson(SESSION_KEY, { id: uid });
  localStorage.setItem("userEmail", email);
  localStorage.setItem("userRole", role);
  console.log("[auth.js] syncLocalSession() success");
}

function getSignupRole() {
  const params = new URLSearchParams(window.location.search);
  return params.get("role") === "admin" ? "admin" : "user";
}

function getLoginRole() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("portal") === "superadmin") return "superadmin";
  return params.get("role") === "admin" ? "admin" : "user";
}

function redirectByRole(role) {
  if (role === "superadmin") {
    window.location.href = "./superadmin.html";
    return;
  }
  if (role === "admin") {
    window.location.href = "./admin.html";
    return;
  }
  window.location.href = "./join.html";
}

export async function saveUserRole(uid, role, email = "") {
  console.log("[auth.js] saveUserRole() start:", { uid, role });
  await dbSet(`users/${uid}`, { email, role });
  console.log("[auth.js] saveUserRole() success:", { uid, role });
  return role;
}

export async function requestAdminApproval(userData) {
  const payload = {
    name: String(userData?.name || "").trim(),
    email: String(userData?.email || "").trim().toLowerCase(),
    role: "admin",
    status: "pending",
    createdAt: new Date().toISOString()
  };

  console.log("[auth.js] requestAdminApproval() start:", { uid: userData?.uid, email: payload.email });
  await dbSet(`adminRequests/${userData.uid}`, payload);
  console.log("[auth.js] requestAdminApproval() success:", { uid: userData?.uid, path: `adminRequests/${userData.uid}` });
  return payload;
}

export async function getUserRole(uid) {
  console.log("[auth.js] getUserRole() start:", { uid });
  const userData = await dbGet(`users/${uid}`);
  const role = userData?.role || null;
  console.log("[auth.js] getUserRole() result:", { uid, role });
  return role;
}

export async function signup(email, password, role = "user", name = "") {
  console.log("[auth.js] signup() start:", { email, role, name });
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const safeRole = role === "admin" ? "admin" : "user";
  const finalRole = normalizedEmail === SUPERADMIN_EMAIL ? "superadmin" : safeRole;
  const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
  const uid = credential.user.uid;

  if (finalRole === "admin") {
    await requestAdminApproval({ uid, name, email: normalizedEmail });
    await signOut(auth);
    console.log("[auth.js] signup() admin request submitted:", { uid, role: finalRole });
    return { uid, email: normalizedEmail, role: finalRole, status: "pending" };
  }

  await saveUserRole(uid, finalRole, normalizedEmail);
  console.log("[auth.js] signup() success:", { uid, finalRole });
  return { uid, email: normalizedEmail, role: finalRole, status: "approved" };
}

export async function login(email, password) {
  console.log("[auth.js] login() start:", { email });
  const normalizedEmail = String(email || "").trim().toLowerCase();

  if (normalizedEmail === SUPERADMIN_EMAIL) {
    if (password !== SUPERADMIN_PASSWORD) {
      throw new Error("Invalid superadmin email or password.");
    }

    return {
      uid: "superadmin-local",
      email: normalizedEmail,
      role: "superadmin",
      name: "Super Admin"
    };
  }

  const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
  const uid = credential.user.uid;
  let role = await getUserRole(uid);

  if (!role) {
    const adminRequest = await dbGet(`adminRequests/${uid}`);
    console.log("[auth.js] login() adminRequests lookup:", { uid, requestStatus: adminRequest?.status || null });
    if (adminRequest?.status === "pending") {
      throw new Error("Your admin account is pending superadmin approval.");
    }
  }

  if (normalizedEmail === SUPERADMIN_EMAIL && role !== "superadmin") {
    role = await saveUserRole(uid, "superadmin", normalizedEmail);
    console.log("[auth.js] login() elevated to superadmin");
  }

  if (!role) {
    role = normalizedEmail === SUPERADMIN_EMAIL ? "superadmin" : "user";
    await saveUserRole(uid, role, normalizedEmail);
  }

  console.log("[auth.js] login() success:", { uid, role });
  return { uid, email: normalizedEmail, role };
}

export async function logout() {
  console.log("[auth.js] logout() start");
  await signOut(auth);
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem("userEmail");
  localStorage.removeItem("userRole");
  console.log("[auth.js] logout() success");
}

function setupSignupPage() {
  const form = document.getElementById("signupForm");
  const message = document.getElementById("signupMessage");
  const title = document.getElementById("signupTitle");
  const eyebrow = document.getElementById("signupEyebrow");
  const intro = document.getElementById("signupIntro");
  const submitButton = document.getElementById("signupSubmitBtn");
  const flowSummaryTitle = document.getElementById("signupFlowSummaryTitle");
  const flowSummaryBody = document.getElementById("signupFlowSummaryBody");
  const roleBadge = document.getElementById("signupRoleBadge");
  const switchLink = document.getElementById("signupSwitchLink");
  const roleInput = document.getElementById("signupRole");
  const roleTabs = [...document.querySelectorAll("#signupRoleTabs .role-toggle")];
  const roleFromUrl = getSignupRole();

  function applySignupRole(role) {
    const safeRole = role === "admin" ? "admin" : "user";
    if (roleInput) roleInput.value = safeRole;

    roleTabs.forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.role === safeRole);
    });

    if (eyebrow) eyebrow.textContent = safeRole === "admin" ? "Admin approval request" : "Create access";
    if (title) title.textContent = safeRole === "admin" ? "Request admin access" : "Create your user account";
    if (intro) intro.textContent = safeRole === "admin"
      ? "Create credentials and send your request to superadmin for approval."
      : "Register with email and password for direct user access.";
    if (submitButton) submitButton.textContent = safeRole === "admin" ? "Request Admin Approval" : "Sign up";
    if (flowSummaryTitle) flowSummaryTitle.textContent = "Firebase Auth flow";
    if (flowSummaryBody) flowSummaryBody.textContent = safeRole === "admin"
      ? "Creates Firebase Auth account and writes pending request in adminRequests/{uid}."
      : "Creates Firebase Auth account and writes user profile in users/{uid}.";
    if (roleBadge) roleBadge.textContent = formatRole(safeRole);
    if (switchLink) {
      switchLink.href = safeRole === "admin" ? "./signup.html?role=user" : "./signup.html?role=admin";
      switchLink.textContent = safeRole === "admin" ? "Switch to user signup" : "Need admin access instead?";
    }
  }

  roleTabs.forEach((tab) => {
    tab.addEventListener("click", () => applySignupRole(tab.dataset.role || "user"));
  });

  applySignupRole(roleFromUrl);

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = document.getElementById("signupName")?.value?.trim() || "";
    const email = document.getElementById("signupEmail")?.value?.trim().toLowerCase() || "";
    const password = document.getElementById("signupPassword")?.value || "";
    const role = roleInput?.value || "user";

    if (!name || !email || !password) {
      setMessage(message, "Please complete all required fields.", true);
      return;
    }

    if (password.length < 6) {
      setMessage(message, "Password must be at least 6 characters long.", true);
      return;
    }

    try {
      setMessage(message, "Creating account...");
      const profile = await signup(email, password, role, name);
      if (profile.role === "admin" && profile.status === "pending") {
        setMessage(message, "Admin request submitted successfully. Wait for superadmin approval before login.");
        setTimeout(() => {
          window.location.href = "./login.html?role=admin";
        }, 900);
        return;
      }

      syncLocalSession({ ...profile, name });
      setMessage(message, `Signup successful as ${formatRole(profile.role)}. Redirecting...`);
      redirectByRole(profile.role);
    } catch (error) {
      console.error("[auth.js] signup page error:", error);
      setMessage(message, formatAuthError(error, "signup"), true);
    }
  });
}

function setupLoginPage() {
  const form = document.getElementById("loginForm");
  const message = document.getElementById("authMessage");
  const title = document.getElementById("loginTitle");
  const intro = document.getElementById("loginIntro");
  const helper = document.getElementById("loginHelper");
  const roleInput = document.getElementById("loginRole");
  const roleTabs = [...document.querySelectorAll(".role-toggle")];
  const portalRole = getLoginRole();
  const roleTabsWrapper = document.getElementById("roleTabs");
  const authLinks = document.getElementById("loginAuxLinks");

  if (portalRole === "superadmin") {
    if (title) title.textContent = "Super admin login";
    if (intro) intro.textContent = "Sign in with your superadmin email/password.";
    if (helper) helper.textContent = `Use ${SUPERADMIN_EMAIL} / ${SUPERADMIN_PASSWORD}.`;
    roleTabsWrapper?.classList.add("hidden-block");
    authLinks?.classList.add("hidden-block");
  }

  if (roleInput) roleInput.value = portalRole;

  roleTabs.forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.role === portalRole);
    tab.addEventListener("click", () => {
      roleTabs.forEach((entry) => entry.classList.remove("active"));
      tab.classList.add("active");
      if (roleInput) roleInput.value = tab.dataset.role || "user";
    });
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.getElementById("loginEmail")?.value?.trim().toLowerCase() || "";
    const password = document.getElementById("loginPassword")?.value || "";
    const selectedRole = roleInput?.value || "user";

    if (!email || !password) {
      setMessage(message, "Please enter your email and password.", true);
      return;
    }

    try {
      setMessage(message, "Signing in...");
      const profile = await login(email, password);
      if (selectedRole !== profile.role) {
        setMessage(message, `This account is ${formatRole(profile.role)}. Choose matching portal.`, true);
        return;
      }

      syncLocalSession(profile);
      setMessage(message, "Login successful. Redirecting...");
      redirectByRole(profile.role);
    } catch (error) {
      console.error("[auth.js] login page error:", error);
      setMessage(message, formatAuthError(error, "login"), true);
    }
  });
}

function initAuthPages() {
  const page = document.body?.dataset?.page;
  console.log("[auth.js] initAuthPages:", page);
  if (page === "signup") setupSignupPage();
  if (page === "login") setupLoginPage();
}

initAuthPages();
