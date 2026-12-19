'use strict';

// Newman loads reporters with require('newman-reporter-<name>'). To run the demo from a clone of
// this repository, link the package into its own node_modules (a junction works on Windows without
// admin rights).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const link = path.join(root, 'node_modules', require(path.join(root, 'package.json')).name);

try {
    if (fs.realpathSync(link) === root) { return; }
    fs.rmSync(link, { recursive: true, force: true });
}
catch (error) {
    // the link does not exist yet
}

fs.mkdirSync(path.dirname(link), { recursive: true });
fs.symlinkSync(root, link, 'junction');
