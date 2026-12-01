const socket = io();

// ---------------- ELEMENT REFERENCES ----------------

const elements = {
    systemStatus: document.getElementById("systemStatus"),
    backendStatus: document.getElementById("backendStatus"),

    onlineNodes: document.getElementById("onlineNodes"),
    offlineNodes: document.getElementById("offlineNodes"),
    rescuePriority: document.getElementById("rescuePriority"),
    priorityZone: document.getElementById("priorityZone"),
    priorityScore: document.getElementById("priorityScore"),

    emergencyBadge: document.getElementById("emergencyBadge"),
    emergencyTitle: document.getElementById("emergencyTitle"),
    emergencyMessage: document.getElementById("emergencyMessage"),
    emergencySource: document.getElementById("emergencySource"),
    emergencyPriority: document.getElementById("emergencyPriority"),
    buzzerState: document.getElementById("buzzerState"),

    activateButton: document.getElementById("activateEmergency"),
    acknowledgeButton: document.getElementById("acknowledgePriority"),
    clearButton: document.getElementById("clearEmergency"),

    startButton: document.getElementById("startRecording"),
    stopButton: document.getElementById("stopRecording"),
    recordStatus: document.getElementById("recordStatus"),
    sessionMessage: document.getElementById("sessionMessage"),
    recordIndicator: document.getElementById("recordIndicator"),

    gateTelemetryHint: document.getElementById("gateTelemetryHint"),
    livePacketJson: document.getElementById("livePacketJson"),
    packetTimestamp: document.getElementById("packetTimestamp")
};

// ---------------- DASHBOARD STATE ----------------

let latestEmergency = {
    active: false,
    priority: "NONE",
    acknowledged: false,
    buzzerActive: false,
    source: "NONE"
};

let recording = false;
let recordingReason = "none";

// Shared read-only live state bus for Digital Twin & Architecture inspector
const liveListeners = new Set();

window.ResQNetLive = {
    latestPayload: null,
    latestEmergency: { ...latestEmergency },
    lastReceivedAt: null,
    subscribe(fn) {
        if (typeof fn === "function") {
            liveListeners.add(fn);
            fn({
                payload: this.latestPayload,
                emergency: this.latestEmergency,
                lastReceivedAt: this.lastReceivedAt
            });
        }
        return () => liveListeners.delete(fn);
    }
};

function notifyLiveSubscribers() {
    window.ResQNetLive.latestEmergency = { ...latestEmergency };
    const snapshot = {
        payload: window.ResQNetLive.latestPayload,
        emergency: window.ResQNetLive.latestEmergency,
        lastReceivedAt: window.ResQNetLive.lastReceivedAt
    };
    liveListeners.forEach(fn => {
        try {
            fn(snapshot);
        } catch (err) {
            console.error("Live subscriber error:", err);
        }
    });
}

// ---------------- ACTIVITY CHART ----------------

const activityChart = new Chart(
    document.getElementById("activityChart"),
    {
        type: "line",
        data: {
            labels: [],
            datasets: [
                {
                    label: "Node 1",
                    data: [],
                    borderColor: "#22d3ee",
                    backgroundColor: "rgba(34, 211, 238, 0.08)",
                    tension: 0.35,
                    borderWidth: 2
                },
                {
                    label: "Node 2",
                    data: [],
                    borderColor: "#a78bfa",
                    backgroundColor: "rgba(167, 139, 250, 0.08)",
                    tension: 0.35,
                    borderWidth: 2
                },
                {
                    label: "Node 3",
                    data: [],
                    borderColor: "#10b981",
                    backgroundColor: "rgba(16, 185, 129, 0.08)",
                    tension: 0.35,
                    borderWidth: 2
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            scales: {
                x: {
                    ticks: { color: "#7f93b0" },
                    grid: { color: "rgba(56, 89, 134, 0.22)" }
                },
                y: {
                    beginAtZero: true,
                    suggestedMax: 100,
                    ticks: { color: "#7f93b0" },
                    grid: { color: "rgba(56, 89, 134, 0.22)" }
                }
            },
            plugins: {
                legend: {
                    labels: { color: "#eef4ff" }
                }
            }
        }
    }
);

// ---------------- HELPERS ----------------

function classifyScore(scoreValue) {
    const score = Number(scoreValue);
    if (!Number.isFinite(score)) {
        return { label: "WAITING", cls: "" };
    }
    if (score >= 70) {
        return { label: "HIGH", cls: "high" };
    }
    if (score >= 30) {
        return { label: "MEDIUM", cls: "medium" };
    }
    return { label: "LOW", cls: "low" };
}

// ---------------- NODE DISPLAY ----------------

function updateNode(number, node) {
    const prefix = `n${number}`;
    const status = document.getElementById(`node${number}Status`);

    status.textContent = node.online === true ? "ONLINE" : "OFFLINE";
    status.classList.toggle("online", node.online === true);
    status.classList.toggle("offline", node.online !== true);

    document.getElementById(`${prefix}pir`).textContent = node.pir ?? "--";
    document.getElementById(`${prefix}vibration`).textContent = node.vibration ?? "--";
    document.getElementById(`${prefix}sound`).textContent = node.sound ?? "--";
    document.getElementById(`${prefix}mic`).textContent = node.mic_peak ?? "--";

    const numericScore = Number(node.score);
    const hasScore = Number.isFinite(numericScore);

    document.getElementById(`${prefix}score`).textContent =
        hasScore ? numericScore.toFixed(2) : "--";

    const barEl = document.getElementById(`${prefix}scoreBar`);
    const badgeEl = document.getElementById(`${prefix}levelBadge`);

    if (barEl) {
        const clamped = hasScore ? Math.max(0, Math.min(100, numericScore)) : 0;
        barEl.style.width = `${clamped}%`;
    }

    if (badgeEl) {
        const cls = classifyScore(numericScore);
        badgeEl.textContent = node.online === true ? cls.label : "OFFLINE";
        badgeEl.className = `activity-badge ${node.online === true ? cls.cls : ""}`;
    }
}

function updatePriorityCardHighlight(priority) {
    [1, 2, 3].forEach(num => {
        const card = document.getElementById(`nodeCard${num}`);
        if (card) {
            card.classList.toggle("is-priority", priority === `N${num}`);
        }
    });
}

// ---------------- EMERGENCY DISPLAY ----------------

function renderEmergency(state) {
    latestEmergency = {
        ...latestEmergency,
        ...state
    };

    const active = latestEmergency.active === true;
    const priority = latestEmergency.priority || "NONE";

    elements.emergencyBadge.textContent =
        active ? "EMERGENCY ACTIVE" : "STANDBY";

    elements.emergencyBadge.classList.toggle("active", active);
    elements.emergencyBadge.classList.toggle("standby", !active);

    elements.emergencyTitle.textContent =
        active
            ? "Emergency response activated"
            : "System in standby";

    if (!active) {
        elements.emergencyMessage.textContent =
            "Automatic MPU disturbance monitoring is active. " +
            "Use manual activation if required.";
    } else if (priority === "NONE") {
        elements.emergencyMessage.textContent =
            "Emergency active. Waiting for a valid sensor priority.";
    } else if (latestEmergency.acknowledged) {
        elements.emergencyMessage.textContent =
            `Priority ${priority} acknowledged. ` +
            "A reminder will sound again after 8 minutes " +
            "if the priority remains unchanged.";
    } else {
        elements.emergencyMessage.textContent =
            `Rescue team attention required at ${priority}. ` +
            "The priority-node buzzer is active until acknowledged.";
    }

    elements.emergencySource.textContent = latestEmergency.source || "NONE";
    elements.emergencyPriority.textContent = priority;
    elements.buzzerState.textContent =
        latestEmergency.buzzerActive ? "SOUNDING" : "OFF";

    elements.activateButton.disabled = active;
    elements.acknowledgeButton.disabled =
        !active ||
        priority === "NONE" ||
        latestEmergency.acknowledged;
    elements.clearButton.disabled = !active;

    // Emergency recording cannot be manually stopped.
    elements.stopButton.disabled =
        !recording ||
        recordingReason === "emergency" ||
        active;

    notifyLiveSubscribers();
}

// ---------------- RECORDING DISPLAY ----------------

function updateRecordingUI(active, reason = "none", file = "") {
    recording = active;
    recordingReason = reason;

    elements.startButton.disabled = recording;
    elements.stopButton.disabled =
        !recording ||
        recordingReason === "emergency" ||
        latestEmergency.active;

    if (!recording) {
        elements.recordStatus.textContent = "Recording Stopped";
        elements.sessionMessage.textContent = "Ready to start a new experiment";
    } else if (reason === "emergency") {
        elements.recordStatus.textContent = "Emergency Recording Active";
        elements.sessionMessage.textContent =
            "Automatic CSV logging during emergency mode";
    } else {
        elements.recordStatus.textContent = "Recording Active";
        elements.sessionMessage.textContent =
            file ? `Saving: ${file}` : "Manual experiment recording";
    }

    elements.recordIndicator.classList.toggle("active", recording);
}

// ---------------- APPLY TELEMETRY PAYLOAD ----------------

function applySensorPayload(data, pushChart = true) {
    const payload = data?.payload ?? data;

    if (!payload || !payload.node1 || !payload.node2 || !payload.node3) {
        console.warn("Unexpected ResQNet data format:", data);
        return;
    }

    const nodes = [payload.node1, payload.node2, payload.node3];
    nodes.forEach((node, index) => {
        updateNode(index + 1, node);
    });

    // MPU data
    const mpu = payload.mpu || {};
    document.getElementById("n3mpuDelta").textContent =
        mpu.available && Number.isFinite(Number(mpu.delta_g))
            ? `${Number(mpu.delta_g).toFixed(3)} g`
            : "--";

    document.getElementById("n3mpuEvent").textContent =
        mpu.available
            ? (mpu.possible_event ? "Possible Event" : "No Event")
            : "Unavailable";

    // Online/offline node count
    const online = nodes.filter(node => node.online === true).length;
    elements.onlineNodes.textContent = online;
    elements.offlineNodes.textContent = 3 - online;

    // Rescue priority
    const priority = payload.rescue_priority || "NONE";
    elements.rescuePriority.textContent = priority;
    elements.priorityZone.textContent =
        priority === "NONE" ? "Awaiting Data" : `Zone ${priority}`;

    updatePriorityCardHighlight(priority);

    const priorityNode =
        priority === "N1" ? payload.node1 :
        priority === "N2" ? payload.node2 :
        priority === "N3" ? payload.node3 :
        null;

    elements.priorityScore.textContent =
        priorityNode && Number.isFinite(Number(priorityNode.score))
            ? Number(priorityNode.score).toFixed(2)
            : "--";

    if (pushChart) {
        activityChart.data.labels.push(new Date().toLocaleTimeString());
        nodes.forEach((node, index) => {
            const score = Number(node.score);
            activityChart.data.datasets[index].data.push(
                Number.isFinite(score) ? score : null
            );
        });

        if (activityChart.data.labels.length > 20) {
            activityChart.data.labels.shift();
            activityChart.data.datasets.forEach(dataset => {
                dataset.data.shift();
            });
        }

        activityChart.update("none");
    }

    const nowStr = new Date().toLocaleTimeString();
    window.ResQNetLive.latestPayload = payload;
    window.ResQNetLive.lastReceivedAt = nowStr;

    if (elements.livePacketJson) {
        elements.livePacketJson.textContent = JSON.stringify(data, null, 2);
    }
    if (elements.packetTimestamp) {
        elements.packetTimestamp.textContent = `Updated ${nowStr}`;
    }
    if (elements.gateTelemetryHint) {
        elements.gateTelemetryHint.textContent =
            `Live (${online}/3 online · Priority: ${priority})`;
    }

    // Emergency state confirmed by Node 3
    renderEmergency({
        active: payload.emergency_active === true,
        priority: payload.current_priority || payload.rescue_priority || "NONE",
        acknowledged: payload.acknowledged === true,
        buzzerActive: payload.buzzer_active === true,
        source: payload.emergency_source || "NONE"
    });
}

// ---------------- RECEIVE LIVE SENSOR DATA ----------------

socket.on("sensorData", data => {
    elements.systemStatus.textContent = "Live data received";
    applySensorPayload(data, true);
});

// ---------------- SOCKET EVENTS ----------------

socket.on("emergencyState", state => {
    renderEmergency(state);
});

socket.on("recordingStatus", state => {
    updateRecordingUI(
        state.active,
        state.reason || "none",
        state.file || ""
    );
});

socket.on("connect", () => {
    elements.systemStatus.textContent =
        "Backend connected · Waiting for sensor data";
    refreshState();
});

socket.on("disconnect", () => {
    elements.systemStatus.textContent = "Backend disconnected";
    if (elements.gateTelemetryHint) {
        elements.gateTelemetryHint.textContent = "Backend disconnected";
    }
});

socket.on("connect_error", error => {
    elements.systemStatus.textContent = "Connection error";
    console.error("Socket connection error:", error.message);
});

// ---------------- API HELPER ----------------

async function postAction(url, body = {}) {
    const response = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
    });

    const result = await response.json();

    if (!response.ok) {
        throw new Error(result.message || "Command failed");
    }

    return result;
}

// ---------------- MANUAL EMERGENCY ACTIVATION ----------------

elements.activateButton.addEventListener("click", async () => {
    elements.activateButton.disabled = true;
    elements.emergencyMessage.textContent =
        "Sending manual emergency activation to Node 3...";

    try {
        await postAction("/api/emergency/activate");
        elements.emergencyMessage.textContent =
            "Activation command sent. Waiting for Node 3 confirmation.";
    } catch (error) {
        elements.emergencyMessage.textContent = error.message;
        elements.activateButton.disabled = false;
    }
});

// ---------------- ACKNOWLEDGE PRIORITY ----------------

elements.acknowledgeButton.addEventListener("click", async () => {
    const priority = latestEmergency.priority;

    if (!["N1", "N2", "N3"].includes(priority)) {
        return;
    }

    elements.acknowledgeButton.disabled = true;

    try {
        await postAction("/api/emergency/ack", { priority });
        elements.emergencyMessage.textContent =
            `Acknowledgement sent for ${priority}. ` +
            "Waiting for Node 3 confirmation.";
    } catch (error) {
        elements.emergencyMessage.textContent = error.message;
        elements.acknowledgeButton.disabled = false;
    }
});

// ---------------- CLEAR EMERGENCY ----------------

elements.clearButton.addEventListener("click", async () => {
    const confirmed = confirm(
        "Clear emergency mode? This turns off all node LEDs and buzzer alerts."
    );

    if (!confirmed) return;

    elements.clearButton.disabled = true;

    try {
        await postAction("/api/emergency/clear");
        elements.emergencyMessage.textContent =
            "Clear command sent. Waiting for Node 3 confirmation.";
    } catch (error) {
        elements.emergencyMessage.textContent = error.message;
        elements.clearButton.disabled = false;
    }
});

// ---------------- MANUAL EXPERIMENT RECORDING ----------------

elements.startButton.addEventListener("click", async () => {
    try {
        elements.startButton.disabled = true;
        const response = await fetch("/session/start", { method: "POST" });
        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Could not start recording");
        }

        updateRecordingUI(true, result.reason || "manual", result.file || "");
    } catch (error) {
        elements.sessionMessage.textContent = error.message;
        elements.startButton.disabled = false;
    }
});

elements.stopButton.addEventListener("click", async () => {
    try {
        elements.stopButton.disabled = true;
        const response = await fetch("/session/stop", { method: "POST" });
        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Could not stop recording");
        }

        updateRecordingUI(false, "none");
        elements.sessionMessage.textContent =
            result.status || "Recording stopped";
    } catch (error) {
        elements.sessionMessage.textContent = error.message;
        elements.stopButton.disabled = false;
    }
});

// ---------------- RESTORE STATE AFTER PAGE REFRESH ----------------

async function refreshState() {
    try {
        const response = await fetch("/api/state");

        if (!response.ok) {
            throw new Error("Could not retrieve dashboard state");
        }

        const state = await response.json();

        if (state.latest) {
            applySensorPayload(state.latest, false);
        }

        updateRecordingUI(
            state.recording === true,
            state.recordingReason || "none",
            state.recordingFile || ""
        );
    } catch (error) {
        console.warn("Could not refresh dashboard state:", error);
    }
}

// ---------------- BACKEND HEALTH ----------------

async function checkBackendHealth() {
    try {
        const response = await fetch("/health");

        if (!response.ok) {
            throw new Error("Health check failed");
        }

        const health = await response.json();

        elements.backendStatus.textContent =
            `MQTT: ${health.mqtt} | Data: ${health.dataStatus}`;

        elements.backendStatus.style.color =
            health.mqtt === "Connected" && health.dataStatus === "Live"
                ? "#10b981"
                : "#ff5c77";
    } catch (error) {
        elements.backendStatus.textContent = "Backend: Unavailable";
        elements.backendStatus.style.color = "#ff5c77";
    }
}

// ---------------- INITIALIZE ----------------

renderEmergency(latestEmergency);
refreshState();
checkBackendHealth();

setInterval(checkBackendHealth, 3000);
