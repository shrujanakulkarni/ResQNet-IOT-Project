/**
 * ResQNet Interactive Building Digital Twin
 * -----------------------------------------
 * - LIVE MODE (default): Renders actual telemetry from window.ResQNetLive (Socket.IO).
 * - DEMO MODE (isolated): Renders illustrative local scenarios only.
 *   Never overwrites live values, never publishes to MQTT, never calls backend APIs.
 */
(function initBuildingSimulation() {
    const NODE_META = {
        1: { title: "Node 01 · Zone 01", role: "Floor 1 Structural Cavity · ESP-NOW Leaf", baseColor: "#22d3ee" },
        2: { title: "Node 02 · Zone 02", role: "Floor 2 Collapsed Corridor · ESP-NOW Leaf", baseColor: "#a78bfa" },
        3: { title: "Node 03 · Zone 03", role: "Floor 3 Gateway + MPU6050 + OLED", baseColor: "#10b981" }
    };

    const DEMO_SCENARIOS = {
        standby: {
            node1: { online: true, pir: 0, vibration: 0, sound: 0, mic_peak: 420, score: 0 },
            node2: { online: true, pir: 0, vibration: 0, sound: 0, mic_peak: 380, score: 0 },
            node3: { online: true, pir: 0, vibration: 0, sound: 0, mic_peak: 510, score: 0 },
            mpu: { available: true, delta_g: 0.032, possible_event: false },
            rescue_priority: "NONE",
            current_priority: "NONE",
            emergency_active: false,
            acknowledged: false,
            buzzer_active: false,
            emergency_source: "NONE"
        },
        "n2-activity": {
            node1: { online: true, pir: 0, vibration: 0, sound: 0, mic_peak: 640, score: 12.4 },
            node2: { online: true, pir: 1, vibration: 1, sound: 1, mic_peak: 28450, score: 86.5 },
            node3: { online: true, pir: 0, vibration: 0, sound: 0, mic_peak: 780, score: 8.1 },
            mpu: { available: true, delta_g: 0.044, possible_event: false },
            rescue_priority: "N2",
            current_priority: "N2",
            emergency_active: true,
            acknowledged: false,
            buzzer_active: true,
            emergency_source: "MANUAL"
        },
        "tie-break": {
            node1: { online: true, pir: 1, vibration: 1, sound: 0, mic_peak: 1890, score: 70.0 },
            node2: { online: true, pir: 1, vibration: 0, sound: 1, mic_peak: 26300, score: 70.0 },
            node3: { online: true, pir: 0, vibration: 1, sound: 0, mic_peak: 950, score: 30.0 },
            mpu: { available: true, delta_g: 0.061, possible_event: false },
            rescue_priority: "N1",
            current_priority: "N1",
            emergency_active: true,
            acknowledged: false,
            buzzer_active: true,
            emergency_source: "MANUAL"
        },
        "mpu-emergency": {
            node1: { online: true, pir: 0, vibration: 1, sound: 0, mic_peak: 1120, score: 30.0 },
            node2: { online: true, pir: 0, vibration: 0, sound: 0, mic_peak: 540, score: 10.5 },
            node3: { online: true, pir: 1, vibration: 1, sound: 1, mic_peak: 29800, score: 91.2 },
            mpu: { available: true, delta_g: 0.418, possible_event: true },
            rescue_priority: "N3",
            current_priority: "N3",
            emergency_active: true,
            acknowledged: false,
            buzzer_active: true,
            emergency_source: "MPU"
        },
        "n1-offline": {
            node1: { online: false, pir: 0, vibration: 0, sound: 0, mic_peak: 0, score: 0 },
            node2: { online: true, pir: 1, vibration: 0, sound: 0, mic_peak: 920, score: 40.0 },
            node3: { online: true, pir: 0, vibration: 1, sound: 0, mic_peak: 1410, score: 30.0 },
            mpu: { available: true, delta_g: 0.039, possible_event: false },
            rescue_priority: "N2",
            current_priority: "N2",
            emergency_active: false,
            acknowledged: false,
            buzzer_active: false,
            emergency_source: "NONE"
        }
    };

    let demoMode = false;
    let activeDemoScenario = "standby";
    let selectedNode = 1;
    let latestLiveSnapshot = { payload: null, emergency: { active: false, priority: "NONE", acknowledged: false, buzzerActive: false, source: "NONE" } };

    const els = {
        simModeBar: document.getElementById("simModeBar"),
        simModePill: document.getElementById("simModePill"),
        simModeTitle: document.getElementById("simModeTitle"),
        simModeDesc: document.getElementById("simModeDesc"),
        globalModeChip: document.getElementById("globalModeChip"),
        toggleDemoBtn: document.getElementById("toggleDemoModeBtn"),
        exitDemoBtn: document.getElementById("exitDemoModeBtn"),
        demoScenariosBar: document.getElementById("demoScenariosBar"),
        demoWatermark: document.getElementById("demoWatermark"),
        buildingStage: document.getElementById("buildingStage"),
        twinEmergencyOverlay: document.getElementById("twinEmergencyOverlay"),

        inspNodeTitle: document.getElementById("inspNodeTitle"),
        inspNodeRole: document.getElementById("inspNodeRole"),
        inspNodeStatus: document.getElementById("inspNodeStatus"),
        inspScore: document.getElementById("inspScore"),
        inspLevel: document.getElementById("inspLevel"),
        inspPir: document.getElementById("inspPir"),
        inspVib: document.getElementById("inspVib"),
        inspSound: document.getElementById("inspSound"),
        inspMic: document.getElementById("inspMic"),
        inspMpuRow: document.getElementById("inspMpuRow"),
        inspMpu: document.getElementById("inspMpu"),
        inspGlobalPriority: document.getElementById("inspGlobalPriority"),
        inspEmergency: document.getElementById("inspEmergency"),
        inspBuzzer: document.getElementById("inspBuzzer")
    };

    function classifyScore(score) {
        const val = Number(score);
        if (!Number.isFinite(val)) return "WAITING";
        if (val >= 70) return "HIGH";
        if (val >= 30) return "MEDIUM";
        return "LOW";
    }

    function getActiveData() {
        if (demoMode) {
            const p = DEMO_SCENARIOS[activeDemoScenario];
            return {
                payload: p,
                emergency: {
                    active: p.emergency_active,
                    priority: p.current_priority || p.rescue_priority || "NONE",
                    acknowledged: p.acknowledged,
                    buzzerActive: p.buzzer_active,
                    source: p.emergency_source || "NONE"
                }
            };
        }
        return latestLiveSnapshot;
    }

    function renderTwin() {
        const { payload, emergency } = getActiveData();
        const isEmergency = Boolean(emergency?.active);
        const priority = emergency?.priority && emergency.priority !== "NONE"
            ? emergency.priority
            : (payload?.rescue_priority || "NONE");
        const buzzerActive = Boolean(emergency?.buzzerActive);
        const acknowledged = Boolean(emergency?.acknowledged);

        if (els.buildingStage) {
            els.buildingStage.classList.toggle("emergency-active", isEmergency);
        }
        if (els.twinEmergencyOverlay) {
            els.twinEmergencyOverlay.setAttribute("opacity", isEmergency ? "1" : "0");
        }

        [1, 2, 3].forEach(num => {
            const node = payload ? payload[`node${num}`] : null;
            const online = node?.online === true;
            const scoreNum = Number(node?.score);
            const hasScore = Number.isFinite(scoreNum);
            const isPriority = priority === `N${num}`;
            const isSelected = selectedNode === num;

            const halo = document.getElementById(`simN${num}Halo`);
            const core = document.getElementById(`simN${num}Core`);
            const tag = document.getElementById(`simN${num}Tag`);
            const priorityRing = document.getElementById(`simN${num}PriorityRing`);
            const buzzerRing = document.getElementById(`simN${num}BuzzerRing`);
            const zoneGlow = document.getElementById(`zone${num}Glow`);

            const baseColor = NODE_META[num].baseColor;
            const strokeColor = !node
                ? "#64748b"
                : !online
                    ? "#ef4444"
                    : isPriority && isEmergency
                        ? "#ef4444"
                        : isPriority
                            ? "#fbbf24"
                            : baseColor;

            if (halo) {
                const intensity = hasScore ? Math.min(0.45, 0.1 + (scoreNum / 100) * 0.35) : 0.12;
                halo.setAttribute("stroke", strokeColor);
                halo.setAttribute("fill", !online && node
                    ? "rgba(239,68,68,0.14)"
                    : isPriority && isEmergency
                        ? `rgba(239,68,68,${intensity + 0.1})`
                        : `rgba(34,211,238,${intensity})`);
            }

            if (core) {
                core.setAttribute("stroke", isSelected ? "#ffffff" : strokeColor);
                core.setAttribute("stroke-width", isSelected ? "3.2" : "2.4");
            }

            if (tag) {
                if (!node) {
                    tag.textContent = "AWAITING DATA";
                } else if (!online) {
                    tag.textContent = "OFFLINE";
                } else {
                    tag.textContent = `SCORE ${hasScore ? scoreNum.toFixed(1) : "--"}`;
                }
            }

            if (priorityRing) {
                priorityRing.classList.toggle("hidden", !isPriority);
            }

            if (buzzerRing) {
                const showSounding = isPriority && isEmergency && buzzerActive && !acknowledged;
                buzzerRing.classList.toggle("hidden", !showSounding);
            }

            if (zoneGlow) {
                zoneGlow.setAttribute(
                    "fill",
                    isPriority && isEmergency
                        ? "rgba(239,68,68,0.22)"
                        : isPriority
                            ? "rgba(251,191,36,0.14)"
                            : "rgba(34,211,238,0.06)"
                );
                zoneGlow.setAttribute("stroke", strokeColor);
            }

            // Comparison bars
            const compBar = document.getElementById(`compBar${num}`);
            const compVal = document.getElementById(`compVal${num}`);
            if (compBar) {
                const pct = online && hasScore ? Math.max(0, Math.min(100, scoreNum)) : 0;
                compBar.style.width = `${pct}%`;
                compBar.classList.toggle("priority", isPriority);
            }
            if (compVal) {
                compVal.textContent = !node
                    ? "--"
                    : !online
                        ? "OFF"
                        : (hasScore ? scoreNum.toFixed(1) : "--");
            }
        });

        // Node 3 MPU tag + ESP-NOW link visibility
        const mpu = payload?.mpu || {};
        const mpuTag = document.getElementById("simN3MpuTag");
        if (mpuTag) {
            if (!payload) {
                mpuTag.textContent = "MPU: --";
            } else if (mpu.available && Number.isFinite(Number(mpu.delta_g))) {
                mpuTag.textContent = `MPU: ${Number(mpu.delta_g).toFixed(3)}g${mpu.possible_event ? " !" : ""}`;
                mpuTag.setAttribute("fill", mpu.possible_event ? "#fca5a5" : "#94a3b8");
            } else {
                mpuTag.textContent = "MPU: N/A";
            }
        }

        const linkN1 = document.getElementById("linkN1N3");
        const linkN2 = document.getElementById("linkN2N3");
        if (linkN1 && payload?.node1) {
            linkN1.setAttribute("opacity", payload.node1.online ? "0.75" : "0.18");
        }
        if (linkN2 && payload?.node2) {
            linkN2.setAttribute("opacity", payload.node2.online ? "0.75" : "0.18");
        }

        renderInspector(payload, emergency, priority, isEmergency, buzzerActive, acknowledged);
    }

    function renderInspector(payload, emergency, priority, isEmergency, buzzerActive, acknowledged) {
        const meta = NODE_META[selectedNode];
        const node = payload ? payload[`node${selectedNode}`] : null;
        const prefix = demoMode ? "[DEMO] " : "";

        els.inspNodeTitle.textContent = `${prefix}${meta.title}`;
        els.inspNodeRole.textContent = meta.role;

        if (!node) {
            els.inspNodeStatus.textContent = "WAITING";
            els.inspNodeStatus.className = "node-status";
            els.inspScore.textContent = "--";
            els.inspLevel.textContent = "WAITING";
            els.inspPir.textContent = "--";
            els.inspVib.textContent = "--";
            els.inspSound.textContent = "--";
            els.inspMic.textContent = "--";
        } else {
            const online = node.online === true;
            const scoreNum = Number(node.score);
            els.inspNodeStatus.textContent = online ? "ONLINE" : "OFFLINE";
            els.inspNodeStatus.className = `node-status ${online ? "online" : "offline"}`;
            els.inspScore.textContent = Number.isFinite(scoreNum) ? scoreNum.toFixed(2) : "--";
            els.inspLevel.textContent = online ? classifyScore(scoreNum) : "OFFLINE (RESET 0)";
            els.inspPir.textContent = node.pir ?? "--";
            els.inspVib.textContent = node.vibration ?? "--";
            els.inspSound.textContent = node.sound ?? "--";
            els.inspMic.textContent = node.mic_peak ?? "--";
        }

        if (selectedNode === 3) {
            els.inspMpuRow.classList.remove("hidden");
            const mpu = payload?.mpu;
            els.inspMpu.textContent = mpu?.available && Number.isFinite(Number(mpu.delta_g))
                ? `${Number(mpu.delta_g).toFixed(3)} g (${mpu.possible_event ? "Event" : "Normal"})`
                : "Unavailable";
        } else {
            els.inspMpuRow.classList.add("hidden");
        }

        els.inspGlobalPriority.textContent = `${prefix}${priority}`;
        els.inspEmergency.textContent = isEmergency
            ? `${prefix}ACTIVE (${emergency?.source || "NODE3"})`
            : `${prefix}STANDBY`;
        els.inspBuzzer.textContent = !isEmergency
            ? "OFF (Standby)"
            : acknowledged
                ? "SILENCED (Ack)"
                : buzzerActive
                    ? `SOUNDING @ ${priority}`
                    : "ARMED / OFF";
    }

    function setDemoMode(enabled) {
        demoMode = Boolean(enabled);

        els.simModeBar.classList.toggle("is-demo", demoMode);
        els.demoScenariosBar.classList.toggle("hidden", !demoMode);
        els.demoWatermark.classList.toggle("hidden", !demoMode);
        els.exitDemoBtn.classList.toggle("hidden", !demoMode);
        els.toggleDemoBtn.classList.toggle("hidden", demoMode);

        if (els.globalModeChip) {
            els.globalModeChip.textContent = demoMode ? "DEMO DATA (SIM)" : "LIVE MODE";
            els.globalModeChip.classList.toggle("demo", demoMode);
        }

        if (demoMode) {
            els.simModePill.textContent = "DEMO MODE";
            els.simModeTitle.textContent = "DEMO DATA ACTIVE — Isolated Frontend Simulation";
            els.simModeDesc.textContent =
                "Live hardware values remain untouched in background. Exit Demo Mode to resume live display.";
        } else {
            els.simModePill.textContent = "LIVE MODE";
            els.simModeTitle.textContent = "Connected to Real Hardware Telemetry";
            els.simModeDesc.textContent =
                "Building zones reflect live Socket.IO updates from Node 3 via EMQX MQTT.";
        }

        renderTwin();
    }

    // Node selection events (SVG hotspots + inspector tabs)
    document.querySelectorAll("[data-sim-node], [data-select-node]").forEach(el => {
        el.addEventListener("click", () => {
            const num = Number(el.dataset.simNode || el.dataset.selectNode);
            if (![1, 2, 3].includes(num)) return;
            selectedNode = num;
            document.querySelectorAll("[data-select-node]").forEach(tab => {
                tab.classList.toggle("active", Number(tab.dataset.selectNode) === num);
            });
            renderTwin();
        });
    });

    // Demo controls
    if (els.toggleDemoBtn) {
        els.toggleDemoBtn.addEventListener("click", () => setDemoMode(true));
    }
    if (els.exitDemoBtn) {
        els.exitDemoBtn.addEventListener("click", () => setDemoMode(false));
    }

    document.querySelectorAll(".scenario-btn[data-scenario]").forEach(btn => {
        btn.addEventListener("click", () => {
            const key = btn.dataset.scenario;
            if (!DEMO_SCENARIOS[key]) return;
            activeDemoScenario = key;
            document.querySelectorAll(".scenario-btn[data-scenario]").forEach(b => {
                b.classList.toggle("active", b.dataset.scenario === key);
            });
            renderTwin();
        });
    });

    // Subscribe to real live Socket.IO telemetry (never modified by demoMode)
    if (window.ResQNetLive) {
        window.ResQNetLive.subscribe(snapshot => {
            latestLiveSnapshot = snapshot;
            if (!demoMode) {
                renderTwin();
            }
        });
    }

    renderTwin();
})();
