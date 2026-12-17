// Minimap presentation owns the viewport geometry, not the native map model.
// The fixed-icon renderer class preserves native zoom-surface proportions in CSS.
(() => {
    "use strict";
    const Q = globalThis.QOL;
    const P = Q.core.panel;
    const fixedClass = "QOLFixedMinimapIcons";
    const hostBottomPadding = 15; // #minimap_persp in native hud.css
    function create() {
        const resolver = Q.panelCache.createIdResolver("minimap_persp", {
            ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "gameplay_hud", { className: "clamp_width" }],
            refreshMs: 2000
        });
        let host = null, clamp = null, location = null;
        let panels = [];
        const owned = P.createNativeStyleOwner();
        const roles = { minimap_persp: "host", minimap_container: "viewport", minimap_frame: "frame", HudMinimapContainer: "nativeContainer", hud_minimap: "renderer" };
        let plannedView = null, plannedFixedIcons = false, plannedHidden = false;
        let plans = {};

        function resolve(root, force) {
            // A view event may be the only update. Polls must also see promoted native children immediately.
            const moved = !force && host && P.findChild(clamp, "minimap_persp") !== host;
            const nextHost = resolver.resolve(root, force || moved);
            if (force || moved || nextHost !== host) clamp = nextHost?.GetParent() || null;
            host = nextHost;
            const nextLocation = P.findChild(host, "minimap_location");
            const container = P.findChild(host, "minimap_container");
            const frame = P.findChild(container, "minimap_frame");
            const nativeContainer = P.findChild(container, "HudMinimapContainer");
            const renderer = P.findChild(nativeContainer, "hud_minimap");
            const locChanged = location !== nextLocation;
            if (!locChanged && panels.length === 5 &&
                panels[0] === host && panels[1] === container && panels[2] === frame &&
                panels[3] === nativeContainer && panels[4] === renderer &&
                P.isAlive(host) && P.isAlive(container) && P.isAlive(frame) &&
                P.isAlive(nativeContainer) && P.isAlive(renderer)) {
                return { host, viewport: container, renderer, changed: false };
            }
            const next = [host, container, frame, nativeContainer, renderer].filter(P.isAlive);
            const changed = next.length !== panels.length || next.some((panel, index) => panel !== panels[index]);
            if (changed || locChanged) {
                location = nextLocation;
                owned.retain(location ? [...next, location] : next);
                panels = next;
            }
            return { host, viewport: container, renderer, changed: changed || locChanged };
        }

        function plan(view, fixedIcons, hidden) {
            const { size, zoomed, x, y, opacity, drawOverUi } = view;
            const sizeText = Math.round(size) + "px";
            const result = {};
            for (const [panelId, panelRole] of Object.entries(roles)) {
                const isHost = panelRole === "host";
                let styles = {};
                if (isHost) {
                    const marginRight = zoomed ? 0 : 30 - x;
                    const marginBottom = zoomed ? 0 : 30 + y;
                    const marginTop = zoomed ? -y : 0;
                    const marginLeft = zoomed ? x : 0;
                    styles = {
                        uiScale: "100%", overflow: "noclip",
                        preTransformScale2d: "1.00, 1.00", transformOrigin: zoomed ? "50% 50%" : "100% 100%",
                        horizontalAlign: zoomed ? "center" : "right", verticalAlign: zoomed ? "center" : "bottom",
                        align: zoomed ? "center center" : "right bottom",
                        margin: `${marginTop}px ${marginRight}px ${marginBottom}px ${marginLeft}px`,
                        marginTop: marginTop + "px", marginRight: marginRight + "px",
                        marginBottom: marginBottom + "px", marginLeft: marginLeft + "px", opacity: "1",
                        minWidth: sizeText,
                        minHeight: Math.round(size + hostBottomPadding) + "px"
                    };
                    if (drawOverUi) styles.zIndex = "2147483647";
                } else if (panelRole !== "renderer" && fixedIcons) {
                    styles = { width: sizeText, height: sizeText };
                }
                if (panelRole === "viewport") {
                    Object.assign(styles, {
                        uiScale: fixedIcons ? "100%" : Number((size / 400 * 100).toFixed(2)) + "%",
                        horizontalAlign: zoomed ? "center" : "right", verticalAlign: zoomed ? "center" : "bottom",
                        align: zoomed ? "center center" : "right bottom",
                        margin: "0px", marginTop: "0px", marginRight: "0px", marginBottom: "0px", marginLeft: "0px",
                        opacity: hidden ? "0.00" : String(opacity)
                    });
                }
                result[panelId] = { styles, classes: panelRole === "renderer" ? { [fixedClass]: fixedIcons } : {} };
            }
            return result;
        }

        function apply(view, fixedIcons, hidden) {
            if (view !== plannedView || fixedIcons !== plannedFixedIcons || hidden !== plannedHidden) {
                plannedView = view;
                plannedFixedIcons = fixedIcons;
                plannedHidden = hidden;
                plans = plan(view, fixedIcons, hidden);
            }
            let complete = true;
            for (const panel of panels) {
                const { styles: wantedStyles, classes } = plans[panel.id];
                complete = owned.apply(panel, wantedStyles, classes) && complete;
            }
            if (location) {
                complete = owned.apply(location, hidden ? { opacity: "0.00" } : {}) && complete;
            }
            return complete;
        }

        function release() {
            const complete = owned.clear();
            panels = [];
            host = clamp = location = null;
            resolver.reset();
            return complete;
        }
        return { resolve, apply, release, isReleased: owned.isReleased };
    }
    Q.features.minimapGeometry = { create };
})();
