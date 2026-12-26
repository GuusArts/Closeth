import { useEffect, useEffectEvent, useImperativeHandle, useRef } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { LabelReader } from "@/lib/label-reader.web";
import { colors } from "@/lib/theme";
import type { LabelCameraProps } from "./LabelCamera";

/** Zo groot gaat een beeld naar de lezer; groter kost tijd en leest niet beter. */
const LONG = 1280;
/** Even ademen tussen twee beelden, anders wordt de telefoon warm. */
const REST = 70;
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Niet elke browser kent deze knoppen van de camera. */
type Extra = MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number } };

function paper(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  return { canvas, pen: canvas.getContext("2d", { willReadFrequently: true })! };
}

/** De camera in de browser: beeld over het hele scherm, en alleen wat in het zoekvenster staat wordt gelezen. */
export function LabelCamera({ window: frame, reading, torch, zoom, onLook, onState, ref }: LabelCameraProps) {
  const { width, height } = useWindowDimensions();
  const video = useRef<HTMLVideoElement>(null), stream = useRef<MediaStream>(undefined), reader = useRef<LabelReader>(undefined), text = useRef(false);
  const tell = useEffectEvent(onState), seen = useEffectEvent(onLook);

  // De lezer begint met laden zodra het scherm open is, ook als de camera nog om toestemming vraagt.
  useEffect(() => {
    const mine = new LabelReader(
      (part, ready) => {
        text.current = ready;
        tell({ loaded: part, ready });
      },
      () => tell({ blind: true }),
    );
    reader.current = mine;
    return () => mine.close();
  }, []);

  useEffect(() => {
    let gone = false;
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) return tell({ refused: "none" });
      try {
        const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
        if (gone) return got.getTracks().forEach((t) => t.stop());
        stream.current = got;
        const view = video.current!, track = got.getVideoTracks()[0], can = (track.getCapabilities?.() ?? {}) as Extra;
        view.srcObject = got;
        await view.play().catch(() => undefined);
        // Een label ligt dichtbij: laat de camera blijven scherpstellen als hij dat kan.
        track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => undefined);
        track.onended = () => !gone && start();
        tell({ live: true, torch: Boolean(can.torch), zoom: (can.zoom?.max ?? 1) >= 2 });
      } catch (err) {
        if (!gone) tell({ refused: err instanceof DOMException && err.name === "NotAllowedError" ? "denied" : "none" });
      }
    }
    start();
    // Kom je terug uit een andere app, dan staat het beeld op een iPhone stil.
    const wake = () => document.visibilityState === "visible" && video.current?.play().catch(() => undefined);
    document.addEventListener("visibilitychange", wake);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", wake);
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    stream.current?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch } as MediaTrackConstraintSet] }).catch(() => undefined);
  }, [torch]);
  useEffect(() => {
    const track = stream.current?.getVideoTracks()[0], can = (track?.getCapabilities?.() ?? {}) as Extra;
    if (can.zoom) track!.applyConstraints({ advanced: [{ zoom: zoom ? Math.min(can.zoom.max, Math.max(1, can.zoom.min) * 2) : Math.max(1, can.zoom.min) } as MediaTrackConstraintSet] }).catch(() => undefined);
  }, [zoom]);

  /** Wat er in het zoekvenster staat. Het beeld vult het scherm en steekt aan twee kanten uit. */
  const { x, y, w, h } = frame;
  const catchFrame = useEffectEvent((): { image: ImageData; scale: number } | undefined => {
    const view = video.current;
    if (!view || view.readyState < 2 || !view.videoWidth || view.paused) return undefined;
    const fill = Math.max(width / view.videoWidth, height / view.videoHeight), left = (view.videoWidth - width / fill) / 2, top = (view.videoHeight - height / fill) / 2;
    const fit = Math.min(1, LONG / (Math.max(w, h) / fill)), { canvas, pen } = paper((w / fill) * fit, (h / fill) * fit);
    pen.drawImage(view, left + x / fill, top + y / fill, w / fill, h / fill, 0, 0, canvas.width, canvas.height);
    return { image: pen.getImageData(0, 0, canvas.width, canvas.height), scale: w / canvas.width };
  });
  useEffect(() => {
    if (!reading) return;
    let stop = false;
    (async () => {
      while (!stop) {
        const shot = catchFrame();
        if (shot && reader.current) {
          const { bars, lines } = await reader.current.look(shot.image, text.current), s = shot.scale;
          if (!stop) seen({ bars, lines: lines.map((l) => ({ ...l, x: l.x * s, y: l.y * s, w: l.w * s, h: l.h * s })) });
        }
        await pause(shot ? REST : 200);
      }
    })();
    return () => {
      stop = true;
    };
  }, [reading]);

  useImperativeHandle(ref, () => ({
    snap: async () => {
      const view = video.current;
      if (!view?.videoWidth) return undefined;
      // Precies wat je op het scherm ziet, zodat er niets vreemds langs de rand meekomt.
      const fill = Math.max(width / view.videoWidth, height / view.videoHeight), { canvas, pen } = paper(width / fill, height / fill);
      pen.drawImage(view, (view.videoWidth - canvas.width) / 2, (view.videoHeight - canvas.height) / 2, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.92);
    },
    read: async (uri) => {
      const image = new Image();
      image.src = uri;
      await image.decode();
      const fit = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight)), { canvas, pen } = paper(image.naturalWidth * fit, image.naturalHeight * fit);
      pen.drawImage(image, 0, 0, canvas.width, canvas.height);
      // Van een foto is er maar een beeld: wachten tot het lezen geladen is.
      for (let i = 0; i < 300 && !text.current; i++) await pause(200);
      return (await reader.current?.look(pen.getImageData(0, 0, canvas.width, canvas.height))) ?? { bars: [], lines: [] };
    },
  }));

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.ink }]}>
      <video ref={video} playsInline muted autoPlay style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
    </View>
  );
}
