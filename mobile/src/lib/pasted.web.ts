import type { Pasted } from "./pasted";

const dataUrl = (blob: Blob) =>
  new Promise<string>((ok, no) => {
    const reader = new FileReader();
    reader.onload = () => ok(String(reader.result));
    reader.onerror = () => no(reader.error);
    reader.readAsDataURL(blob);
  });

// In een keer lezen: een iPhone vraagt bij elke keer opnieuw of plakken mag.
export async function readPasted(): Promise<Pasted> {
  if (!navigator.clipboard?.read) return { text: await navigator.clipboard?.readText() };
  const all = await navigator.clipboard.read();
  for (const item of all) {
    const kind = item.types.find((t) => t.startsWith("image/"));
    if (kind) return { image: await dataUrl(await item.getType(kind)) };
  }
  for (const item of all) {
    const kind = ["text/uri-list", "text/plain"].find((t) => item.types.includes(t));
    if (kind) return { text: await (await item.getType(kind)).text() };
  }
  return {};
}
