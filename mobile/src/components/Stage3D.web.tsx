import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { orderOf, readMessage, signatureOf, useTailorPage, type Stage3DProps, type StageOrder } from "./stage3d";

/** Wat de 3D-pagina aanbiedt (zie tailor/src/page.js). */
type Page = (Window & { closethWear?: (order: StageOrder) => void; closethMood?: (score: number | null, loved: boolean) => void }) | null | undefined;

/** Webversie van het 3D-podium: dezelfde pagina, maar in een iframe. */
export function Stage3D(props: Stage3DProps) {
  const { mate, score, loved, onMessage, style } = props;
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [life, setLife] = useState(0);
  const page = useTailorPage(() => onMessage({ type: "fail", text: "niet opgehaald" }));
  const signature = signatureOf(props);
  const latest = useRef({ order: orderOf(props), onMessage });
  useEffect(() => {
    latest.current = { order: orderOf(props), onMessage };
  });
  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const message = readMessage(e.data);
      if (!message) return;
      if (message.type === "ready") setReady(true);
      if (message.type === "lost") {
        setReady(false);
        setLife((n) => n + 1);
      }
      latest.current.onMessage(message);
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, []);
  useEffect(() => {
    if (ready) (frame.current?.contentWindow as Page)?.closethWear?.(latest.current.order);
  }, [ready, signature]);
  useEffect(() => {
    if (ready && mate) (frame.current?.contentWindow as Page)?.closethMood?.(score ?? null, Boolean(loved));
  }, [ready, mate, score, loved]);
  return (
    <View style={style}>
      {page && <iframe key={life} ref={frame} srcDoc={page} title="Kleding in 3D" style={{ border: 0, width: "100%", height: "100%", background: "transparent" }} />}
    </View>
  );
}
