require("dotenv").config();

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const mqtt = require("mqtt");
const path = require("path");
const fs = require("fs");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = 3000;

const MQTT_LIVE_TOPIC = process.env.MQTT_TOPIC || "resqnet/live";
const MQTT_CONTROL_TOPIC = process.env.MQTT_CONTROL_TOPIC || "resqnet/control";

let mqttConnected = false;
let lastDataReceived = null;
let latestData = null;

let sessionStream = null;
let sessionActive = false;
let sessionReason = "none";
let currentSessionFile = "";

const sessionsDirectory = path.join(__dirname, "data", "sessions");
fs.mkdirSync(sessionsDirectory, { recursive: true });

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// ---------------- CSV RECORDING ----------------

function csvValue(value) {
    return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function getNodeValues(node = {}) {
    return [
        node.online,
        node.pir,
        node.vibration,
        node.sound,
        node.mic_peak,
        node.score
    ];
}

function startRecording(reason = "manual") {
    if (sessionActive) return currentSessionFile;

    const filename = `ResQNet_${new Date()
        .toISOString()
        .replace(/[:.]/g, "-")}.csv`;

    const filepath = path.join(sessionsDirectory, filename);

    const stream = fs.createWriteStream(filepath);

    stream.on("error", error => {
        console.error("CSV recording error:", error.message);
        sessionActive = false;
        sessionStream = null;
        sessionReason = "none";
        io.emit("recordingStatus", {
            active: false,
            reason: "none",
            message: "Recording error"
        });
    });

    stream.write([
        "timestamp",
        "n1_online", "n1_pir", "n1_vibration", "n1_sound", "n1_mic_peak", "n1_score",
        "n2_online", "n2_pir", "n2_vibration", "n2_sound", "n2_mic_peak", "n2_score",
        "n3_online", "n3_pir", "n3_vibration", "n3_sound", "n3_mic_peak", "n3_score",
        "mpu_json",
        "rescue_priority",
        "emergency_active",
        "current_priority",
        "acknowledged",
        "buzzer_active",
        "emergency_source"
    ].join(",") + "\n");

    sessionStream = stream;
    sessionActive = true;
    sessionReason = reason;
    currentSessionFile = filename;

    console.log(`CSV recording started: ${filename} (${reason})`);

    io.emit("recordingStatus", {
        active: true,
        reason,
        file: filename
    });

    return filename;
}

function saveSessionData(data) {
    if (!sessionActive || !sessionStream) return;

    const p = data.payload ?? data;

    const row = [
        new Date().toISOString(),
        ...getNodeValues(p.node1),
        ...getNodeValues(p.node2),
        ...getNodeValues(p.node3),
        JSON.stringify(p.mpu ?? {}),
        p.rescue_priority ?? "",
        p.emergency_active ?? false,
        p.current_priority ?? "",
        p.acknowledged ?? false,
        p.buzzer_active ?? false,
        p.emergency_source ?? ""
    ];

    sessionStream.write(row.map(csvValue).join(",") + "\n");
}

function stopRecording() {
    if (!sessionActive || !sessionStream) return null;

    const stream = sessionStream;
    const filename = currentSessionFile;
    const oldReason = sessionReason;

    sessionActive = false;
    sessionStream = null;
    sessionReason = "none";
    currentSessionFile = "";

    stream.end(() => {
        console.log(`CSV recording saved: ${filename}`);

        io.emit("recordingStatus", {
            active: false,
            reason: "none",
            file: filename,
            previousReason: oldReason
        });
    });

    return filename;
}

// ---------------- MQTT CONNECTION ----------------

const required = [
    "MQTT_HOST",
    "MQTT_USERNAME",
    "MQTT_PASSWORD"
];

const missing = required.filter(key => !process.env[key]);

if (missing.length > 0) {
    console.error("Missing .env settings:", missing.join(", "));
    process.exit(1);
}

const mqttClient = mqtt.connect(
    `mqtts://${process.env.MQTT_HOST}:${process.env.MQTT_PORT || 8883}`,
    {
        username: process.env.MQTT_USERNAME,
        password: process.env.MQTT_PASSWORD,
        reconnectPeriod: 3000,
        connectTimeout: 10000,
        rejectUnauthorized: true
    }
);

mqttClient.on("connect", () => {
    mqttConnected = true;
    console.log("MQTT connected to EMQX Cloud");

    mqttClient.subscribe(MQTT_LIVE_TOPIC, { qos: 1 }, error => {
        if (error) {
            console.error("Live topic subscription failed:", error.message);
        } else {
            console.log("Subscribed to live topic:", MQTT_LIVE_TOPIC);
        }
    });
});

mqttClient.on("message", (topic, message) => {
    if (topic !== MQTT_LIVE_TOPIC) return;

    try {
        const data = JSON.parse(message.toString());
        const payload = data.payload ?? data;

        lastDataReceived = Date.now();
        latestData = data;

        io.emit("sensorData", data);

        // Emergency recording starts/stops from Node 3's confirmed state.
        if (payload.emergency_active === true && !sessionActive) {
            startRecording("emergency");
        } else if (payload.emergency_active === false &&
                   sessionActive &&
                   sessionReason === "emergency") {
            stopRecording();
        }

        saveSessionData(data);

        io.emit("emergencyState", {
            active: payload.emergency_active === true,
            priority: payload.current_priority || payload.rescue_priority || "NONE",
            acknowledged: payload.acknowledged === true,
            buzzerActive: payload.buzzer_active === true,
            source: payload.emergency_source || "NONE"
        });

    } catch (error) {
        console.error("Invalid MQTT JSON:", error.message);
    }
});

mqttClient.on("close", () => {
    mqttConnected = false;
    console.log("MQTT connection closed");
});

mqttClient.on("offline", () => {
    mqttConnected = false;
    console.log("MQTT offline");
});

mqttClient.on("error", error => {
    mqttConnected = false;
    console.error("MQTT error:", error.message);
});

// ---------------- WEBSITE API ----------------

function publishCommand(command, res) {
    if (!mqttConnected || !mqttClient.connected) {
        return res.status(503).json({
            message: "MQTT is disconnected. Command was not sent."
        });
    }

    mqttClient.publish(
        MQTT_CONTROL_TOPIC,
        JSON.stringify(command),
        { qos: 1, retain: false },
        error => {
            if (error) {
                console.error("MQTT command publish failed:", error.message);
                return res.status(500).json({
                    message: "Could not publish command to Node 3."
                });
            }

            console.log("Command published:", command);

            res.json({
                status: "Command published",
                command
            });
        }
    );
}

// Manual emergency activation
app.post("/api/emergency/activate", (req, res) => {
    publishCommand({ action: "activate" }, res);
});

// Acknowledge the currently displayed priority node
app.post("/api/emergency/ack", (req, res) => {
    const priority = String(req.body.priority || "").toUpperCase();

    if (!["N1", "N2", "N3"].includes(priority)) {
        return res.status(400).json({
            message: "Invalid priority node."
        });
    }

    publishCommand({
        action: "ack",
        priority
    }, res);
});

// Clear emergency mode
app.post("/api/emergency/clear", (req, res) => {
    publishCommand({ action: "clear" }, res);
});

// Dashboard state after refresh/reconnect
app.get("/api/state", (req, res) => {
    res.json({
        latest: latestData,
        recording: sessionActive,
        recordingReason: sessionReason,
        recordingFile: currentSessionFile
    });
});

// Health check
app.get("/health", (req, res) => {
    res.json({
        system: "ResQNet",
        backend: "Running",
        mqtt: mqttConnected ? "Connected" : "Disconnected",
        recording: sessionActive,
        recordingReason: sessionReason,
        lastDataReceived: lastDataReceived
            ? new Date(lastDataReceived).toISOString()
            : null,
        dataStatus: lastDataReceived &&
            Date.now() - lastDataReceived < 10000
                ? "Live"
                : "Waiting for data"
    });
});

// Manual experiment recording (not allowed to override emergency recording)
app.post("/session/start", (req, res) => {
    if (latestData?.emergency_active === true ||
        (sessionActive && sessionReason === "emergency")) {
        return res.status(409).json({
            message: "Emergency recording is already active."
        });
    }

    if (sessionActive) {
        return res.status(409).json({
            message: "A recording is already running."
        });
    }

    const filename = startRecording("manual");

    res.json({
        status: "Recording started",
        file: filename,
        reason: "manual"
    });
});

app.post("/session/stop", (req, res) => {
    if (!sessionActive) {
        return res.status(400).json({
            message: "No active recording."
        });
    }

    if (sessionReason === "emergency") {
        return res.status(403).json({
            message: "Emergency recording can only stop when emergency mode is cleared."
        });
    }

    const filename = stopRecording();

    res.json({
        status: "Recording stopped and saved",
        file: filename
    });
});

// ---------------- START SERVER ----------------

server.listen(PORT, () => {
    console.log("--------------------------------");
    console.log("       ResQNet Dashboard");
    console.log("--------------------------------");
    console.log(`Website: http://localhost:${PORT}`);
    console.log(`Health:  http://localhost:${PORT}/health`);
    console.log(`Live topic: ${MQTT_LIVE_TOPIC}`);
    console.log(`Control topic: ${MQTT_CONTROL_TOPIC}`);
});