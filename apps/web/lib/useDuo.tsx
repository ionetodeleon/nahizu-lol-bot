'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DUO_VERSION, idHash, sameGame, type DuoMessage, type DuoState } from '@lolcoach/shared';
import type { ItemRecommendation, LiveSnapshot, PreGameRecommendation } from '@lolcoach/shared';
import { useToast } from '@/components/ui/Toast';
import { itemName } from './format';
import type { DdragonMaps } from './useDdragon';
import { DuoPeer, type PeerState } from './duoPeer';

interface DuoApi {
  status: PeerState;
  code: string;
  friend: DuoState | null;
  friendName: string | null;
  /** El compañero está en MI partida (se muestra solo en ese caso). */
  together: boolean;
  createOffer: () => Promise<string>;
  acceptOffer: (t: string) => Promise<string | null>;
  acceptAnswer: (t: string) => Promise<boolean>;
  disconnect: () => void;
  /** La pantalla de partida publica acá mi ventana de poder. */
  setWindow: (w: 'trade' | 'even' | 'safe' | null) => void;
}
const NOOP: DuoApi = {
  status: 'idle',
  code: '',
  friend: null,
  friendName: null,
  together: false,
  createOffer: async () => '',
  acceptOffer: async () => null,
  acceptAnswer: async () => false,
  disconnect: () => {},
  setWindow: () => {},
};
const Ctx = createContext<DuoApi>(NOOP);
export const useDuo = () => useContext(Ctx);

/**
 * Dúo: publica MI resumen (campeón, próximo ítem, ventana de poder, runas; hashes de Riot ID, nunca nombres) al compañero y recibe el suyo.
 * Vive a nivel de la página para que la conexión siga al cambiar de pantalla.
 */
export function DuoProvider({
  children,
  snapshot,
  recommendation,
  pregame,
  me,
  maps,
}: {
  children: React.ReactNode;
  snapshot: LiveSnapshot | null;
  recommendation: ItemRecommendation | null;
  pregame: PreGameRecommendation | null;
  /** Mi Riot ID (`Nombre#TAG`). */
  me: string | null;
  maps: DdragonMaps;
}) {
  const { toast } = useToast();
  const [status, setStatus] = useState<PeerState>('idle');
  const [friend, setFriend] = useState<DuoState | null>(null);
  const [friendName, setFriendName] = useState<string | null>(null);
  const [mine, setMine] = useState<DuoState | null>(null);
  const [win, setWin] = useState<'trade' | 'even' | 'safe' | null>(null);
  const [, setTick] = useState(0);
  const lastWindow = useRef<string | null>(null);
  const peer = useRef<DuoPeer | null>(null);
  if (!peer.current && typeof window !== 'undefined')
    peer.current = new DuoPeer({
      state: (s) => {
        setStatus(s);
        if (s === 'closed' || s === 'failed') {
          setFriend(null);
          setFriendName(null);
        }
      },
      message: (m: DuoMessage) => {
        if (m.t === 'hello') setFriendName(m.name ?? null);
        else if (m.t === 'state') setFriend(m.state);
        else if (m.t === 'bye') {
          setFriend(null);
          setFriendName(null);
          setStatus('closed');
        }
      },
    });

  // Mi resumen (hashes de los jugadores de la partida actual).
  useEffect(() => {
    let live = true;
    void (async () => {
      const players = snapshot
        ? await Promise.all(snapshot.players.map((p) => idHash(p.name)))
        : [];
      const active = snapshot?.players.find((p) => p.isActive);
      const myId = active?.name ?? me ?? null;
      const meHash = myId ? await idHash(myId) : null;
      const keystone = pregame?.runes.selectedPerkIds[0];
      const runes = pregame
        ? [
            maps.runes.get(keystone ?? 0)?.name,
            maps.trees.get(pregame.runes.subStyleId)?.name,
          ].filter((x): x is string => !!x)
        : [];
      const s: DuoState = {
        inGame: !!snapshot,
        champion: active?.championName ?? pregame?.championName ?? null,
        role: active?.position || null,
        level: snapshot ? Math.min(18, Math.max(1, snapshot.activePlayer.level)) : null,
        nextItem: recommendation ? itemName(maps, recommendation.nextItemId) : null,
        window: win,
        runes,
        me: meHash,
        players: players.slice(0, 10),
      };
      if (live) setMine(s);
    })();
    return () => {
      live = false;
    };
  }, [
    snapshot?.gameTime,
    snapshot?.players.length,
    recommendation?.nextItemId,
    pregame?.championId,
    win,
    me,
    maps,
  ]);

  // Se manda al compañero cuando cambia (como mucho cada 2 s) y al conectar.
  const lastSent = useRef(0);
  useEffect(() => {
    if (status !== 'connected' || !mine) return;
    const now = Date.now();
    if (now - lastSent.current < 2000) {
      const t = setTimeout(() => setTick((n) => n + 1), 2100 - (now - lastSent.current));
      return () => clearTimeout(t);
    }
    lastSent.current = now;
    peer.current?.send({ t: 'state', state: mine });
  }, [status, mine, setTick]);
  useEffect(() => {
    if (status === 'connected')
      peer.current?.send({ t: 'hello', v: DUO_VERSION, name: me?.split('#')[0] });
  }, [status, me]);

  const together = !!(mine && friend && sameGame(mine, friend));

  // Aviso cuando el compañero entra en «Jugá seguro».
  useEffect(() => {
    const w = together ? (friend?.window ?? null) : null;
    if (w === 'safe' && lastWindow.current !== 'safe')
      toast('info', `${friendName ?? 'Tu dúo'} está en «Jugá seguro»: cuidalo.`);
    lastWindow.current = w;
  }, [together, friend?.window, friendName, toast]);

  const api = useMemo<DuoApi>(
    () => ({
      status,
      code: peer.current?.code ?? '',
      friend,
      friendName,
      together,
      createOffer: () => peer.current!.createOffer(),
      acceptOffer: (t) => peer.current!.acceptOffer(t),
      acceptAnswer: (t) => peer.current!.acceptAnswer(t),
      disconnect: () => peer.current?.close(),
      setWindow: setWin,
    }),
    [status, friend, friendName, together],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
