import type {
  Ack,
  ClientToServerEvents,
  ErrorCode,
  MatchSettings,
  RoomJoined,
  RoomSnapshot,
  ServerToClientEvents,
  TeamId,
} from "@shot-me/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { loadSession, saveSession, serverUrl } from "./session.js";

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** waking: free-tier server is booting (can take ~1 min) · online: socket connected. */
export type Connection = "waking" | "connecting" | "online" | "offline";
export type ActionError = ErrorCode | "offline";

export interface Game {
  connection: Connection;
  session: RoomJoined | null;
  snapshot: RoomSnapshot | null;
  /** serverTime − Date.now(), to show server deadlines on the local clock. */
  clockOffset: number;
  createRoom(nickname: string): Promise<ActionError | null>;
  joinRoom(roomCode: string, nickname: string): Promise<ActionError | null>;
  leaveRoom(): Promise<void>;
  setTeam(teamId: TeamId): Promise<ActionError | null>;
  setReady(ready: boolean): Promise<ActionError | null>;
  updateSettings(patch: Partial<MatchSettings>): Promise<ActionError | null>;
  startMatch(): Promise<ActionError | null>;
  /** Sends the AppearanceProfile this phone made of `subjectId` (numbers only, never images). */
  submitProfile(subjectId: string, embeddings: number[][], embedderVersion: string): Promise<ActionError | null>;
  returnToLobby(): Promise<ActionError | null>;
}

const ACK_TIMEOUT_MS = 8000;

export function useGame(): Game {
  const socketRef = useRef<ClientSocket | null>(null);
  const [connection, setConnection] = useState<Connection>("waking");
  const [session, setSession] = useState<RoomJoined | null>(loadSession);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const sessionRef = useRef(session);

  const remember = useCallback((s: RoomJoined | null) => {
    sessionRef.current = s;
    saveSession(s);
    setSession(s);
    if (!s) setSnapshot(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const url = serverUrl();
    // Wake the server first: a cold free-tier instance answers /health only once it has booted.
    const wake = async () => {
      for (let attempt = 0; !cancelled; attempt++) {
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
        setClockOffset(snap.serverTime - Date.now());
      });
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
    async (event: "CreateRoom" | "JoinRoom", payload: { nickname: string; roomCode?: string }) => {
      const res = await call<typeof event, RoomJoined>(event, payload as never);
      if (!res.ok) return res.error;
      remember({ roomCode: res.roomCode, playerId: res.playerId, playerToken: res.playerToken });
      return null;
    },
    [call, remember],
  );

  return useMemo<Game>(
    () => ({
      connection,
      session,
      snapshot: session && snapshot?.roomCode === session.roomCode ? snapshot : null,
      clockOffset,
      createRoom: (nickname) => enter("CreateRoom", { nickname }),
      joinRoom: (roomCode, nickname) => enter("JoinRoom", { roomCode, nickname }),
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
      returnToLobby: () => simple("ReturnToLobby", {}),
    }),
    [connection, session, snapshot, clockOffset, enter, call, simple, remember],
  );
}
