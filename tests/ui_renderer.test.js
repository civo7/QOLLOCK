// tests/ui_renderer.test.js
// =============================================================================
// Unit tests for declarative UI renderer (panorama/scripts/ui/renderer.js)
// =============================================================================

"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const { Panel, Document } = require("../scripts/simulator/panel.js");
const { Clock } = require("../scripts/simulator/clock.js");

function createTestEnvironment() {
    const clock = new Clock(1000);
    const doc = new Document(clock);
    const rootPanel = doc.create("Panel", { id: "Root" });

    const scheduled = new Map();
    let schedId = 0;

    const mockDollar = {
        Msg: () => {},
        Schedule: (delaySec, cb) => {
            const id = ++schedId;
            const timer = setTimeout(cb, delaySec * 1000);
            scheduled.set(id, timer);
            return id;
        },
        CancelScheduled: (id) => {
            if (scheduled.has(id)) {
                clearTimeout(scheduled.get(id));
                scheduled.delete(id);
            }
        },
        CreatePanel: (type, parent, id, props) => {
            const p = doc.create(type, { id: id || "" });
            if (parent && typeof parent.addChild === "function") {
                parent.addChild(p);
            }
            if (type === "DropDown") {
                p._options = [];
                p._selectedId = null;
                p.AddOption = (optPanel) => {
                    p._options.push(optPanel);
                    p.addChild(optPanel);
                };
                p.SetSelected = (optId) => {
                    p._selectedId = optId;
                };
                p.GetSelected = () => {
                    return p._options.find((opt) => opt.id === p._selectedId) || null;
                };
            }
            if (type === "Slider") {
                p.min = 0;
                p.max = 100;
                p.value = 0;
            }
            if (type === "ToggleButton") {
                p.checked = false;
                p.SetSelected = (v) => { p.checked = !!v; };
            }
            return p;
        },
        GetContextPanel: () => rootPanel,
        DispatchEvent: () => {},
        Localize: (s) => s,
        RegisterForUnhandledEvent: () => {},
    };

    const sandbox = {
        $: mockDollar,
        QOL: {
            core: {
                panel: {
                    isAlive: (p) => !!(p && p.IsValid && p.IsValid()),
                    create: (type, parent, id, props) => mockDollar.CreatePanel(type, parent, id, props),
                    findRoot: () => rootPanel,
                },
            },
            ui: {},
            events: {
                emit: () => {},
            },
        },
        globalThis: null,
        setTimeout,
        clearTimeout,
    };
    sandbox.globalThis = sandbox;

    const rendererCode = fs.readFileSync(
        path.resolve(__dirname, "../panorama/scripts/ui/renderer.js"),
        "utf8"
    );
    vm.runInNewContext(rendererCode, sandbox);

    const windowCode = fs.readFileSync(
        path.resolve(__dirname, "../panorama/scripts/ui/window.js"),
        "utf8"
    );
    vm.runInNewContext(windowCode, sandbox);

    return {
        rootPanel,
        QOL: sandbox.QOL,
        renderer: sandbox.QOL.ui.renderer,
        window: sandbox.QOL.ui.window,
        sandbox,
        clock,
        doc,
    };
}

test("renderer: exports all required factory functions", () => {
    const { renderer } = createTestEnvironment();
    assert.ok(renderer, "QOL.ui.renderer must be defined");

    const expectedFns = [
        "createRow",
        "createResetButton",
        "createToggle",
        "createCheckbox",
        "createSlider",
        "createDropdown",
        "createButtonGroup",
        "createMultiToggle",
        "createPalette",
        "createAction",
        "createSeparator",
        "createSpacer",
        "createSectionHeader",
        "createSubsectionHeader",
        "createAnimatedInlineToggleSection",
        "createControl",
        "registerDependent",
        "updateDependents",
        "clearDependents",
        "pruneDeadDependents",
        "clearDependentsForContainer",
        "snapToStep",
        "localize",
    ];

    for (const fn of expectedFns) {
        assert.strictEqual(
            typeof renderer[fn],
            "function",
            `Expected renderer.${fn} to be a function`
        );
    }
});

test("renderer: snapToStep calculates correct increments and precision", () => {
    const { renderer } = createTestEnvironment();
    assert.strictEqual(renderer.snapToStep(12.345, 0.05, 0, 100), 12.35);
    assert.strictEqual(renderer.snapToStep(12.32, 0.05, 0, 100), 12.3);
    assert.strictEqual(renderer.snapToStep(7, 5, 0, 100), 5);
    assert.strictEqual(renderer.snapToStep(8, 5, 0, 100), 10);
    assert.strictEqual(renderer.snapToStep(150, 10, 0, 100), 100);
    assert.strictEqual(renderer.snapToStep(-10, 1, 0, 100), 0);
});

test("renderer: createToggle toggles state and invokes onChange callback", () => {
    const { renderer, rootPanel } = createTestEnvironment();
    const changeLog = [];

    const setting = {
        key: "TEST_TOGGLE",
        label: "Test Toggle Setting",
        default: false,
    };

    const result = renderer.createToggle(rootPanel, setting, false, (k, v) => {
        changeLog.push({ k, v });
    });

    assert.ok(result.row, "Toggle row must be created");
    assert.ok(result.button, "Toggle button panel must be created");
    assert.strictEqual(result.button.BHasClass("ToggleOn"), false);

    // Simulate clicking switch button
    const switchBtn = result.button.Children().find((c) => c.BHasClass("SwitchButton"));
    assert.ok(switchBtn, "SwitchButton must exist inside toggle button");
    switchBtn.activate();

    assert.strictEqual(changeLog.length, 1);
    assert.deepStrictEqual(changeLog[0], { k: "TEST_TOGGLE", v: true });
    assert.strictEqual(result.button.BHasClass("ToggleOn"), true);
});

test("renderer: createCheckbox toggles checkbox selection state", () => {
    const { renderer, rootPanel } = createTestEnvironment();
    let lastValue = null;

    const setting = {
        key: "TEST_CHECKBOX",
        label: "Test Checkbox Setting",
        default: false,
    };

    const result = renderer.createCheckbox(rootPanel, setting, false, (k, v) => {
        lastValue = v;
    });

    assert.ok(result.button, "Checkbox button panel must be created");
    assert.strictEqual(result.button.BHasClass("CitadelSettingsCheckbox"), true);

    result.button.activate();
    assert.strictEqual(lastValue, true);
    assert.strictEqual(result.button.BHasClass("IsSelected"), true);
});

test("renderer: createDropdown manages options and selection", () => {
    const { renderer, rootPanel } = createTestEnvironment();
    let selected = null;

    const setting = {
        key: "TEST_DROPDOWN",
        label: "Select Option",
        options: [
            { label: "Alpha", value: "a" },
            { label: "Beta", value: "b" },
            { label: "Gamma", value: "c" },
        ],
        default: "a",
    };

    const result = renderer.createDropdown(rootPanel, setting, "a", (k, v) => {
        selected = v;
    });

    assert.ok(result.dropdown, "DropDown panel must be created");
    assert.strictEqual(result.dropdown.BHasClass("SettingsDropDown"), true);

    // Change selection to Beta
    result.dropdown.SetSelected("opt_TEST_DROPDOWN_1");
    result.dropdown._fire("oninputsubmit");

    assert.strictEqual(selected, "b");
});

test("renderer: createButtonGroup updates active button on activation", () => {
    const { renderer, rootPanel } = createTestEnvironment();
    let activeKey = null;

    const setting = {
        key: "TEST_GROUP",
        options: [
            { label: "Low", value: 1 },
            { label: "Med", value: 2 },
            { label: "High", value: 3 },
        ],
        default: 1,
    };

    const result = renderer.createButtonGroup(rootPanel, setting, 1, (k, v) => {
        activeKey = v;
    });

    assert.strictEqual(result.buttons.length, 3);
    assert.strictEqual(result.buttons[0].btn.BHasClass("Active"), true);
    assert.strictEqual(result.buttons[1].btn.BHasClass("Active"), false);

    // Activate second button
    result.buttons[1].btn.activate();
    assert.strictEqual(activeKey, 2);
    assert.strictEqual(result.buttons[1].btn.BHasClass("Active"), true);
    assert.strictEqual(result.buttons[0].btn.BHasClass("Active"), false);
});

test("renderer: createResetButton marks dirty state when value differs from default", () => {
    const { renderer, rootPanel } = createTestEnvironment();
    let resetFired = false;

    const setting = {
        key: "TEST_RESET",
        default: 50,
    };

    const resetObj = renderer.createResetButton(rootPanel, setting, 75, (k, v) => {
        resetFired = (k === "TEST_RESET" && v === 50);
    });

    assert.ok(resetObj.button, "Reset button must exist");
    assert.strictEqual(resetObj.button.BHasClass("NotDefault"), true);

    // Trigger reset
    resetObj.button.activate();
    assert.strictEqual(resetFired, true);
    assert.strictEqual(resetObj.button.BHasClass("NotDefault"), false);
});

test("renderer: createControl dispatches dependsOn visibility", () => {
    const { renderer, rootPanel } = createTestEnvironment();

    const parentSetting = {
        key: "PARENT_TOGGLE",
        type: "toggle",
        default: false,
    };

    const childSetting = {
        key: "CHILD_TOGGLE",
        type: "toggle",
        default: true,
        dependsOn: { key: "PARENT_TOGGLE", value: true },
    };

    renderer.createControl(rootPanel, parentSetting, false, () => {});
    const childResult = renderer.createControl(rootPanel, childSetting, true, () => {}, {
        getDependencyValue: (k) => (k === "PARENT_TOGGLE" ? false : undefined),
    });

    const parentRow = childResult.row.GetParent();
    assert.ok(parentRow.BHasClass("QOLDependent"), "Child container must be QOLDependent");
    assert.strictEqual(parentRow.BHasClass("Collapsed"), true);

    // Now update parent setting to true
    renderer.updateDependents("PARENT_TOGGLE", true);
    assert.strictEqual(parentRow.BHasClass("Collapsed"), false);

    // Update parent setting back to false
    renderer.updateDependents("PARENT_TOGGLE", false);
    assert.strictEqual(parentRow.BHasClass("Collapsed"), true);
});

test("renderer: clearDependentsForContainer removes entries in cleared container without waiting for GC, preserving sibling containers", () => {
    const { renderer, rootPanel, doc } = createTestEnvironment();

    const containerA = doc.create("Panel", { id: "ContainerA" });
    const containerB = doc.create("Panel", { id: "ContainerB" });
    rootPanel.addChild(containerA);
    rootPanel.addChild(containerB);

    const subContainerA = doc.create("Panel", { id: "SubContainerA" });
    containerA.addChild(subContainerA);

    const childA = doc.create("Panel", { id: "ChildA" });
    subContainerA.addChild(childA);

    const childB = doc.create("Panel", { id: "ChildB" });
    containerB.addChild(childB);

    renderer.registerDependent("DEP_FEATURE", childA, true);
    renderer.registerDependent("DEP_FEATURE", childB, true);

    // Initial update: both receive update
    renderer.updateDependents("DEP_FEATURE", false);
    assert.strictEqual(childA.BHasClass("Collapsed"), true);
    assert.strictEqual(childB.BHasClass("Collapsed"), true);

    // Both panels remain alive / valid (simulating that GC has not run)
    assert.strictEqual(childA.IsValid(), true);
    assert.strictEqual(childB.IsValid(), true);

    // Prune containerA specifically
    renderer.clearDependentsForContainer(containerA);

    // Reset classes to verify subsequent update behavior
    childA.RemoveClass("Collapsed");
    childB.RemoveClass("Collapsed");

    // Update again: childA must NOT receive update, childB MUST receive update
    renderer.updateDependents("DEP_FEATURE", false);
    assert.strictEqual(childA.BHasClass("Collapsed"), false, "childA in cleared container must not be updated");
    assert.strictEqual(childB.BHasClass("Collapsed"), true, "childB in live containerB must still receive update");

    // Update to true: childB responds
    renderer.updateDependents("DEP_FEATURE", true);
    assert.strictEqual(childB.BHasClass("Collapsed"), false, "childB in live containerB must respond to true value");
});

test("renderer: pruneDeadDependents cleans up invalid panels and empty keys", () => {
    const { renderer, rootPanel, doc } = createTestEnvironment();

    const container = doc.create("Panel", { id: "DeadContainer" });
    rootPanel.addChild(container);
    const child = doc.create("Panel", { id: "DeadChild" });
    container.addChild(child);

    renderer.registerDependent("DEAD_DEP", child, true);

    child._destroy();
    assert.strictEqual(child.IsValid(), false);

    renderer.pruneDeadDependents();

    assert.doesNotThrow(() => {
        renderer.updateDependents("DEAD_DEP", true);
    });
});

test("window: renderTab in globalThis.gSearchCollectMode does not clear live dependents, but normal renderTab does", () => {
    const { renderer, window: win, sandbox, rootPanel, doc } = createTestEnvironment();

    const tabContainer = doc.create("Panel", { id: "TabContainer" });
    const otherContainer = doc.create("Panel", { id: "OtherContainer" });
    rootPanel.addChild(tabContainer);
    rootPanel.addChild(otherContainer);

    const depChild = doc.create("Panel", { id: "DepChild" });
    tabContainer.addChild(depChild);

    const otherDepChild = doc.create("Panel", { id: "OtherDepChild" });
    otherContainer.addChild(otherDepChild);

    renderer.registerDependent("SEARCH_DEP", depChild, true);
    renderer.registerDependent("SEARCH_DEP", otherDepChild, true);

    // Initial check: updating affects both depChild and otherDepChild
    renderer.updateDependents("SEARCH_DEP", false);
    assert.strictEqual(depChild.BHasClass("Collapsed"), true);
    assert.strictEqual(otherDepChild.BHasClass("Collapsed"), true);

    depChild.RemoveClass("Collapsed");
    otherDepChild.RemoveClass("Collapsed");

    // 1. In search collect mode: renderTab should NOT clear dependents or delete children
    sandbox.globalThis.gSearchCollectMode = true;
    win.renderTab("AnyTab", tabContainer);

    // Dependent should still be registered and respond to update
    assert.strictEqual(depChild.IsValid(), true);
    renderer.updateDependents("SEARCH_DEP", false);
    assert.strictEqual(depChild.BHasClass("Collapsed"), true, "depChild should still respond after search collect renderTab");
    assert.strictEqual(otherDepChild.BHasClass("Collapsed"), true, "otherDepChild should still respond after search collect renderTab");

    depChild.RemoveClass("Collapsed");
    otherDepChild.RemoveClass("Collapsed");

    // 2. In normal mode (not search collect): renderTab SHOULD clear dependents and container children
    sandbox.globalThis.gSearchCollectMode = false;
    win.renderTab("AnyTab", tabContainer);

    assert.strictEqual(depChild.IsValid(), false, "depChild should be deleted by RemoveAndDeleteChildren");
    assert.strictEqual(otherDepChild.IsValid(), true, "otherDepChild should remain alive");

    // Updating search dep should still safely update live controls in other containers
    renderer.updateDependents("SEARCH_DEP", false);
    assert.strictEqual(otherDepChild.BHasClass("Collapsed"), true, "otherDepChild should still be updated");
});
