/**
 * ResQNet View Navigation & Hash Router
 * Preserves live Socket.IO session across all views without page reload.
 */
(function initNavigation() {
    const VIEW_META = {
        dashboard: {
            eyebrow: "AIOT DISASTER MONITORING SYSTEM",
            title: "Command Centre",
            subtitle: "Real-time sensor monitoring, Weighted Activity Evidence Score fusion, and rescue prioritization"
        },
        simulation: {
            eyebrow: "LIVE DIGITAL TWIN & SANDBOX",
            title: "Interactive Building Simulation",
            subtitle: "Multi-storey damaged-structure visualization driven by live Node 3 MQTT telemetry"
        },
        about: {
            eyebrow: "TECHNICAL & SCIENTIFIC DOCUMENTATION",
            title: "About ResQNet",
            subtitle: "Verified firmware scoring logic, sensor hardware, ESP-NOW/MQTT architecture, and prototype scope"
        },
        architecture: {
            eyebrow: "SYSTEM TOPOLOGY & TELEMETRY INSPECTOR",
            title: "System Architecture",
            subtitle: "Dual-layer ESP-NOW + EMQX Cloud MQTT communication pipeline and live JSON inspector"
        }
    };

    const navButtons = document.querySelectorAll(".nav-item[data-view]");
    const jumpButtons = document.querySelectorAll("[data-jump-view]");
    const panels = document.querySelectorAll(".view-panel");
    const sidebar = document.getElementById("appSidebar");
    const mobileMenuBtn = document.getElementById("mobileMenuBtn");

    const eyebrowEl = document.getElementById("pageEyebrow");
    const titleEl = document.getElementById("pageTitle");
    const subtitleEl = document.getElementById("pageSubtitle");

    function switchView(viewName, updateHash = true) {
        const target = VIEW_META[viewName] ? viewName : "dashboard";

        panels.forEach(panel => {
            panel.classList.toggle("active", panel.id === `view-${target}`);
        });

        navButtons.forEach(btn => {
            btn.classList.toggle("active", btn.dataset.view === target);
        });

        const meta = VIEW_META[target];
        if (eyebrowEl) eyebrowEl.textContent = meta.eyebrow;
        if (titleEl) titleEl.textContent = meta.title;
        if (subtitleEl) subtitleEl.textContent = meta.subtitle;

        if (updateHash && window.location.hash !== `#${target}`) {
            history.replaceState(null, "", `#${target}`);
        }

        if (sidebar) {
            sidebar.classList.remove("open");
        }

        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    navButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            switchView(btn.dataset.view);
        });
    });

    jumpButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            switchView(btn.dataset.jumpView);
        });
    });

    if (mobileMenuBtn && sidebar) {
        mobileMenuBtn.addEventListener("click", () => {
            sidebar.classList.toggle("open");
        });
    }

    function syncFromHash() {
        const hash = window.location.hash.replace("#", "").toLowerCase();
        if (VIEW_META[hash]) {
            switchView(hash, false);
        }
    }

    window.addEventListener("hashchange", syncFromHash);
    syncFromHash();
})();
