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
  /** Zoveel ligt het midden van de score onder het rek. */
  score: number;
}

/** De draad langs beide kanten van je outfit, met bij elk gekozen stuk links en rechts een stip op de rail. */
export function RackThread({ grid, width, pieces, pinned = [], pairs, score }: Props) {
  const knots = pieces.map(({ spot }) => ({ key: spot, y: grid.rows[spot].y, pinned: pinned.includes(spot) }));
  const scores = pieces.slice(1).map(({ item }, i) => tension(pairs, pieces[i].item.id, item.id));
  return <Thread mid={grid.mid} half={grid.col / 2} knots={knots} scores={scores} floor={grid.height} to={grid.height + score} width={width} />;
}
