import type {
  Ack,
  AmmoState,
  ClientToServerEvents,
  ErrorCode,
  GeoPose,
  Loadout,
  Mask,
  MatchSettings,
  RoomJoined,
  RoomSnapshot,
  ServerToClientEvents,
  ShopItemId,
  IdentifyInput,
  ShotClaimInput,
  TeamId,
  WeaponId,
} from "@shot-me/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { ClockSync } from "./clock.js";
import { loadSession, saveSession, serverUrl } from "./session.js";

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** waking: free-tier server is booting (can take ~1 min) · online: socket connected. */
export type Connection = "waking" | "connecting" | "online" | "offline";
export type ActionError = ErrorCode | "offline";

/** Server events the combat screen reacts to with effects; state itself always comes from RoomSnapshot. */
export type CombatEventName = "Hit" | "Kill" | "Respawned" | "ShotRejected";
type CombatHandler<E extends CombatEventName> = ServerToClientEvents[E];
export type AmmoResult = { ok: true; ammo: AmmoState } | { ok: false; error: ActionError };

export interface Game {
  connection: Connection;
  session: RoomJoined | null;
  snapshot: RoomSnapshot | null;
  /** This player's money, weapons and gear. Null until the first `buying`. */
  loadout: Loadout | null;
  /** serverTime − Date.now(), to show server deadlines on the local clock. */
  clockOffset: number;
  createRoom(nickname: string, mask: Mask): Promise<ActionError | null>;
  joinRoom(roomCode: string, nickname: string, mask: Mask): Promise<ActionError | null>;
  leaveRoom(): Promise<void>;
  setTeam(teamId: TeamId): Promise<ActionError | null>;
  setReady(ready: boolean): Promise<ActionError | null>;
  updateSettings(patch: Partial<MatchSettings>): Promise<ActionError | null>;
  startMatch(): Promise<ActionError | null>;
  /** Sends the AppearanceProfile this phone made of `subjectId` (numbers only, never images). */
  submitProfile(subjectId: string, embeddings: number[][], embedderVersion: string): Promise<ActionError | null>;
  /** Binds the tag this phone read on `subjectId`'s shirt (apriltag mode). */
  scanTag(subjectId: string, tagId: number): Promise<ActionError | null>;
  returnToLobby(): Promise<ActionError | null>;
  /** Listens to a combat event; returns the unsubscribe function. */
  on<E extends CombatEventName>(event: E, handler: CombatHandler<E>): () => void;
  /** Sends a ShotClaim; the server answers with this weapon's magazine (only the server decides Hit). */
  fire(claim: ShotClaimInput): Promise<AmmoResult>;
  reload(weaponId: WeaponId): Promise<AmmoResult>;
  /** Who the server takes a person for: their playerId, null for nobody it knows, undefined when it did not answer. */
  identify(seen: IdentifyInput): Promise<string | null | undefined>;
  /** Shop, only during `buying`. The new Loadout arrives as LoadoutChanged. */
  buyItem(itemId: ShopItemId): Promise<ActionError | null>;
  useMedkit(): Promise<ActionError | null>;
  /** Fire-and-forget GeoPoseUpdate (about once a second while playing). */
  sendGeoPose(pose: GeoPose): void;
}

const ACK_TIMEOUT_MS = 8000;
/** A lone shot is followed by a Nudge after this long, unless another shot goes out first. */
const NUDGE_MS = 20;

export function useGame(): Game {
  const socketRef = useRef<ClientSocket | null>(null);
  const [connection, setConnection] = useState<Connection>("waking");
  const [session, setSession] = useState<RoomJoined | null>(loadSession);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [loadout, setLoadout] = useState<Loadout | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const sessionRef = useRef(session);
  const nudge = useRef(0);
  const listeners = useRef(new Map<CombatEventName, Set<(data: never) => void>>());

  const remember = useCallback((s: RoomJoined | null) => {
    sessionRef.current = s;
    saveSession(s);
    setSession(s);
    if (!s) {
      setSnapshot(null);
      setLoadout(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const url = serverUrl();
    // Wake the server first: a cold free-tier instance answers /health only once it has booted.
    const wake = async () => {
      for (let attempt = 0; !cancelled; attempt++) {
        // No network at all (offline app start from the service worker): say so instead of "waking".
        setConnection(navigator.onLine === false ? "offline" : "waking");
        try {
          const res = await fetch(`${url}/health`, { cache: "no-store" });
          if (res.ok) return;
        } catch {
          /* still booting */
        }
        await new Promise((r) => setTimeout(r, Math.min(5000, 1000 + attempt * 500)));
      }
    };
    void wake().then(() => {
      if (cancelled) return;
      setConnection("connecting");
      const clock = new ClockSync();
      const socket: ClientSocket = io(url, { transports: ["websocket", "polling"], reconnectionDelayMax: 4000 });
      socketRef.current = socket;
      socket.on("connect", () => {
        setConnection("online");
        const s = sessionRef.current;
        if (s) {
          socket.emit("ResumeSession", { roomCode: s.roomCode, playerToken: s.playerToken }, (res) => {
            if (!res.ok) remember(null); // room gone or seat expired
          });
        }
      });
      socket.on("disconnect", () => setConnection("offline"));
      socket.on("RoomSnapshot", (snap) => {
        setSnapshot(snap);
        setClockOffset(clock.add(snap.serverTime, Date.now()));
        if (snap.state === "lobby") setLoadout(null);
      });
      socket.on("LoadoutChanged", setLoadout);
      for (const name of ["Hit", "Kill", "Respawned", "ShotRejected"] as const) {
        socket.on(name, ((data: never) => {
          listeners.current.get(name)?.forEach((h) => h(data));
        }) as never);
      }
    });
    return () => {
      cancelled = true;
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [remember]);

  const call = useCallback(
    <E extends keyof ClientToServerEvents, T extends object>(
      event: E,
      payload: Parameters<ClientToServerEvents[E]>[0],
    ): Promise<Ack<T> | { ok: false; error: "offline" }> => {
      const socket = socketRef.current;
      if (!socket?.connected) return Promise.resolve({ ok: false, error: "offline" });
      return (socket.timeout(ACK_TIMEOUT_MS) as unknown as {
        emitWithAck: (e: string, p: unknown) => Promise<Ack<T>>;
      })
        .emitWithAck(event, payload)
        .catch(() => ({ ok: false as const, error: "offline" as const }));
    },
    [],
  );

  const simple = useCallback(
    async <E extends keyof ClientToServerEvents>(event: E, payload: Parameters<ClientToServerEvents[E]>[0]) => {
      const res = await call(event, payload);
      return res.ok ? null : res.error;
    },
    [call],
  );

  const enter = useCallback(
    async (event: "CreateRoom" | "JoinRoom", payload: { nickname: string; mask: Mask; roomCode?: string }) => {
      const res = await call<typeof event, RoomJoined>(event, payload as never);
      if (!res.ok) return res.error;
      remember({ roomCode: res.roomCode, playerId: res.playerId, playerToken: res.playerToken });
      return null;
    },
    [call, remember],
  );

  const on = useCallback(<E extends CombatEventName>(event: E, handler: CombatHandler<E>) => {
    const set = listeners.current.get(event) ?? new Set();
    listeners.current.set(event, set);
    const h = handler as unknown as (data: never) => void;
    set.add(h);
    return () => void set.delete(h);
  }, []);

  const ammoCall = useCallback(
    async (event: "ShotClaim" | "Reload", payload: unknown): Promise<AmmoResult> => {
      const res = await call<typeof event, { ammo: AmmoState }>(event, payload as never);
      return res.ok ? { ok: true, ammo: res.ammo } : { ok: false, error: res.error };
    },
    [call],
  );

  return useMemo<Game>(
    () => ({
      connection,
      session,
      snapshot: session && snapshot?.roomCode === session.roomCode ? snapshot : null,
      loadout,
      clockOffset,
      createRoom: (nickname, mask) => enter("CreateRoom", { nickname, mask }),
      joinRoom: (roomCode, nickname, mask) => enter("JoinRoom", { roomCode, nickname, mask }),
      leaveRoom: async () => {
        await call("LeaveRoom", {});
        remember(null);
      },
      setTeam: (teamId) => simple("SetTeam", { teamId }),
      setReady: (ready) => simple("SetReady", { ready }),
      updateSettings: (patch) => simple("UpdateSettings", patch),
      startMatch: () => simple("StartMatch", {}),
      submitProfile: (subjectId, embeddings, embedderVersion) =>
        simple("ProfileSubmitted", { subjectId, embeddings, embedderVersion }),
      scanTag: (subjectId, tagId) => simple("TagScanned", { subjectId, tagId }),
      returnToLobby: () => simple("ReturnToLobby", {}),
      on,
      fire: (claim) => {
        clearTimeout(nudge.current);
        nudge.current = window.setTimeout(() => socketRef.current?.volatile.emit("Nudge"), NUDGE_MS);
        return ammoCall("ShotClaim", claim);
      },
      reload: (weaponId) => ammoCall("Reload", { weaponId }),
      identify: async (seen) => {
        const res = await call<"Identify", { playerId: string | null }>("Identify", seen);
        return res.ok ? res.playerId : undefined;
      },
      buyItem: (itemId) => simple("BuyItem", { itemId }),
      useMedkit: () => simple("UseMedkit", {}),
      sendGeoPose: (pose) => {
        const socket = socketRef.current;
        if (socket?.connected) socket.emit("GeoPoseUpdate", pose);
      },
    }),
    [connection, session, snapshot, loadout, clockOffset, enter, call, simple, remember, on, ammoCall],
  );
}
