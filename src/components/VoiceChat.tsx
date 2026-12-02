import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type Kind = "offer" | "answer" | "ice" | "hangup";
type State = "idle" | "calling" | "ringing" | "live";
const ICE = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];

/** Peer-to-peer voice between the two players of an active match. Signals go through a private table; audio never touches the server. */
export function VoiceChat({ matchId, me, opponentId }: { matchId: string; me: string; opponentId: string }) {
  const [state, setState] = useState<State>("idle");
  const [muted, setMuted] = useState(false);
  const pc = useRef<RTCPeerConnection | null>(null);
  const local = useRef<MediaStream | null>(null);
  const pendingOffer = useRef<RTCSessionDescriptionInit | null>(null);
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);
  const audio = useRef<HTMLAudioElement>(null);

  const send = (kind: Kind, payload: object = {}) =>
    supabase.from("voice_signals").insert({ match_id: matchId, from_user: me, to_user: opponentId, kind, payload: payload as never });

  const cleanup = () => {
    pc.current?.close(); pc.current = null;
    local.current?.getTracks().forEach((t) => t.stop()); local.current = null;
    pendingOffer.current = null; pendingIce.current = [];
    setState("idle"); setMuted(false);
  };

  const setup = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    local.current = stream;
    const conn = new RTCPeerConnection({ iceServers: ICE });
    stream.getTracks().forEach((t) => conn.addTrack(t, stream));
    conn.onicecandidate = (e) => { if (e.candidate) void send("ice", e.candidate.toJSON()); };
    conn.ontrack = (e) => { if (audio.current) { audio.current.srcObject = e.streams[0]; void audio.current.play().catch(() => undefined); } };
    conn.onconnectionstatechange = () => {
      if (conn.connectionState === "connected") setState("live");
      if (["failed", "closed"].includes(conn.connectionState)) cleanup();
    };
    pc.current = conn;
    return conn;
  };

  const flushIce = async () => {
    for (const c of pendingIce.current) await pc.current?.addIceCandidate(c).catch(() => undefined);
    pendingIce.current = [];
  };

  const call = async () => {
    try {
      const conn = await setup();
      const offer = await conn.createOffer();
      await conn.setLocalDescription(offer);
      setState("calling");
      const { error } = await send("offer", { sdp: offer.sdp, type: offer.type });
      if (error) { cleanup(); toast.error("Voice is available only during a live match"); }
    } catch { cleanup(); toast.error("Allow microphone access to talk"); }
  };

  const accept = async () => {
    const offer = pendingOffer.current;
    if (!offer) return;
    try {
      const conn = await setup();
      await conn.setRemoteDescription(offer);
      await flushIce();
      const answer = await conn.createAnswer();
      await conn.setLocalDescription(answer);
      await send("answer", { sdp: answer.sdp, type: answer.type });
      setState("live");
    } catch { cleanup(); toast.error("Allow microphone access to talk"); }
  };

  const hangup = () => { void send("hangup"); cleanup(); };

  useEffect(() => {
    const channel = supabase
      .channel(`voice-${matchId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "voice_signals", filter: `to_user=eq.${me}` }, async (payload) => {
        const row = payload.new as { match_id: string; from_user: string; kind: Kind; payload: Record<string, unknown> };
        if (row.match_id !== matchId || row.from_user !== opponentId) return;
        if (row.kind === "offer") { pendingOffer.current = row.payload as unknown as RTCSessionDescriptionInit; pendingIce.current = []; setState("ringing"); }
        else if (row.kind === "answer" && pc.current) { await pc.current.setRemoteDescription(row.payload as unknown as RTCSessionDescriptionInit); await flushIce(); }
        else if (row.kind === "ice") {
          const c = row.payload as RTCIceCandidateInit;
          if (pc.current?.remoteDescription) await pc.current.addIceCandidate(c).catch(() => undefined); else pendingIce.current.push(c);
        } else if (row.kind === "hangup") { cleanup(); toast("Voice chat ended"); }
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); pc.current?.close(); local.current?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, me, opponentId]);

  const toggleMute = () => {
    const next = !muted;
    local.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    setMuted(next);
  };

  return (
    <div className="mt-3 rounded-md border border-border p-3">
      <audio ref={audio} autoPlay />
      <div className="mb-2 text-sm font-semibold">Voice chat</div>
      {state === "idle" && <Button variant="secondary" className="w-full" onClick={call}><Phone /> Talk to opponent</Button>}
      {state === "calling" && <div className="flex items-center gap-2"><span className="flex-1 text-xs text-muted-foreground">Calling your opponent…</span><Button size="sm" variant="destructive" onClick={hangup}><PhoneOff /> Cancel</Button></div>}
      {state === "ringing" && <div className="flex items-center gap-2"><span className="flex-1 text-xs text-muted-foreground">Your opponent wants to talk</span><Button size="sm" onClick={accept}><Phone /> Answer</Button><Button size="sm" variant="outline" onClick={hangup}>Decline</Button></div>}
      {state === "live" && <div className="flex items-center gap-2"><span className="flex-1 text-xs text-primary">Live · you can talk now</span><Button size="sm" variant="outline" onClick={toggleMute} aria-pressed={muted}>{muted ? <MicOff /> : <Mic />} {muted ? "Unmute" : "Mute"}</Button><Button size="sm" variant="destructive" onClick={hangup}><PhoneOff /> End</Button></div>}
    </div>
  );
}
