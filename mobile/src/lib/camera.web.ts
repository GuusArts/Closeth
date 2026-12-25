let done = false;

/**
 * expo-camera vraagt in de browser geen resolutie, en Safari geeft dan 640 bij 480: te grof om netjes
 * uit te knippen. Hier vragen we om beeld in dezelfde verhouding als een gewone foto, maar dan scherp.
 */
export function sharpCamera() {
  const media = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
  if (done || !media?.getUserMedia) return;
  done = true;
  const original = media.getUserMedia.bind(media);
  media.getUserMedia = (wish) => {
    if (!wish?.video) return original(wish);
    const video = typeof wish.video === "object" ? wish.video : { facingMode: { ideal: "environment" } };
    return original({ ...wish, video: { ...video, width: { ideal: 1920 }, height: { ideal: 1440 } } });
  };
}
