import {
  packSignal,
  parseDuoMessage,
  unpackSignal,
  verifyCode,
  type DuoMessage,
} from '@lolcoach/shared';

export type PeerState = 'idle' | 'waiting' | 'connecting' | 'connected' | 'closed' | 'failed';

const ICE: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

/** Espera a que termine de juntar candidatos (así la oferta ya los trae todos y se puede copiar de una). */
function gathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((res) => {
    const t = setTimeout(res, 4000);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(t);
        res();
      }
    });
  });
}

/**
 * Conexión de a dos (WebRTC, canal de datos) con señalización manual: uno crea la oferta y la comparte, el otro la pega y devuelve la respuesta.
 * Solo se pasan mensajes válidos del protocolo del dúo (`parseDuoMessage`); lo demás se ignora.
 */
export class DuoPeer {
  private pc: RTCPeerConnection | null = null;
  private ch: RTCDataChannel | null = null;
  state: PeerState = 'idle';
  /** Código de 6 caracteres para verificar que se emparejaron entre sí. */
  code = '';

  constructor(
    private readonly on: {
      state: (s: PeerState) => void;
      message: (m: DuoMessage) => void;
    },
  ) {}

  private set(s: PeerState) {
    this.state = s;
    this.on.state(s);
  }

  private make(): RTCPeerConnection {
    this.close(false);
    const pc = new RTCPeerConnection(ICE);
    pc.onconnectionstatechange = () => {
      const c = pc.connectionState;
      if (c === 'connected') this.set('connected');
      else if (c === 'failed') this.set('failed');
      else if (c === 'disconnected' || c === 'closed') this.set('closed');
    };
    this.pc = pc;
    return pc;
  }

  private wire(ch: RTCDataChannel) {
    this.ch = ch;
    ch.onopen = () => this.set('connected');
    ch.onclose = () => this.set('closed');
    ch.onmessage = (e) => {
      const m = parseDuoMessage(e.data);
      if (m) this.on.message(m);
    };
  }

  /** Quien invita: devuelve el texto de la oferta para pasárselo al compañero. */
  async createOffer(): Promise<string> {
    const pc = this.make();
    this.wire(pc.createDataChannel('duo', { ordered: true }));
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc);
    const sdp = pc.localDescription!.sdp;
    this.code = await verifyCode(sdp);
    this.set('waiting');
    return packSignal({ t: 'offer', sdp });
  }

  /** Quien recibe: pega la oferta y devuelve la respuesta. `null` si el texto no sirve. */
  async acceptOffer(text: string): Promise<string | null> {
    const sig = await unpackSignal(text);
    if (!sig || sig.t !== 'offer') return null;
    const pc = this.make();
    pc.ondatachannel = (e) => this.wire(e.channel);
    await pc.setRemoteDescription({ type: 'offer', sdp: sig.sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await gathered(pc);
    this.code = await verifyCode(sig.sdp);
    this.set('connecting');
    return packSignal({ t: 'answer', sdp: pc.localDescription!.sdp });
  }

  /** Quien invitó: pega la respuesta y se conecta. `false` si el texto no sirve. */
  async acceptAnswer(text: string): Promise<boolean> {
    const sig = await unpackSignal(text);
    if (!sig || sig.t !== 'answer' || !this.pc) return false;
    await this.pc.setRemoteDescription({ type: 'answer', sdp: sig.sdp });
    this.set('connecting');
    return true;
  }

  send(m: DuoMessage): void {
    if (this.ch?.readyState === 'open') this.ch.send(JSON.stringify(m));
  }

  /** Corta cuando quieras (avisa al otro). */
  close(notify = true): void {
    if (notify) this.send({ t: 'bye' });
    this.ch?.close();
    this.pc?.close();
    this.ch = this.pc = null;
    if (notify) this.set('closed');
  }
}
