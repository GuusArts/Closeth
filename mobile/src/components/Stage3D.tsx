import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { orderOf, readMessage, signatureOf, useTailorPage, type Stage3DProps } from "./stage3d";

/** Het 3D-podium. Alles gebeurt op de telefoon zelf: de pagina zit in de app en stuurt geen foto's weg. */
export function Stage3D(props: Stage3DProps) {
  const { mate, score, loved, onMessage, style } = props;
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const [life, setLife] = useState(0);
  const page = useTailorPage(() => onMessage({ type: "fail", text: "niet geladen" }));
  const signature = signatureOf(props);
  const latest = useRef(orderOf(props));
  useEffect(() => {
    latest.current = orderOf(props);
  });
  useEffect(() => {
    if (ready) web.current?.injectJavaScript(`window.closethWear&&window.closethWear(${JSON.stringify(latest.current)});true;`);
  }, [ready, signature]);
  useEffect(() => {
    if (ready && mate) web.current?.injectJavaScript(`window.closethMood&&window.closethMood(${score ?? null},${Boolean(loved)});true;`);
  }, [ready, mate, score, loved]);
  const restart = () => {
    setReady(false);
    setLife((n) => n + 1);
  };
  if (!page) return <View style={style} />;
  return (
    <WebView<object>
      key={life}
      ref={web}
      source={{ html: page, baseUrl: "https://closeth.invalid/" }}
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
        if (message.type === "lost") restart();
        onMessage(message);
      }}
    />
  );
}

const styles = StyleSheet.create({ clear: { backgroundColor: "transparent" } });
