// Praat met de lezer van labels, die naast de app draait (public/scan/v1/worker.mjs).
import type { Look } from "./label";

const HOME = "/scan/v1/worker.mjs";

export class LabelReader {
  private worker: Worker;
  private nr = 0;
  private open = new Map<number, { bars: Look["bars"]; done: (look: Look) => void }>();

  /** onPart: hoe ver het laden is, van 0 tot 1. ready pas als het ook tekst kan lezen. */
  constructor(onPart: (part: number, ready: boolean) => void, onFail: () => void) {
    this.worker = new Worker(HOME, { type: "module" });
    this.worker.onerror = onFail;
    this.worker.onmessage = ({ data }) => {
      if (data.failed) return onFail();
      if (data.part !== undefined) return onPart(data.part, Boolean(data.ready));
      const job = this.open.get(data.id);
      if (!job) return;
      if (data.bars) job.bars = data.bars;
      if (!data.lines) return;
      this.open.delete(data.id);
      job.done({ bars: job.bars, lines: data.lines });
    };
  }

  /** Leest een beeld. text: ook de woorden, niet alleen de streepjescode. */
  look(image: ImageData, text = true): Promise<Look> {
    const id = ++this.nr;
    return new Promise((done) => {
      this.open.set(id, { bars: [], done });
      this.worker.postMessage({ id, data: image.data.buffer, width: image.width, height: image.height, text }, [image.data.buffer]);
    });
  }

  close() {
    this.worker.terminate();
    this.open.clear();
  }
}
