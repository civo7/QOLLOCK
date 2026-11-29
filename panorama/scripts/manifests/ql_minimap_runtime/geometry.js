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
            ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "gameplay_hud", { className: "clamp_width" }]
        });
        let host = null, location = null;
        let panels = [];
        const owned = P.createNativeStyleOwner();
        let diagnosticPlans = [];
        let diagnosticTargets = null;
        const roles = { minimap_persp: "host", minimap_container: "viewport", minimap_frame: "frame", HudMinimapContainer: "nativeContainer", hud_minimap: "renderer" };
        const role = panel => roles[panel.id];
        let plannedView = null, plannedFixedIcons = false, plannedHidden = false, plannedControls = null;
        let plans = {};

        function resolve(root) {
            const nextHost = resolver.resolve(root);
            host = nextHost;
            const nextLocation = P.findChild(host, "minimap_location");
            const container = P.findChild(host, "minimap_container");
            const nativeContainer = P.findChild(container, "HudMinimapContainer");
            const renderer = P.findChild(nativeContainer, "hud_minimap");
            const next = [host, container, P.findChild(container, "minimap_frame"), nativeContainer, renderer].filter(P.isAlive);
            const changed = next.length !== panels.length || next.some((panel, index) => panel !== panels[index]);
            if (changed || location !== nextLocation) {
                location = nextLocation;
                owned.retain(location ? [...next, location] : next);
                panels = next;
            }
            return { host, viewport: container, renderer };
        }

        function plan(view, fixedIcons, hidden, diagnosticControls) {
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
                        marginBottom: marginBottom + "px", marginLeft: marginLeft + "px", opacity: "1"
                    };
                    // Keep the viewport inside the host's layout bounds for
                    // native pointer handling without scaling the host itself.
                    if (!diagnosticControls?.releaseViewport) {
                        styles.minWidth = sizeText;
                        styles.minHeight = Math.round(size + hostBottomPadding) + "px";
                    }
                    if (drawOverUi) styles.zIndex = "2147483647";
                } else if (panelRole !== "renderer" && fixedIcons) {
                    styles = { width: sizeText, height: sizeText };
                }
                if (panelRole === "viewport") {
                    Object.assign(styles, {
                        uiScale: fixedIcons ? "100%" : Number((size / 400 * 100).toFixed(2)) + "%",
                        horizontalAlign: zoomed ? "center" : "right", verticalAlign: zoomed ? "center" : "bottom",
                        align: zoomed ? "center center" : "right bottom",
                        margin: "0px", marginTop: "0px", marginRight: "0px", marginBottom: "0px", marginLeft: "0px"
                    });
                    // Fade the square viewport independently of the host's
                    // native labels and hints.
                    if (!diagnosticControls?.releasePlacement) styles.opacity = hidden ? "0.00" : String(opacity);
                }
                if (isHost && diagnosticControls?.releasePlacement) {
                    for (const key of ["align", "horizontalAlign", "verticalAlign", "margin", "marginTop", "marginRight", "marginBottom", "marginLeft", "opacity", "transformOrigin", "zIndex"]) delete styles[key];
                }
                const released = diagnosticControls?.releaseGeometryRoles?.includes(panelRole) || (!isHost && diagnosticControls?.releaseViewport);
                result[panelId] = { styles: released ? {} : styles,
                    classes: !released && panelRole === "renderer" ? { [fixedClass]: fixedIcons } : {} };
            }
            return result;
        }

        function apply(view, fixedIcons, hidden, diagnosticControls) {
            if (view !== plannedView || fixedIcons !== plannedFixedIcons || hidden !== plannedHidden || diagnosticControls !== plannedControls) {
                plannedView = view;
                plannedFixedIcons = fixedIcons;
                plannedHidden = hidden;
                plannedControls = diagnosticControls;
                plans = plan(view, fixedIcons, hidden, diagnosticControls);
            }
            diagnosticTargets = diagnosticControls ? panels : null;
            if (diagnosticControls || diagnosticPlans.length) diagnosticPlans = [];
            let complete = true;
            for (const panel of panels) {
                const { styles: wantedStyles, classes } = plans[panel.id];
                const applied = owned.apply(panel, wantedStyles, classes);
                complete = applied && complete;
                if (diagnosticControls) diagnosticPlans.push({ role: role(panel), desired: { ...wantedStyles }, classes, applied });
            }
            if (location) {
                // The district label is a sibling of the viewport. Leave its
                // native district visibility gate and custom placement alone.
                complete = owned.apply(location, hidden && !diagnosticControls?.releasePlacement ? { opacity: "0.00" } : {}) && complete;
            }
            return complete;
        }

        function release(retainDiagnosticTargets = false) {
            diagnosticTargets = retainDiagnosticTargets ? panels : null;
            const complete = owned.clear();
            panels = [];
            host = location = null;
            resolver.reset();
            diagnosticPlans = [];
            return complete;
        }
        const inspect = () => ({ targets: Object.fromEntries((diagnosticTargets || panels).map(panel => [role(panel), {
            ...Q.core.minimapProbe.panelState(panel), code: Object.fromEntries(["width", "height", "minWidth", "minHeight", "uiScale", "overflow", "preTransformScale2d", "transformOrigin", "align", "horizontalAlign", "verticalAlign", "margin", "opacity", "zIndex", "visibility"].map(key => [key, P.isAlive(panel) ? panel.style[key] || "" : ""]))
        }])),
            plans: diagnosticPlans.map(plan => ({ ...plan, desired: { ...plan.desired }, classes: { ...plan.classes } })) });
        return { resolve, apply, release, inspect, verify: owned.verify, isReleased: owned.isReleased, resetDiscovery: () => resolver.reset() };
    }
    Q.features.minimapGeometry = { create };
})();
