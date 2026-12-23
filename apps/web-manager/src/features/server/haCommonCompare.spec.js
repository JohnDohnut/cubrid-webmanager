import { describe, expect, it } from 'vitest';
import { commonKeysDiffering, ownNodeName } from './haCommonCompare';

describe('commonKeysDiffering', () => {
  it('compares [common] and the keys before any section', () => {
    expect(commonKeysDiffering('ha_port_id=59901\n[common]\nha_mode=on', '[common]\nha_port_id=59901\nha_mode=on')).toEqual([]);
    expect(commonKeysDiffering('[common]\nha_port_id=59901', '[common]\nha_port_id=59902')).toEqual(['ha_port_id']);
  });

  it('reads the node\'s own [%host|*] section over [common], and leaves out another host\'s', () => {
    const own = '[common]\nha_port_id=59901';
    const other = '[common]\nha_port_id=59901\n[%nodeB|*]\nha_port_id=59909\n[%nodeC|*]\nha_node_list=g@x';
    expect(commonKeysDiffering(own, other, { ownNode: 'nodeA', otherNode: 'nodeB' })).toEqual(['ha_port_id']);
    // Sections are named without case; nodeC's section is not read on nodeB.
    expect(commonKeysDiffering(own, other.replace('%nodeB', '%NODEB'), { ownNode: 'nodeA', otherNode: 'nodeb' })).toEqual(['ha_port_id']);
    // The same value in the host section: the same.
    expect(commonKeysDiffering(own, '[common]\nha_port_id=1\n[%nodeB|*]\nha_port_id=59901', { ownNode: 'nodeA', otherNode: 'nodeB' })).toEqual([]);
  });

  it('never takes as the same a key a [%host|account] section sets, or one in any host section of a node whose name is not known', () => {
    const own = '[common]\nha_port_id=59901';
    expect(commonKeysDiffering(own, '[common]\nha_port_id=59901\n[%nodeB|cubrid]\nha_port_id=59901', { ownNode: 'nodeA', otherNode: 'nodeB' })).toEqual(['ha_port_id']);
    expect(commonKeysDiffering(own, '[common]\nha_port_id=59901\n[%nodeB|*]\nha_port_id=59901', { ownNode: 'nodeA' })).toEqual(['ha_port_id']);
    expect(commonKeysDiffering('[common]\nha_port_id=59901\n[%nodeA|*]\nha_port_id=59901', own, { otherNode: 'nodeB' })).toEqual(['ha_port_id']);
  });
});

it('names this host\'s node by the heartbeat\'s current node, else by its address', () => {
  const hosts = [{ uid: 'h1', address: '10.0.0.1' }];
  const haNodes = [{ hostname: 'nodeA', ip: '10.0.0.1' }, { hostname: 'nodeB', ip: '10.0.0.2' }];
  expect(ownNodeName({ hostUid: 'h1', hosts, haNodes, currentNode: 'nodeX' })).toBe('nodeX');
  expect(ownNodeName({ hostUid: 'h1', hosts, haNodes })).toBe('nodeA');
  expect(ownNodeName({ hostUid: 'h2', hosts, haNodes })).toBeNull();
});
