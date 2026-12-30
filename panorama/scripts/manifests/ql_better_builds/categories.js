"use strict";

(() => {
    const { panel } = QOL.core;
    const { isAlive, findChild, setClass } = panel;

    // Native category heights are author-resolution dependent. Keep the
    // original height as a minimum and return it when editing or disabling.
    function watchCategories(life, root, resolve, editing) {
        let view = null;
        const fitted = new Map();
        function restore(category, original) {
            if (!isAlive(category)) return;
            if (category.style.height === "fit-children") category.style.height = original.height;
            category.style.minHeight = original.minHeight || null;
        }
        function release() {
            setClass(view, "QolBuildsFit", false);
            for (const [category, original] of fitted) restore(category, original);
            fitted.clear();
            view = null;
        }
        function update() {
            const next = resolve();
            if (next !== view) release();
            view = next;
            const box = findChild(view, "CategoryContainer");
            const enabled = !!box && !root.BHasClass("GemWholeOff") && !editing();
            setClass(view, "QolBuildsFit", enabled);
            for (const [category, original] of fitted) {
                if (enabled && isAlive(category) && category.GetParent() === box) continue;
                restore(category, original);
                fitted.delete(category);
            }
            if (!enabled) return;
            for (let i = 0, n = box.GetChildCount(); i < n; i++) {
                const category = box.GetChild(i);
                const { height, minHeight } = category.style;
                if (!height || height === "fit-children") continue;
                const previous = fitted.get(category);
                fitted.set(category, { height, minHeight: previous ? previous.minHeight : minHeight });
                category.style.minHeight = height;
                category.style.height = "fit-children";
            }
        }
        let pending = false;
        function refresh() {
            if (pending) return;
            pending = true;
            life.schedule(0, () => { pending = false; update(); });
        }
        life.subscribe("CitadelShopHeroBuildItemsChanged", refresh);
        life.onDispose(release);
        refresh();
        return refresh;
    }

    QOL.features.betterBuilds.watchCategories = watchCategories;
})();
