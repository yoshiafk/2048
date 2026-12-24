/**
 * Battle 2048 Real-Time Multiplayer Transport.
 * Uses direct WebRTC DataChannels (signaled via /api/battle on Vercel Blob)
 * with automatic seamless fallback to /api/battle HTTP relay if strict NAT blocks P2P.
 */

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

function waitForIceGathering(pc, timeoutMs = 2200) {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      pc.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    pc.addEventListener('icegatheringstatechange', onChange);
    setTimeout(finish, timeoutMs);
  });
}

export class OnlineBattleClient {
  constructor(callbacks) {
    this.callbacks = callbacks;
    this.pc = null;
    this.dc = null;
    this.role = null; // 'host' | 'guest'
    this.code = null;
    this.seed = null;
    this.localName = 'Player';
    this.rivalName = 'Rival';
    this.transport = 'connecting'; // 'connecting' | 'p2p' | 'relay' | 'closed'
    this.pollTimer = null;
    this.relayTimer = null;
    this.fallbackTimer = null;
    this.sentAttacks = [];
    this.seenAttackIds = new Set();
    this.latestLocalSnapshot = null;
    this.closed = false;
  }

  async createRoom(playerName) {
    this.role = 'host';
    this.localName = playerName || 'Player 1';

    let offerSdp = null;
    if (typeof RTCPeerConnection !== 'undefined') {
      this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      this.dc = this.pc.createDataChannel('battle-2048', { ordered: true });
      this.wireDataChannel(this.dc);

      const offer = await this.pc.createOffer();
      await this.pc.setLocalDescription(offer);
      await waitForIceGathering(this.pc);
      offerSdp = this.pc.localDescription;
    }

    const res = await fetch('/api/battle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create',
        name: this.localName,
        offer: offerSdp
      })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Could not create battle room');
    }

    const data = await res.json();
    this.code = data.code;
    this.seed = data.seed;

    this.pollForGuestAnswer();
    return { code: this.code, seed: this.seed };
  }

  async joinRoom(roomCode, playerName) {
    this.role = 'guest';
    this.code = String(roomCode || '').trim().toUpperCase();
    this.localName = playerName || 'Player 2';

    const offerRes = await fetch(
      `/api/battle?action=offer&code=${encodeURIComponent(this.code)}`
    );
    if (!offerRes.ok) {
      const err = await offerRes.json().catch(() => ({}));
      throw new Error(err.error || 'Room not found');
    }

    const offerData = await offerRes.json();
    this.seed = offerData.seed;
    this.rivalName = offerData.hostName || 'Host';

    let answerSdp = null;
    if (typeof RTCPeerConnection !== 'undefined' && offerData.offer) {
      this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      this.pc.ondatachannel = (event) => {
        this.dc = event.channel;
        this.wireDataChannel(this.dc);
      };

      await this.pc.setRemoteDescription(new RTCSessionDescription(offerData.offer));
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      await waitForIceGathering(this.pc);
      answerSdp = this.pc.localDescription;
    }

    const ansRes = await fetch('/api/battle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'answer',
        code: this.code,
        name: this.localName,
        answer: answerSdp
      })
    });

    if (!ansRes.ok) {
      throw new Error('Failed to join battle room');
    }

    // Start match immediately and fallback to HTTP relay if WebRTC doesn't open within 3.5s
    this.scheduleRelayFallback();
    this.callbacks.onMatched?.({
      code: this.code,
      seed: this.seed,
      rivalName: this.rivalName,
      transport: this.transport
    });

    return { code: this.code, seed: this.seed, rivalName: this.rivalName };
  }

  pollForGuestAnswer() {
    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(async () => {
      if (this.closed) return;
      try {
        const res = await fetch(
          `/api/battle?action=answer&code=${encodeURIComponent(this.code)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (!data.ready) return;

        clearInterval(this.pollTimer);
        this.pollTimer = null;
        this.rivalName = data.guestName || 'Guest';

        if (this.pc && data.answer) {
          try {
            await this.pc.setRemoteDescription(new RTCSessionDescription(data.answer));
          } catch {
            // Fallback to relay if SDP fails
          }
        }

        this.scheduleRelayFallback();
        this.callbacks.onMatched?.({
          code: this.code,
          seed: this.seed,
          rivalName: this.rivalName,
          transport: this.transport
        });
      } catch {
        // Retry on next tick
      }
    }, 1100);
  }

  wireDataChannel(channel) {
    channel.onopen = () => {
      if (this.closed) return;
      clearTimeout(this.fallbackTimer);
      clearInterval(this.relayTimer);
      this.transport = 'p2p';
      this.callbacks.onTransportChange?.('p2p');
      if (this.latestLocalSnapshot) {
        this.sendP2P({ type: 'state', payload: this.latestLocalSnapshot });
      }
    };

    channel.onmessage = (event) => {
      if (this.closed) return;
      try {
        const msg = JSON.parse(event.data);
        this.handleIncomingMessage(msg);
      } catch {}
    };

    channel.onclose = () => {
      if (!this.closed && this.transport === 'p2p') {
        this.startHttpRelay();
      }
    };
  }

  scheduleRelayFallback() {
    clearTimeout(this.fallbackTimer);
    this.fallbackTimer = setTimeout(() => {
      if (!this.closed && this.transport !== 'p2p') {
        this.startHttpRelay();
      }
    }, 3400);
  }

  startHttpRelay() {
    if (this.closed || this.transport === 'relay') return;
    this.transport = 'relay';
    this.callbacks.onTransportChange?.('relay');

    if (this.latestLocalSnapshot) {
      this.pushRelayState();
    }

    const peerRole = this.role === 'host' ? 'guest' : 'host';
    clearInterval(this.relayTimer);
    this.relayTimer = setInterval(async () => {
      if (this.closed) return;
      try {
        const res = await fetch(
          `/api/battle?action=poll&code=${encodeURIComponent(this.code)}&peer=${peerRole}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data?.state) {
          this.handleRelayState(data.state);
        }
      } catch {}
    }, 750);
  }

  async pushRelayState() {
    if (this.closed || !this.code || !this.latestLocalSnapshot) return;
    try {
      await fetch('/api/battle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sync',
          code: this.code,
          role: this.role,
          state: {
            ...this.latestLocalSnapshot,
            attacks: this.sentAttacks.slice(-12)
          }
        })
      });
    } catch {}
  }

  handleRelayState(remote) {
    this.callbacks.onRivalUpdate?.({
      name: this.rivalName,
      title: remote.title || null,
      score: remote.score || 0,
      maxTile: remote.maxTile || 2,
      moves: remote.moves || 0,
      board: remote.board || new Array(16).fill(0)
    });

    if (Array.isArray(remote.attacks)) {
      for (const atk of remote.attacks) {
        if (atk?.id && !this.seenAttackIds.has(atk.id)) {
          this.seenAttackIds.add(atk.id);
          this.callbacks.onIncomingAttack?.(atk);
        }
      }
    }

    if (remote.finished) {
      this.callbacks.onRivalFinish?.({
        won: Boolean(remote.won),
        gameOver: Boolean(remote.gameOver),
        score: remote.score || 0,
        maxTile: remote.maxTile || 2
      });
    }
  }

  handleIncomingMessage(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'state') {
      this.callbacks.onRivalUpdate?.({
        name: this.rivalName,
        ...msg.payload
      });
    } else if (msg.type === 'attack') {
      if (msg.payload?.id && !this.seenAttackIds.has(msg.payload.id)) {
        this.seenAttackIds.add(msg.payload.id);
        this.callbacks.onIncomingAttack?.(msg.payload);
      }
    } else if (msg.type === 'finish') {
      this.callbacks.onRivalFinish?.(msg.payload);
    }
  }

  sendP2P(obj) {
    if (this.dc && this.dc.readyState === 'open') {
      try {
        this.dc.send(JSON.stringify(obj));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  sendState(snapshot) {
    this.latestLocalSnapshot = snapshot;
    if (this.transport === 'p2p') {
      this.sendP2P({ type: 'state', payload: snapshot });
    } else if (this.transport === 'relay') {
      this.pushRelayState();
    }
  }

  sendAttack(attackType, label) {
    const payload = {
      id: `${this.role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: attackType,
      label
    };
    this.sentAttacks.push(payload);
    if (this.transport === 'p2p') {
      this.sendP2P({ type: 'attack', payload });
    } else if (this.transport === 'relay') {
      this.pushRelayState();
    }
  }

  sendFinish(payload) {
    this.latestLocalSnapshot = {
      ...(this.latestLocalSnapshot || {}),
      ...payload,
      finished: true
    };
    if (this.transport === 'p2p') {
      this.sendP2P({ type: 'finish', payload });
    } else if (this.transport === 'relay') {
      this.pushRelayState();
    }
  }

  close() {
    this.closed = true;
    this.transport = 'closed';
    clearInterval(this.pollTimer);
    clearInterval(this.relayTimer);
    clearTimeout(this.fallbackTimer);
    try {
      this.dc?.close();
    } catch {}
    try {
      this.pc?.close();
    } catch {}
  }
}
