/**
 * ResQNet Frontend Local Demo-Access Gate
 * ---------------------------------------
 * Strictly frontend-only UI gate because server.js provides no auth endpoints.
 * - Never hardcodes real passwords or secrets.
 * - Never stores passwords in localStorage or sessionStorage.
 * - Does not block or alter Socket.IO, MQTT, or backend emergency endpoints.
 */
(function initDemoAuthGate() {
    const STORAGE_OPERATOR_KEY = "resqnet_demo_operator_id";
    const STORAGE_REMEMBER_KEY = "resqnet_demo_remember";
    const SESSION_ACTIVE_KEY = "resqnet_demo_gate_active";

    const gate = document.getElementById("loginGate");
    const form = document.getElementById("loginForm");
    const usernameInput = document.getElementById("loginUsername");
    const passwordInput = document.getElementById("loginPassword");
    const togglePassBtn = document.getElementById("togglePassword");
    const rememberCheckbox = document.getElementById("rememberOperator");
    const fillDemoBtn = document.getElementById("fillDemoOperator");
    const errorBox = document.getElementById("loginError");
    const activeOperatorName = document.getElementById("activeOperatorName");
    const logoutBtn = document.getElementById("logoutBtn");

    if (!gate || !form) return;

    function showError(msg) {
        if (!errorBox) return;
        errorBox.textContent = msg;
        errorBox.classList.remove("hidden");
    }

    function clearError() {
        if (!errorBox) return;
        errorBox.textContent = "";
        errorBox.classList.add("hidden");
    }

    function enterCommandCentre(operatorId) {
        if (activeOperatorName) {
            activeOperatorName.textContent = operatorId;
        }
        gate.classList.add("hidden");
        sessionStorage.setItem(SESSION_ACTIVE_KEY, "1");
        sessionStorage.setItem(STORAGE_OPERATOR_KEY, operatorId);
    }

    function exitCommandCentre() {
        sessionStorage.removeItem(SESSION_ACTIVE_KEY);
        localStorage.removeItem(STORAGE_REMEMBER_KEY);
        passwordInput.value = "";
        clearError();
        gate.classList.remove("hidden");
        usernameInput.focus();
    }

    // Restore remembered operator ID (never any password)
    const savedOperator = localStorage.getItem(STORAGE_OPERATOR_KEY);
    const wasRemembered = localStorage.getItem(STORAGE_REMEMBER_KEY) === "1";
    const hasSession = sessionStorage.getItem(SESSION_ACTIVE_KEY) === "1";

    if (savedOperator) {
        usernameInput.value = savedOperator;
    }

    if (wasRemembered && savedOperator) {
        rememberCheckbox.checked = true;
        enterCommandCentre(savedOperator);
    } else if (hasSession) {
        const sessionOp = sessionStorage.getItem(STORAGE_OPERATOR_KEY) || "Operator";
        enterCommandCentre(sessionOp);
    }

    // Show / Hide password toggle
    if (togglePassBtn && passwordInput) {
        togglePassBtn.addEventListener("click", () => {
            const isHidden = passwordInput.type === "password";
            passwordInput.type = isHidden ? "text" : "password";
            togglePassBtn.textContent = isHidden ? "Hide" : "Show";
            togglePassBtn.setAttribute(
                "aria-label",
                isHidden ? "Hide password" : "Show password"
            );
        });
    }

    // Quick-fill demo operator helper (user still submits form; no hardcoded real secrets)
    if (fillDemoBtn) {
        fillDemoBtn.addEventListener("click", () => {
            clearError();
            usernameInput.value = "rescue.operator@resqnet.local";
            passwordInput.value = "demo-session";
            usernameInput.focus();
        });
    }

    form.addEventListener("submit", event => {
        event.preventDefault();
        clearError();

        const rawUser = usernameInput.value.trim();
        const rawPass = passwordInput.value;

        if (rawUser.length < 3) {
            showError("Please enter a valid email or operator username (at least 3 characters).");
            usernameInput.focus();
            return;
        }

        if (rawUser.includes("@") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawUser)) {
            showError("Please enter a valid email format (e.g., operator@resqnet.local).");
            usernameInput.focus();
            return;
        }

        if (rawPass.trim().length < 4) {
            showError("Please enter a local session passcode of at least 4 characters.");
            passwordInput.focus();
            return;
        }

        // Only store non-sensitive operator ID; NEVER store password in localStorage
        if (rememberCheckbox.checked) {
            localStorage.setItem(STORAGE_OPERATOR_KEY, rawUser);
            localStorage.setItem(STORAGE_REMEMBER_KEY, "1");
        } else {
            localStorage.removeItem(STORAGE_OPERATOR_KEY);
            localStorage.removeItem(STORAGE_REMEMBER_KEY);
        }

        passwordInput.value = "";
        enterCommandCentre(rawUser);
    });

    if (logoutBtn) {
        logoutBtn.addEventListener("click", exitCommandCentre);
    }
})();
