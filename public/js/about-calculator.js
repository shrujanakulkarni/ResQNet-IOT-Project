/**
 * ResQNet Educational Scoring Calculator & Emergency Sequence Animator
 * --------------------------------------------------------------------
 * Uses the exact Node 3 Arduino firmware formulas:
 *   S_raw = (PIR * 40) + (Vibration * 30) + (Sound * 30)
 *   S_new = (0.30 * S_raw) + (0.70 * S_previous)
 *   HIGH >= 70, MEDIUM >= 30 and < 70, LOW < 30
 *   Priority: highest positive online score, tie-break N1 -> N2 -> N3
 *
 * Strictly frontend-only illustrative education tool. Never touches MQTT or ESP32.
 */
(function initAboutInteractiveTools() {
    const WEIGHTS = { pir: 40, vibration: 30, sound: 30 };
    const EMA_ALPHA = 0.30;

    function createInitialCalcState() {
        return [
            { id: "N1", online: true, pir: 1, vibration: 1, sound: 0, prevScore: 70 },
            { id: "N2", online: true, pir: 1, vibration: 0, sound: 1, prevScore: 40 },
            { id: "N3", online: true, pir: 0, vibration: 1, sound: 0, prevScore: 20 }
        ];
    }

    let calcNodes = createInitialCalcState();
    const gridEl = document.getElementById("calcNodesGrid");
    const winnerEl = document.getElementById("calcPriorityWinner");
    const reasonEl = document.getElementById("calcPriorityReason");
    const stepBtn = document.getElementById("calcStepEmaBtn");
    const resetBtn = document.getElementById("calcResetBtn");

    function classify(score) {
        if (score >= 70) return { label: "HIGH", cls: "high" };
        if (score >= 30) return { label: "MEDIUM", cls: "medium" };
        return { label: "LOW", cls: "low" };
    }

    function computeNode(node) {
        if (!node.online) {
            return {
                raw: 0,
                ema: 0,
                cls: { label: "OFFLINE (RESET 0)", cls: "" }
            };
        }
        const raw = (node.pir * WEIGHTS.pir) +
                    (node.vibration * WEIGHTS.vibration) +
                    (node.sound * WEIGHTS.sound);
        const ema = (EMA_ALPHA * raw) + ((1 - EMA_ALPHA) * node.prevScore);
        return {
            raw,
            ema,
            cls: classify(ema)
        };
    }

    function selectPriority(computedList) {
        // Firmware comparison order: N1 -> N2 -> N3, strictly > bestScore
        let bestId = "NONE";
        let bestScore = 0;

        computedList.forEach(item => {
            if (item.node.online && item.result.ema > bestScore) {
                bestScore = item.result.ema;
                bestId = item.node.id;
            }
        });

        return { bestId, bestScore };
    }

    function renderCalculator() {
        if (!gridEl) return;

        const computed = calcNodes.map(node => ({
            node,
            result: computeNode(node)
        }));

        const { bestId, bestScore } = selectPriority(computed);

        gridEl.innerHTML = "";

        computed.forEach(({ node, result }, idx) => {
            const card = document.createElement("div");
            card.className = `calc-node-card${bestId === node.id ? " winner" : ""}`;

            const onlineBtnDisabled = node.id === "N3" ? "disabled title='Node 3 gateway is always considered'" : "";

            card.innerHTML = `
                <div class="calc-node-head">
                    <strong style="font-size: 14px;">${node.id} ${node.id === "N3" ? "(Gateway)" : ""}</strong>
                    <button type="button" class="node-status ${node.online ? "online" : "offline"}" data-calc-online="${idx}" ${onlineBtnDisabled}>
                        ${node.online ? "ONLINE" : "OFFLINE"}
                    </button>
                </div>

                <div class="calc-toggles">
                    <button type="button" class="calc-toggle-btn ${node.pir ? "on" : ""}" data-calc-sensor="${idx}:pir">
                        <span>PIR Motion (40 pts)</span>
                        <strong class="mono">${node.pir ? "+40" : "+0"}</strong>
                    </button>
                    <button type="button" class="calc-toggle-btn ${node.vibration ? "on" : ""}" data-calc-sensor="${idx}:vibration">
                        <span>SW-420 Vibration (30 pts)</span>
                        <strong class="mono">${node.vibration ? "+30" : "+0"}</strong>
                    </button>
                    <button type="button" class="calc-toggle-btn ${node.sound ? "on" : ""}" data-calc-sensor="${idx}:sound">
                        <span>INMP441 Sound (30 pts)</span>
                        <strong class="mono">${node.sound ? "+30" : "+0"}</strong>
                    </button>
                </div>

                <div class="calc-slider-wrap">
                    <div style="display:flex; justify-content:space-between;">
                        <span>Illustrative S_previous</span>
                        <strong class="mono" style="color:var(--text);">${node.prevScore.toFixed(1)}</strong>
                    </div>
                    <input type="range" min="0" max="100" step="5" value="${node.prevScore}" data-calc-prev="${idx}">
                </div>

                <div class="calc-output">
                    <div class="calc-output-row">
                        <span>Raw Score (S_raw)</span>
                        <strong>${result.raw} / 100</strong>
                    </div>
                    <div class="calc-output-row">
                        <span>EMA Smoothed (S_new)</span>
                        <strong>${result.ema.toFixed(2)}</strong>
                    </div>
                    <div class="calc-output-row">
                        <span>Classification</span>
                        <span class="activity-badge ${result.cls.cls}">${result.cls.label}</span>
                    </div>
                </div>
            `;

            gridEl.appendChild(card);
        });

        if (winnerEl) {
            winnerEl.textContent = bestId === "NONE"
                ? "NONE (All online scores are 0)"
                : `${bestId} (Illustrative EMA Score: ${bestScore.toFixed(2)})`;
        }

        if (reasonEl) {
            const tied = computed.filter(
                c => c.node.online && Math.abs(c.result.ema - bestScore) < 0.001 && bestScore > 0
            );
            if (bestId === "NONE") {
                reasonEl.textContent = "When all active node scores equal 0, Node 3 assigns rescue priority = NONE.";
            } else if (tied.length > 1) {
                reasonEl.textContent = `Tie detected (${tied.map(t => t.node.id).join(" = ")} = ${bestScore.toFixed(2)}): firmware comparison order favours N1 → N2 → N3, selecting ${bestId}.`;
            } else {
                reasonEl.textContent = `${bestId} has the highest positive Weighted Activity Evidence Score among online nodes.`;
            }
        }
    }

    if (gridEl) {
        gridEl.addEventListener("click", event => {
            const sensorBtn = event.target.closest("[data-calc-sensor]");
            if (sensorBtn) {
                const [idxStr, key] = sensorBtn.dataset.calcSensor.split(":");
                const idx = Number(idxStr);
                calcNodes[idx][key] = calcNodes[idx][key] ? 0 : 1;
                renderCalculator();
                return;
            }

            const onlineBtn = event.target.closest("[data-calc-online]");
            if (onlineBtn && !onlineBtn.disabled) {
                const idx = Number(onlineBtn.dataset.calcOnline);
                calcNodes[idx].online = !calcNodes[idx].online;
                renderCalculator();
            }
        });

        gridEl.addEventListener("input", event => {
            const slider = event.target.closest("[data-calc-prev]");
            if (slider) {
                const idx = Number(slider.dataset.calcPrev);
                calcNodes[idx].prevScore = Number(slider.value);
                renderCalculator();
            }
        });
    }

    if (stepBtn) {
        stepBtn.addEventListener("click", () => {
            calcNodes.forEach(node => {
                const { ema } = computeNode(node);
                node.prevScore = node.online ? Number(ema.toFixed(2)) : 0;
            });
            renderCalculator();
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener("click", () => {
            calcNodes = createInitialCalcState();
            renderCalculator();
        });
    }

    renderCalculator();

    // ---------------- EMERGENCY WORKFLOW SEQUENCER ----------------
    const seqNodes = document.querySelectorAll("#emergencySeqGrid .seq-node");
    const seqPlayBtn = document.getElementById("seqPlayBtn");
    const seqNextBtn = document.getElementById("seqNextBtn");
    const seqResetBtn = document.getElementById("seqResetBtn");

    let currentSeq = 0;
    let seqTimer = null;

    function renderSeq() {
        seqNodes.forEach((node, idx) => {
            node.classList.toggle("active", idx === currentSeq);
        });
    }

    function stopSeqTimer() {
        if (seqTimer) {
            clearInterval(seqTimer);
            seqTimer = null;
        }
        if (seqPlayBtn) {
            seqPlayBtn.textContent = "▶ Animate Emergency Sequence";
        }
    }

    if (seqNextBtn) {
        seqNextBtn.addEventListener("click", () => {
            stopSeqTimer();
            currentSeq = (currentSeq + 1) % seqNodes.length;
            renderSeq();
        });
    }

    if (seqResetBtn) {
        seqResetBtn.addEventListener("click", () => {
            stopSeqTimer();
            currentSeq = 0;
            renderSeq();
        });
    }

    if (seqPlayBtn) {
        seqPlayBtn.addEventListener("click", () => {
            if (seqTimer) {
                stopSeqTimer();
                return;
            }
            seqPlayBtn.textContent = "⏸ Pause Sequence";
            seqTimer = setInterval(() => {
                currentSeq = (currentSeq + 1) % seqNodes.length;
                renderSeq();
            }, 1400);
        });
    }
})();
