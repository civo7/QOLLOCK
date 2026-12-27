(() => {
    "use strict";

    // Loaded before the tab modules. Controls are bound only at render time.
    const localize = (text, keepRawIfMissing = false) => {
        if (!text) return "";
        if (typeof globalThis.LocalizeSettingsText === "function") {
            return globalThis.LocalizeSettingsText(text, keepRawIfMissing);
        }
        if (typeof $.Localize === "function") {
            const str = String(text);
            if (str.startsWith("#")) return $.Localize(str);
            return str;
        }
        return String(text);
    };

    const isRussian = () => typeof globalThis.IsRussianSettingsLanguage === "function" &&
        globalThis.IsRussianSettingsLanguage();

    QOL.ui.renderer = { localize, isRussian };
})();
