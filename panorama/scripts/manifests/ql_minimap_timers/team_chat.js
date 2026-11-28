// Sends an objective timer after an explicit HUD click. Chat input is native.
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel;
    const teamKey = "#citadel_chat_placeholder_team";
    const retryDelays = [0, 0.05, 0.05, 0.1, 0.15, 0.2];

    function chatSources(hud) {
        const core = P.findChildByClass(hud, "HudCore");
        const chat = P.findChild(core, "Chat");
        const controls = P.findChild(chat, "ChatControls");
        return { chat, controls, input: P.findChild(controls, "ChatInput"), target: P.findChild(controls, "ChatTargetLabel") };
    }

    function isTeam({ chat, controls, target }, teamText) {
        // Anti-Toxic-Chat observes the channel classes on the native chat
        // component or between the target label and that component.
        for (const panel of [chat, controls, target]) {
            if (!P.isAlive(panel)) continue;
            if (panel.BHasClass("ChatTarget_GameAll") || panel.BHasClass("ChatTarget_Party")) return false;
            if (panel.BHasClass("ChatTarget_GameAllies") || panel.BHasClass("ChatTarget_Team")) return true;
        }
        const text = P.readText(target).trim();
        return text === teamKey || Boolean(teamText && text === teamText);
    }

    function closeChat(input) {
        if (!P.isAlive(input)) return;
        $.DispatchEvent("CitadelChatInputBlur", input);
        $.DispatchEvent("DropInputFocus", input);
    }

    Q.features.createMinimapTimerChat = featureId => {
        let pending = null, lastSend = -Infinity;

        function cancel() {
            const request = pending;
            pending = null;
            if (!request) return;
            request.task?.stop();
            const sources = chatSources(request.hud);
            if (sources.chat === request.chat && isTeam(sources, request.teamText) && !P.readText(sources.input)) closeChat(sources.input);
        }

        function send(hud, message, isCurrent) {
            const now = Q.utils.PerfNowMs();
            if (pending || now - lastSend < 1000) return false;
            const { chat, input } = chatSources(hud);
            if (!P.isAlive(input) || chat.BHasClass("ChatExpanded") || P.readText(input)) return false;
            const teamText = $.Localize(teamKey).trim();
            const request = { hud, chat, teamText, task: null };
            let readyInput = null;
            function schedule(index) {
                request.task = Q.core.Scheduler.scheduleOnce(() => {
                    if (pending !== request) return;
                    const sources = chatSources(hud);
                    if (!isCurrent() || sources.chat !== chat || P.readText(sources.input)) { cancel(); return; }
                    const currentInput = P.isAlive(sources.input) && isTeam(sources, teamText) ? sources.input : null;
                    if (currentInput && currentInput === readyInput) {
                        pending = null;
                        lastSend = Q.utils.PerfNowMs();
                        try {
                            currentInput.text = message;
                            $.DispatchEvent("CitadelChatInputSubmitted", currentInput);
                        } finally {
                            if (P.isAlive(currentInput) && currentInput.text === message) currentInput.text = "";
                            closeChat(currentInput);
                        }
                    } else if (index + 1 < retryDelays.length) {
                        readyInput = currentInput;
                        schedule(index + 1);
                    } else cancel();
                }, retryDelays[index], featureId);
            }
            pending = request;
            try {
                $.DispatchEvent("CitadelConCommand", "say_chat_team");
                schedule(0);
            } catch (error) {
                cancel();
                throw error;
            }
            return true;
        }

        return { send, cancel };
    };
})();
