import { HA_COMMON_KEYS } from '@api-interfaces';
import { confValues } from '../host/components/haRestart/confChangedKeys';
import { findHostMatchingHaPeer, hostMatchesHaPeer } from '../host/haPeerUtils';

// A value the node may read otherwise than the file says to us: never the same as another.
const UNSURE = Symbol('unsure');

/**
 * The value of each common key (HA_COMMON_KEYS) a node reads from its cubrid_ha.conf `text`, as the engine loads it:
 * [common] (and the keys before any section), then [%<host>|*] of the node's own host name, both sections named
 * without case. A key set in a [%<host>|<account>] section of the node is unsure (the account the engine runs under
 * is not known here), and so is one set in any [%...] section when the node's name (`node`) is not known.
 */
function nodeValues(text, node) {
  const values = confValues(text);
  const host = node ? String(node).toLowerCase() : null;
  const read = new Map(HA_COMMON_KEYS.map((key) => [key, values.get(key)]));
  const unsure = new Set();
  for (const [name, value] of values) {
    const at = /^\[%([^|\]]*)\|([^\]]*)\] (.+)$/.exec(name);
    if (!at || !read.has(at[3])) continue;
    const [, sectionHost, account, key] = at;
    if (host === null) unsure.add(key);
    else if (sectionHost.trim().toLowerCase() !== host) continue;
    else if (account.trim() === '*') read.set(key, value);
    else unsure.add(key);
  }
  for (const key of unsure) read.set(key, UNSURE);
  return read;
}

/**
 * The common keys (HA_COMMON_KEYS) whose value the node `otherNode` reads from its cubrid_ha.conf (`other`) differs
 * from what this node (`ownNode`) reads from `own`, or may differ: a key a host section of either may set otherwise
 * (nodeValues) is never taken as the same.
 */
export function commonKeysDiffering(own, other, { ownNode = null, otherNode = null } = {}) {
  const a = nodeValues(own, ownNode);
  const b = nodeValues(other, otherNode);
  return HA_COMMON_KEYS.filter((key) => a.get(key) === UNSURE || a.get(key) !== b.get(key));
}

/** This host's own node name: the heartbeat list's current node, else the HA node matching the host's address; null if none. */
export function ownNodeName({ hostUid, hosts, haNodes, currentNode = null }) {
  if (currentNode) return currentNode;
  const self = hosts.find((h) => h.uid === hostUid);
  return (self && (haNodes ?? []).find((node) => hostMatchesHaPeer(self, node))?.hostname) || null;
}

/** The nodes of a heartbeat list answer (hanodelist blocks), and the name of the node that answered. */
export function heartbeatNodes(hb) {
  const nodes = (Array.isArray(hb?.hanodelist) ? hb.hanodelist : []).flatMap((block) => (Array.isArray(block?.node) ? block.node : []));
  return { nodes: nodes.filter((n) => n?.hostname), current: hb?.currentnode?.trim() || null };
}

/**
 * The other HA nodes of a host, each with how it can be compared:
 * { node, name, hostUid?, status: 'compare' | 'unregistered' | 'notConnected' }.
 * A node is matched to a registered host by its address. The host's own node is left out: the one named
 * `currentNode` (the heartbeat list's currentnode), else the one matching the host's address.
 */
export function haPeersToCompare({ hostUid, hosts, authorizedHosts, haNodes, currentNode = null }) {
  const self = hosts.find((h) => h.uid === hostUid);
  const isSelf = (node) => (currentNode ? node.hostname === currentNode : Boolean(self && hostMatchesHaPeer(self, node)));
  return (haNodes ?? [])
    .filter((node) => !isSelf(node))
    .map((node) => {
      const name = node.hostname || node.ip;
      const host = findHostMatchingHaPeer(hosts, node, hostUid);
      if (!host) return { node, name, status: 'unregistered' };
      if (!authorizedHosts.includes(host.uid)) return { node, name, hostUid: host.uid, status: 'notConnected' };
      return { node, name, hostUid: host.uid, status: 'compare' };
    });
}
