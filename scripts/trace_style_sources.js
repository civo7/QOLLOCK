"use strict";

const path = require("node:path");
const trace = require("../tools/panorama/trace_style_sources.cjs");
const root = path.resolve(__dirname, "..");

if (require.main === module) trace.runCli(process.argv.slice(2), root, "scripts/trace_style_sources.js");

function inspect(options) {
    return trace.inspect({ root, ...options });
}

module.exports = { inspect, parseStyle: trace.parseStyle };
