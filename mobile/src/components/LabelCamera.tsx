import { type BarcodeScanningResult, CameraView, useCameraPermissions } from "expo-camera";
import { type Ref, useEffect, useEffectEvent, useImperativeHandle, useRef } from "react";
import { StyleSheet, View } from "react-native";
import type { Look } from "@/lib/label";
import { colors } from "@/lib/theme";

export interface CameraState {
  live?: boolean;
  /** denied: het mag niet. none: er is geen camera. */
  refused?: "denied" | "none";
  /** 0-1: hoe ver het lezen van tekst geladen is. */
  loaded?: number;
  ready?: boolean;
  /** Tekst lezen lukt op dit toestel niet. */
  blind?: boolean;
  /** Heeft de camera een lampje, en kan hij dichterbij? */
  torch?: boolean;
  zoom?: boolean;
}
export interface LabelCameraHandle {
  /** Een foto van wat er nu in beeld is. */
  snap: () => Promise<string | undefined>;
  /** Leest een foto die je al had. */
  read: (uri: string) => Promise<Look>;
}
export interface LabelCameraProps {
  /** Het zoekvenster, in punten op het scherm. */
  window: { x: number; y: number; w: number; h: number };
  reading: boolean;
  torch: boolean;
  zoom: boolean;
  onLook: (look: Look) => void;
  onState: (state: CameraState) => void;
  ref: Ref<LabelCameraHandle>;
}

/** De camera in een losse app: die leest alleen streepjescodes. De browser leest ook de tekst (LabelCamera.web.tsx). */
export function LabelCamera({ reading, torch, zoom, onLook, onState, ref }: LabelCameraProps) {
  const camera = useRef<CameraView>(null), [permission, ask] = useCameraPermissions();
  const tell = useEffectEvent(onState);
  useEffect(() => {
    if (!permission) return;
    if (permission.granted) tell({ blind: true, torch: true, zoom: true });
    else if (permission.canAskAgain) ask();
    else tell({ refused: "denied" });
  }, [permission, ask]);
  useImperativeHandle(ref, () => ({
    snap: async () => (await camera.current?.takePictureAsync({ quality: 0.9, imageType: "jpg", shutterSound: false }))?.uri,
    read: async () => ({ bars: [], lines: [] }),
  }));
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.ink }]}>
      {permission?.granted && (
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          zoom={zoom ? 0.12 : 0}
          barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "qr", "datamatrix"] }}
          onBarcodeScanned={reading ? ({ data, type }: BarcodeScanningResult) => onLook({ bars: [{ text: data, kind: type }], lines: [] }) : undefined}
          onCameraReady={() => onState({ live: true })}
          onMountError={() => onState({ refused: "none" })}
        />
      )}
    </View>
  );
}
