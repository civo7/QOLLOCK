// OWNS: Signature icon flash class with cached abilities & slot panels.
(() => {
    "use strict";
    const FLASH_CLASS = "qol_signature_cooldown_pressed";
    const FLASH_MS = 220;
    const MISS_BACKOFF_MS = 1000;

    QOL.core.FeatureRegistry.register({
        id: "ql_sigflash",
        enableKey: "ENABLE_PASSIVE_COOLDOWN",
        enabledByDefault: false,
        settings: [{ key: "ENABLE_PASSIVE_COOLDOWN", type: "toggle" }],
        create(ctx) {
            const P = QOL.core.panel;
            const sigResolver = QOL.panelCache.createIdResolver("hud_signature", {
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "AbilitiesContainer"],
                validateOwnerPath: true, retryMs: MISS_BACKOFF_MS, refreshMs: 4000
            });
            const slots = [1, 2, 3, 4].map(i => ({
                id: "slot_signature_" + i,
                icon: null,
                binding: null,
                pressed: false,
                lastActive: false,
                until: 0,
                nextScanMs: 0
            }));
            let signaturePanel = null, abilitiesGroup = null, abilitiesPanel = null;
            let enabled = false, loop = null;

            function releaseSlot(slot) {
                if (slot.lastActive || P.isAlive(slot.icon)) P.setClass(slot.icon, FLASH_CLASS, false);
                slot.icon = slot.binding = null;
                slot.pressed = false;
                slot.lastActive = false;
                slot.until = 0;
                slot.nextScanMs = 0;
            }

            function release() {
                for (let i = 0; i < slots.length; i++) releaseSlot(slots[i]);
                signaturePanel = abilitiesGroup = abilitiesPanel = null;
                sigResolver.reset();
            }

            function ensureSlot(slot, abilities, now) {
                if (P.isAlive(slot.icon) && P.isAlive(slot.binding)) {
                    const keys = slot.binding.GetParent();
                    const button = P.isAlive(keys) ? keys.GetParent() : null;
                    if (slot.icon.id === slot.id && slot.binding.id === "ability_binding_component" &&
                        slot.icon.GetParent() === abilities && P.hasClassToken(keys, "ability_key_container") &&
                        P.isAlive(button) && button.id === "button_container" && button.GetParent() === slot.icon) return true;
                    releaseSlot(slot);
                }
                if (now < slot.nextScanMs) return false;
                slot.nextScanMs = now + MISS_BACKOFF_MS;
                const icon = P.findChild(abilities, slot.id);
                const btn = P.findChild(icon, "button_container");
                const keyContainer = P.findChildByClass(btn, "ability_key_container");
                const binding = P.findChild(keyContainer, "ability_binding_component");
                if (icon !== slot.icon || binding !== slot.binding) {
                    P.setClass(slot.icon, FLASH_CLASS, false);
                    slot.icon = icon;
                    slot.binding = binding;
                    slot.pressed = false;
                    slot.until = 0;
                }
                return P.isAlive(icon) && P.isAlive(binding);
            }

            function syncLoop(wanted) {
                if (wanted) {
                    if (!loop) loop = QOL.core.Scheduler.createPollLoop(update, 0.2, ctx.id);
                } else if (loop) {
                    loop.stop();
                    loop = null;
                }
            }

            function update() {
                if (!enabled) { syncLoop(false); return; }
                const root = $.GetContextPanel();
                const hud = P.findHud(root);
                if (P.isAlive(hud) && QOL.core.hud.isInHideout(hud)) {
                    release(); syncLoop(false); return;
                }
                syncLoop(true);
                const current = sigResolver.resolve(root);
                if (current !== signaturePanel) {
                    for (let i = 0; i < slots.length; i++) releaseSlot(slots[i]);
                    signaturePanel = current;
                    abilitiesGroup = abilitiesPanel = null;
                }
                if (!P.isAlive(signaturePanel)) return;
                if (!P.isAlive(abilitiesPanel) || abilitiesPanel.GetParent() !== abilitiesGroup ||
                    !P.isAlive(abilitiesGroup) || abilitiesGroup.GetParent() !== signaturePanel ||
                    !P.hasClassToken(abilitiesGroup, "hud_abilities")) {
                    abilitiesGroup = P.findChildByClass(signaturePanel, "hud_abilities");
                    const nextAbilities = P.findChild(abilitiesGroup, "abilities");
                    if (nextAbilities !== abilitiesPanel) for (const slot of slots) releaseSlot(slot);
                    abilitiesPanel = nextAbilities;
                    if (!P.isAlive(abilitiesPanel)) return;
                }
                const now = Date.now();
                for (let i = 0; i < slots.length; i++) {
                    const slot = slots[i];
                    if (!ensureSlot(slot, abilitiesPanel, now)) continue;
                    const pressed = P.hasClassToken(slot.binding, "IsPressed") || P.hasClassToken(slot.binding, "DownActivated");
                    if (pressed && !slot.pressed &&
                        (P.hasClassToken(slot.icon, "cooling_down") || P.hasClassToken(slot.icon, "ability_not_ready"))) {
                        slot.until = now + FLASH_MS;
                    }
                    slot.pressed = pressed;
                    const active = slot.until > now;
                    if (!active) slot.until = 0;
                    if (slot.lastActive !== active) {
                        P.setClass(slot.icon, FLASH_CLASS, active);
                        slot.lastActive = active;
                    }
                }
            }

            function refreshSettings() {
                release();
                enabled = Number(ctx.config.view().ENABLE_PASSIVE_COOLDOWN) === 1;
                update();
            }

            return {
                onEnable() {
                    ctx.events.on("engine:game_state_changed", update);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    ctx.events.off("engine:game_state_changed", update);
                    syncLoop(false);
                    QOL.core.Scheduler.cancelAllForFeature(ctx.id);
                    release();
                    enabled = false;
                }
            };
        },
        test() {
            const panel = QOL.core.panel.findTraverse($.GetContextPanel(), "hud_signature");
            if (!panel) return null;
            return { passed: true, name: "Signature flash panel exists", message: "", assertions: [{ passed: true, name: "hud_signature panel exists" }] };
        }
    });
})();
