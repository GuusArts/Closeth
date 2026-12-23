import { useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { WebView } from "react-native-webview";
import { TAILOR_PAGE } from "@/lib/tailor-page";
import { moodScript, readMessage, wearScript, type Stage3DProps } from "./stage3d";

/** Het 3D-podium. Alles gebeurt op de telefoon zelf: de pagina zit in de app en stuurt geen foto's weg. */
export function Stage3D({ pieces, open, inline, mate, score, loved, onMessage, style }: Stage3DProps) {
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const [life, setLife] = useState(0);
  const script = wearScript({ pieces, open, inline, mate });
  const mood = moodScript({ score, loved });
  // Een signed URL wisselt elk uur; opnieuw naaien hoeft alleen als er een ander stuk is.
  const signature = pieces.map((p) => p.key + (p.meta.over ? "+" : "")).join("|") + open;
  const latest = useRef(script);
  useEffect(() => {
    latest.current = script;
  });
  useEffect(() => {
    if (ready) web.current?.injectJavaScript(latest.current);
  }, [ready, signature]);
  useEffect(() => {
    if (ready && mate) web.current?.injectJavaScript(mood);
  }, [ready, mate, mood]);
  const restart = () => {
    setReady(false);
    setLife((n) => n + 1);
  };
  return (
    <WebView<object>
      key={life}
      ref={web}
      source={{ html: TAILOR_PAGE, baseUrl: "https://closeth.invalid/" }}
      originWhitelist={["https://closeth.invalid*", "about:*"]}
      style={[styles.clear, style]}
      containerStyle={styles.clear}
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      setSupportMultipleWindows={false}
      textZoom={100}
      onContentProcessDidTerminate={restart}
      onRenderProcessGone={restart}
      onMessage={(e) => {
        const message = readMessage(e.nativeEvent.data);
        if (!message) return;
        if (message.type === "ready") setReady(true);
        onMessage(message);
      }}
    />
  );
}

const styles = StyleSheet.create({ clear: { backgroundColor: "transparent" } });
