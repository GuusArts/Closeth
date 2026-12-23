import { type RackGrid, type Spot, tension } from "@/lib/rack";
import type { ClothingItem } from "@/lib/types";
import { Thread } from "./Thread";

interface Props {
  grid: RackGrid;
  width: number;
  /** De stukken die hangen, van boven naar beneden. */
  pieces: { spot: Spot; item: ClothingItem }[];
  pinned?: Spot[];
  pairs?: { a_id: string; b_id: string; score: number }[];
  /** Zoveel loopt de draad onder het rek nog door, naar de score. */
  tail: number;
}

/** De draad langs het rek, met bij elk gekozen stuk een stip. */
export function RackThread({ grid, width, pieces, pinned = [], pairs, tail }: Props) {
  const knots = pieces.map(({ spot }) => ({ key: spot, y: grid.rows[spot].y + grid.rows[spot].height * 0.52, pinned: pinned.includes(spot) }));
  const scores = pieces.slice(1).map(({ item }, i) => tension(pairs, pieces[i].item.id, item.id));
  return <Thread x={grid.x} knots={knots} scores={scores} end={grid.height + tail} width={width} height={grid.height + tail} />;
}
