'use strict';
const os = require('node:os');
function systemCheck() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  const nodeSupported = (major === 22 && minor >= 13) || major === 24 || major === 26;
  const ipv6InterfacePresent = Object.values(os.networkInterfaces()).flat().some(i => !i.internal && i.family === 'IPv6');
  return {
    platform: process.platform, architecture: process.arch, node: process.versions.node,
    nodeSupported, websocketAvailable: typeof globalThis.WebSocket === 'function',
    ipv6InterfacePresent,
    // Interface presence alone cannot prove multicast, discovery or device reachability.
    matterNetwork: 'unverified', hardwareCertification: 'unverified',
    matterController: 'available-on-demand', memoryMiB: Math.round(process.memoryUsage().rss / 1048576),
    totalMemoryMiB: Math.round(os.totalmem() / 1048576)
  };
}
module.exports = { systemCheck };
