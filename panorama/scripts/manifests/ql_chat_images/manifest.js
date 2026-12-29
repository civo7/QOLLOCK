// Sources: hud.xml, citadel_hud_top_bar_chat.xml and chat.xml.
(() => {
    "use strict";
    const ID = "ql_chat_images", MAX_MESSAGES = 80;
    const POSTIMAGES_IMAGE = /^https:\/\/i\.postimg\.cc\/[a-z0-9]{1,32}\/(?:[a-z0-9._~-]|%20){1,240}\.(?:png|jpe?g|webp|gif)$/i;
    const IMAGE_STYLES = { maxWidth: "150px", maxHeight: "150px" };
    const HIDDEN_LABEL = { visibility: "collapse" };

    const P = QOL.core.panel;
    const teamPath = team => [{ className: "HudCore" }, "TopBar", { className: "ChatContainer" }, team, "Messages"];
    const paths = [
        teamPath("Team1Chat"), teamPath("Team2Chat"),
        [{ className: "HudCore" }, "Chat", "ChatLinesArea", { className: "ChatLinesWrapper" }, "ChatMessages"]
    ];

    function messageHost(hud, path, refs = []) {
        let owner = hud;
        for (let i = 0; i < path.length; i++) {
            const step = path[i], cached = refs[i];
            const byId = typeof step === "string";
            if (P.isAlive(cached) && cached.GetParent() === owner &&
                (byId ? cached.id === step : cached.BHasClass(step.className))) {
                owner = cached;
                continue;
            }
            // A whole retired chat subtree can outlive its replacement.
            refs.length = i;
            owner = byId ? P.findChild(owner, step) : P.findChildByClass(owner, step.className);
            if (!P.isAlive(owner)) return null;
            refs.push(owner);
        }
        return owner;
    }

    QOL.core.FeatureRegistry.register({
        id: ID, enableKey: "ENABLE_IMAGES_IN_CHAT", enabledByDefault: false,
        settings: [{ key: "ENABLE_IMAGES_IN_CHAT", type: "toggle" }],
        create(ctx) {
            const U = QOL.utils, findLabel = QOL.core.chatMessages.findLabel;
            const channels = paths.map(path => ({
                path, refs: [], nextHostCheck: 0, container: null, lastCount: -1, records: new Map(), activeImages: 0, nextScan: 0, idle: 0
            }));
            let running = false, model = null, root = null, loop = null, imageSerial = 0, forceHosts = false;
            function parent(panel) { return P.isAlive(panel) ? panel.GetParent() : null; }
            function retireImage(record) {
                if (P.isAlive(record.image)) { P.setVisible(record.image, false); P.delete(record.image); }
                if (record.labelStyle) { record.labelStyle.clear(); record.labelStyle = null; }
                record.image = null; record.signature = null; record.requested = null;
            }
            function releaseChannel(source) {
                for (const record of source.records.values()) retireImage(record);
                source.records.clear(); source.activeImages = 0; source.container = null; source.lastCount = -1; source.nextScan = 0; source.idle = 0;
            }
            function release() {
                for (const source of channels) {
                    source.refs.length = 0;
                    source.nextHostCheck = 0;
                    releaseChannel(source);
                }
                root = null;
                forceHosts = false;
            }
            function refreshHosts(now) {
                const forced = forceHosts;
                forceHosts = false;
                for (const source of channels) {
                    if (!forced) {
                        if (source.container && P.isAlive(source.container)) continue;
                        if (!source.container && now < source.nextHostCheck) continue;
                    }
                    const current = messageHost(root, source.path, source.refs);
                    source.nextHostCheck = current ? Infinity : now + 2000;
                    if (current === source.container) continue;
                    releaseChannel(source);
                    source.container = current;
                }
            }
            function render(record) {
                const host = parent(record.label);
                if (!P.isAlive(host)) { retireImage(record); return true; }
                if (record.image && parent(record.image) !== host) retireImage(record);
                if (!P.isAlive(record.image)) {
                    record.image = P.create("Image", host, "InjectedChatImage_" + U.PerfNowMs() + "_" + (++imageSerial),
                        { scaling: "stretch-to-fit-preserve-aspect", hittest: false });
                    record.signature = null; record.requested = null; record.visible = false;
                    if (!P.isAlive(record.image)) return false;
                    P.setVisible(record.image, false);
                }
                record.signature = P.syncStyles(record.image, IMAGE_STYLES, record.signature).sig;
                if (record.signature === null) return false;
                if (record.requested !== record.url) {
                    if (record.image.SetImage(record.url) === false) return false;
                    record.requested = record.url;
                }
                // SetImage dispatch is the last available signal for remote images.
                if (record.visible !== true) {
                    P.setVisible(record.image, true);
                    record.visible = true;
                }
                if (!record.labelStyle) record.labelStyle = P.createNativeStyleOwner({ preserveStyles: ["visibility"] });
                if (!record.labelStyle.apply(record.label, HIDDEN_LABEL)) {
                    P.setVisible(record.image, false);
                    record.visible = false;
                    return false;
                }
                return true;
            }
            function process(source) {
                const messages = U.FindPanelsByClass(source.container, "ChatMessage").slice(-MAX_MESSAGES), current = new Set(messages);
                let changed = false;
                for (const [message, record] of source.records) if (!current.has(message)) {
                    retireImage(record); source.records.delete(message); changed = true;
                }
                let succeeded = true;
                let activeImages = 0;
                for (const message of messages) {
                    if (!P.isAlive(message)) continue;
                    const label = findLabel(message), text = P.isAlive(label) ? String(label.text || "").trim() : "";
                    let record = source.records.get(message);
                    if (!record) {
                        record = { label: null, text: null, url: null, image: null, labelStyle: null, signature: null, requested: null };
                        source.records.set(message, record);
                    }
                    if (label !== record.label || text !== record.text) {
                        changed = true;
                        retireImage(record); record.label = label; record.text = text;
                        record.url = POSTIMAGES_IMAGE.test(text) ? text : null;
                    }
                    if (record.url) {
                        activeImages++;
                        if (!render(record)) succeeded = false;
                    }
                }
                source.activeImages = activeImages;
                source.idle = changed ? 0 : Math.min(8, source.idle + 1);
                return succeeded;
            }
            function rowsChanged(source) {
                if (source.activeImages === 0) return false;
                for (const [message, record] of source.records) {
                    if (!record.url) continue;
                    if (!P.isWithin(message, source.container) || !message.BHasClass("ChatMessage")) return true;
                    if (record.label && !P.isWithin(record.label, message)) return true;
                    if (parent(record.image) !== parent(record.label)) return true;
                }
                return false;
            }
            function update() {
                if (!running) return;
                const currentRoot = P.findHud($.GetContextPanel());
                if (currentRoot !== root) { release(); root = currentRoot; }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud") || !model) { release(); return; }
                const now = U.PerfNowMs();
                refreshHosts(now);
                for (const source of channels) {
                    if (!source.container) continue;
                    const count = source.container.GetChildCount();
                    if (count !== source.lastCount) { source.lastCount = count; source.nextScan = 0; }
                    if (count === 0 && source.records.size === 0) continue;
                    if (now < source.nextScan && !rowsChanged(source)) continue;
                    source.nextScan = process(source) ? now + Math.min(2500, 500 + source.idle * 250) : 0;
                }
            }
            function refresh() {
                model = Number(ctx.config.view().ENABLE_IMAGES_IN_CHAT) === 1;
                for (const source of channels) { source.nextScan = 0; source.lastCount = -1; }
                if (running) update();
            }
            function onGameStateChanged() {
                forceHosts = true;
                for (const source of channels) { source.nextHostCheck = 0; source.nextScan = 0; }
                if (running) update();
            }
            return {
                // Native message/text replacement has no verified delivery event.
                onEnable() {
                    running = true;
                    ctx.events.on("engine:game_state_changed", onGameStateChanged);
                    refresh();
                    loop = QOL.core.Scheduler.createPollLoop(update, 0.5, ctx.id);
                },
                onSettingsChanged: refresh,
                onDisable() {
                    running = false;
                    ctx.events.off("engine:game_state_changed", onGameStateChanged);
                    if (loop) loop.stop(); loop = null; release(); model = null;
                }
            };
        },
        test() {
            const hud = P.findHud($.GetContextPanel());
            return paths.some(path => messageHost(hud, path))
                ? { passed: true, name: "Native chat image sources", message: "Observed current message host" } : null;
        }
    });
})();
