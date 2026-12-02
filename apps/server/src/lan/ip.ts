import os from 'node:os';

export interface LanAddress {
  name: string;
  ip: string;
  /** Mayor = mejor candidato (la red de casa en vez de un adaptador virtual). */
  score: number;
}

/** Adaptadores que NO son tu red local: VPN, WSL, Hyper-V, VirtualBox, VMware, Docker, túneles… */
const VIRTUAL =
  /(vethernet|wsl|hyper-?v|virtualbox|vbox|vmware|vmnet|docker|br-|veth|tailscale|zerotier|hamachi|tun\d|tap\d|utun|ppp|wg\d|bluetooth|teredo|isatap|loopback|npcap|vpn)/i;
const PREFERRED = /(wi-?fi|wlan|wireless|inal[aá]mbrica|ethernet|^en\d|^eth\d)/i;

const isPrivate = (ip: string): boolean => {
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
};

/** Direcciones IPv4 de la red local, la más probable primero. Ignora loopback, link-local y los adaptadores virtuales. */
export function listLanAddresses(
  ifaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces(),
): LanAddress[] {
  const out: LanAddress[] = [];
  for (const [name, infos] of Object.entries(ifaces)) {
    if (VIRTUAL.test(name)) continue;
    for (const i of infos ?? []) {
      if (i.family !== 'IPv4' || i.internal || i.address.startsWith('169.254.')) continue;
      if (!isPrivate(i.address)) continue;
      let score = 10;
      if (PREFERRED.test(name)) score += 5;
      if (i.address.startsWith('192.168.')) score += 3;
      out.push({ name, ip: i.address, score });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.ip.localeCompare(b.ip));
}
