import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { TAILOR_PAGE } from "@/lib/tailor-page";
import { readMessage, wearScript, type Stage3DProps } from "./stage3d";

/** Webversie van het 3D-podium: dezelfde pagina, maar in een iframe. */
export function Stage3D({ pieces, open, inline, onMessage, style }: Stage3DProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const script = wearScript({ pieces, open, inline });
  const signature = pieces.map((p) => p.key + (p.meta.over ? "+" : "")).join("|") + open;
  const latest = useRef({ script, onMessage });
  useEffect(() => {
    latest.current = { script, onMessage };
  });
  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const message = readMessage(e.data);
      if (!message) return;
      if (message.type === "ready") setReady(true);
      latest.current.onMessage(message);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);
  useEffect(() => {
    const page = frame.current?.contentWindow as (Window & { eval: (code: string) => unknown }) | null | undefined;
    if (ready) page?.eval(latest.current.script);
  }, [ready, signature]);
  return (
    <View style={style}>
      <iframe ref={frame} srcDoc={TAILOR_PAGE} title="Kleding in 3D" style={{ border: 0, width: "100%", height: "100%", background: "transparent" }} />
    </View>
  );
}
