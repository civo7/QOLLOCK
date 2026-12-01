// Appearance controls for the HUD performance overlay.
(() => {
    "use strict";
    const C = QOL.presentation;
    const { toggle, field: f } = C.fields;
    C.register([
        { id: "performance", name: "Performance Overlay", group: "Overlay", path: ["QOL_PerfOverlay"], fields: [
            toggle("ENABLE_PERF_OVERLAY"), f("PERF_OVERLAY_OPACITY", "Opacity")
        ] }
    ]);
})();
