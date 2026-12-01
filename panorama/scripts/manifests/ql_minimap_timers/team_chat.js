// Sends an objective timer after an explicit HUD click. Chat input is native.
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel;
    const retryDelays = [0, 0.05, 0.05, 0.1, 0.15, 0.2];

    function chatSources(hud) {
        const core = P.findChildByClass(hud, "HudCore");
        const chat = P.findChild(core, "Chat");
        const controls = P.findChild(chat, "ChatControls");
        return { chat, input: P.findChild(controls, "ChatInput") };
    }

    function closeChat(input) {
        if (!P.isAlive(input)) return;
        $.DispatchEvent("CitadelChatInputBlur", input);
        $.DispatchEvent("DropInputFocus", input);
    }

    function shareChannel(hud, chat) {
        if (chat.BHasClass("ChatTarget_GameAll")) return null;
        // The native team command can resolve to Party in Hero Testing.
        if (chat.BHasClass("ChatTarget_Party")) return hud.BHasClass("connectedToHeroTesting") ? "party" : null;
        return chat.BHasClass("ChatTarget_GameAllies") ? "allies" : null;
    }

    Q.features.createMinimapTimerChat = featureId => {
        let pending = null, lastSend = -Infinity;

        function cancel() {
            const request = pending;
            pending = null;
            if (!request) return;
            request.task?.stop();
            const { chat, input } = chatSources(request.hud);
            if (chat === request.chat && chat.BHasClass("ChatExpanded") && !P.readText(input)) closeChat(input);
        }

        function send(hud, message, isCurrent) {
            const now = Q.utils.PerfNowMs();
            if (pending || now - lastSend < 1000) return false;
            const { chat, input } = chatSources(hud);
            if (!P.isAlive(input) || chat.BHasClass("ChatExpanded") || P.readText(input)) return false;
            const request = { hud, chat, task: null };
            let readyInput = null, readyChannel = null, opened = false;
            function schedule(index) {
                request.task = Q.core.Scheduler.scheduleOnce(() => {
                    if (pending !== request) return;
                    const sources = chatSources(hud);
                    if (!isCurrent() || sources.chat !== chat || P.readText(sources.input)) { cancel(); return; }
                    const expanded = chat.BHasClass("ChatExpanded");
                    if (opened && !expanded) { cancel(); return; }
                    opened = expanded;
                    const lastAttempt = index + 1 === retryDelays.length;
                    const channel = expanded ? shareChannel(hud, chat) : null;
                    const currentInput = channel && P.isAlive(sources.input) ? sources.input : null;
                    if (currentInput && currentInput === readyInput && channel === readyChannel && (channel === "allies" || lastAttempt)) {
                        pending = null;
                        lastSend = Q.utils.PerfNowMs();
                        try {
                            currentInput.text = message;
                            $.DispatchEvent("CitadelChatInputSubmitted", currentInput);
                        } finally {
                            if (P.isAlive(currentInput) && currentInput.text === message) currentInput.text = "";
                            closeChat(currentInput);
                        }
                    } else if (!lastAttempt) {
                        readyInput = currentInput;
                        readyChannel = channel;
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
