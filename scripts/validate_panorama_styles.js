"use strict";

const path = require("node:path");
const styles = require("../tools/panorama/validate_styles.cjs");

if (require.main === module) {
    styles.runCli([process.argv[2] || path.join(__dirname, "..", "panorama", "styles")]);
}

module.exports = styles;
