// OWNS: URL image children and temporary suppression of their source labels.
// Sources: hud.xml, citadel_hud_top_bar_chat.xml and chat.xml.
(() => {
    "use strict";
    const ID = "ql_chat_images", MAX_MESSAGES = 80;
    const POSTIMAGES_IMAGE = /^https:\/\/i\.postimg\.cc\/[a-z0-9]{1,32}\/(?:[a-z0-9._~-]|%20){1,240}\.(?:png|jpe?g|webp|gif)$/i;
    const IMAGE_STYLES = { maxWidth: "150px", maxHeight: "150px" };
    const HIDDEN_LABEL = { visibility: "collapse" };
    QOL.core.FeatureRegistry.register({
        id: ID, enableKey: "ENABLE_IMAGES_IN_CHAT", enabledByDefault: false,
        settings: [{ key: "ENABLE_IMAGES_IN_CHAT", type: "toggle" }],
        create(ctx) {
            const P = QOL.core.panel, U = QOL.utils, findLabel = QOL.core.chatMessages.findLabel;
            const channel = (team, bottom = false) => ({ team, bottom,
                container: null, lastCount: -1, records: new Map(), nextScan: 0, idle: 0 });
            const channels = [
                channel("Team1Chat"), channel("Team2Chat"), channel(null, true)
            ];
            let running = false, model = null, root = null, loop = null, imageSerial = 0;
            let topChatCache = null, bottomChatCache = null;
            function parent(panel) { return P.isAlive(panel) ? panel.GetParent() : null; }
            const belongs = (panel, owner) => P.isWithin(panel, owner);
            function retireImage(record) {
                if (P.isAlive(record.image)) { P.setVisible(record.image, false); P.delete(record.image); }
                if (record.labelStyle) { record.labelStyle.clear(); record.labelStyle = null; }
                record.image = null; record.signature = null; record.requested = null;
            }
            function releaseChannel(source) {
                for (const record of source.records.values()) retireImage(record);
                source.records.clear(); source.container = null; source.lastCount = -1; source.nextScan = 0; source.idle = 0;
            }
            function release() {
                for (const source of channels) releaseChannel(source);
                topChatCache = bottomChatCache = root = null;
            }
            function render(record) {
                const host = parent(record.label);
                if (!record.url || !P.isAlive(host)) { retireImage(record); return true; }
                if (P.isAlive(record.image) && parent(record.image) !== host) retireImage(record);
                if (!P.isAlive(record.image)) {
                    record.image = P.create("Image", host, "InjectedChatImage_" + U.PerfNowMs() + "_" + (++imageSerial),
                        { scaling: "stretch-to-fit-preserve-aspect", hittest: false });
                    record.signature = null; record.requested = null;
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
                if (record.image.visible !== true) {
                    P.setVisible(record.image, true);
                    if (record.image.visible !== true) {
                        record.labelStyle?.clear();
                        return false;
                    }
                }
                if (!record.labelStyle) record.labelStyle = P.createNativeStyleOwner({ preserveStyles: ["visibility"] });
                if (!record.labelStyle.apply(record.label, HIDDEN_LABEL)) {
                    P.setVisible(record.image, false);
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
                    if (!render(record)) succeeded = false;
                }
                source.idle = changed ? 0 : Math.min(8, source.idle + 1);
                return succeeded;
            }
            function prune(source) {
                for (const [message, record] of source.records) {
                    if (!P.isAlive(message) || !message.BHasClass("ChatMessage") || !belongs(message, source.container)) {
                        retireImage(record); source.records.delete(message); source.nextScan = 0;
                    } else if (record.label && (!P.isAlive(record.label) || !belongs(record.label, message))) {
                        retireImage(record); record.label = null; record.text = null; record.url = null; source.nextScan = 0;
                    } else if (record.url && (!P.isAlive(record.image) || parent(record.image) !== parent(record.label))) {
                        retireImage(record); source.nextScan = 0;
                    }
                }
            }
            function update() {
                if (!running) return;
                const currentRoot = P.findHud($.GetContextPanel());
                if (currentRoot !== root) { release(); root = currentRoot; }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud") || !model) { release(); return; }
                if (!P.isAlive(topChatCache) || !P.isAlive(bottomChatCache)) {
                    const core = P.findChildByClass(root, "HudCore");
                    if (!P.isAlive(topChatCache)) topChatCache = P.findChildByClass(P.findChild(core, "TopBar"), "ChatContainer");
                    if (!P.isAlive(bottomChatCache)) {
                        const lines = P.findChild(P.findChild(core, "Chat"), "ChatLinesArea");
                        bottomChatCache = P.findChild(P.findChildByClass(lines, "ChatLinesWrapper"), "ChatMessages");
                    }
                }
                const now = U.PerfNowMs();
                for (const source of channels) {
                    let current = source.container;
                    if (!P.isAlive(current)) {
                        current = source.bottom ? bottomChatCache : P.findChild(P.findChild(topChatCache, source.team), "Messages");
                        if (current !== source.container) { releaseChannel(source); source.container = current; }
                    }
                    if (!P.isAlive(current)) continue;
                    const count = current.GetChildCount();
                    if (count !== source.lastCount) { source.lastCount = count; source.nextScan = 0; }
                    if (source.records.size > 0) prune(source);
                    if (now < source.nextScan) continue;
                    if (count === 0 && source.records.size === 0) { source.nextScan = now + 2000; continue; }
                    if (process(source)) source.nextScan = now + Math.min(2500, 500 + source.idle * 250);
                }
            }
            function refresh() {
                model = Number(ctx.config.view().ENABLE_IMAGES_IN_CHAT) === 1;
                for (const source of channels) { source.nextScan = 0; source.lastCount = -1; }
                if (running) update();
            }
            return {
                // Native message/text replacement has no verified delivery event.
                onEnable() { running = true; refresh(); loop = QOL.core.Scheduler.createPollLoop(update, 0.5, ctx.id); },
                onSettingsChanged: refresh,
                onDisable() { running = false; if (loop) loop.stop(); loop = null; release(); model = null; }
            };
        },
        test() {
            const hud = QOL.core.panel.findHud($.GetContextPanel());
            const top = QOL.core.panel.findTraverse(hud, "Messages"), bottom = QOL.core.panel.findTraverse(hud, "ChatMessages");
            return top || bottom ? { passed: true, name: "Native chat image sources", message: "Observed current message host" } : null;
        }
    });
})();
