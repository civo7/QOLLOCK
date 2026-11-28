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
        return { chat, input: P.findChild(controls, "ChatInput"), target: P.findChild(controls, "ChatTargetLabel") };
    }

    function closeChat(chat, input) {
        for (const panel of [input, chat]) {
            if (!P.isAlive(panel)) continue;
            $.DispatchEvent("CitadelChatInputBlur", panel);
            $.DispatchEvent("DropInputFocus", panel);
        }
    }

    Q.features.createMinimapTimerChat = featureId => {
        let pending = null, lastSend = -Infinity;

        function cancel() {
            const request = pending;
            pending = null;
            if (!request) return;
            request.task?.stop();
            if (request.isCurrentChat() && request.isTeam() && !P.readText(request.input)) closeChat(request.chat, request.input);
        }

        function send(hud, message, isCurrent) {
            const now = Q.utils.PerfNowMs();
            if (pending || now - lastSend < 1000) return false;
            const { chat, input, target } = chatSources(hud);
            if (!P.isAlive(input) || !P.isAlive(target) || chat.BHasClass("ChatExpanded") || P.readText(input)) return false;
            const teamText = $.Localize(teamKey).trim();
            const isTeam = () => {
                const text = P.readText(target).trim();
                return text === teamKey || (teamText && text === teamText);
            };
            const isCurrentChat = () => {
                const current = chatSources(hud);
                return current.chat === chat && current.input === input && current.target === target && P.isAlive(input) && P.isAlive(target);
            };
            const request = { chat, input, isTeam, isCurrentChat, task: null };
            let sawTeam = false;
            function schedule(index) {
                request.task = Q.core.Scheduler.scheduleOnce(() => {
                    if (pending !== request) return;
                    if (!isCurrent() || !isCurrentChat() || P.readText(input)) { cancel(); return; }
                    const team = isTeam();
                    if (team && sawTeam) {
                        try { $.DispatchEvent("SetInputFocus", input); }
                        catch (error) { cancel(); throw error; }
                        if (!isCurrent() || !isCurrentChat() || !isTeam() || P.readText(input)) { cancel(); return; }
                        pending = null;
                        lastSend = Q.utils.PerfNowMs();
                        try {
                            input.text = message;
                            $.DispatchEvent("CitadelChatInputSubmitted", input);
                        } finally {
                            if (P.isAlive(input) && input.text === message) input.text = "";
                            closeChat(chat, input);
                        }
                    } else if (index + 1 < retryDelays.length) {
                        sawTeam = team;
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
