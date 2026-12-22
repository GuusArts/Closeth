// Beoordeelt hoe goed kledingstukken bij elkaar passen, met uitleg en een ruiltip.
// Draait volledig hier: geen sleutel en geen externe dienst.
// POST { outfit_id: string } of { item_ids: string[] }
// Antwoord: { pending: n } zolang er nog foto's bekeken moeten worden (vraag het opnieuw), anders { feedback }.
import { feedback, type FeedbackItem } from "../_shared/fit/feedback.ts";
import { canRate } from "../_shared/fit/score.ts";
import { ensureVectors } from "../_shared/fit/vectors.ts";
import { HttpError, serve } from "../_shared/http.ts";
import { userClient } from "../_shared/supabase.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELDS =
  "id, name, category, subcategory, primary_color, pattern, seasons, formality, owned, image_path, fit_vector, fit_version";
type Row = FeedbackItem & { image_path: string | null };

serve(async (req) => {
  const body = await req.json().catch(() => ({}));
  const { supabase } = await userClient(req);

  let ids: string[] = Array.isArray(body.item_ids) ? body.item_ids : [];
  const outfitId = typeof body.outfit_id === "string" && UUID.test(body.outfit_id) ? body.outfit_id : undefined;
  if (outfitId) {
    const { data, error } = await supabase.from("outfit_items").select("item_id").eq("outfit_id", outfitId);
    if (error) throw error;
    ids = (data ?? []).map((r) => r.item_id);
  }
  ids = [...new Set(ids)].filter((i) => typeof i === "string" && UUID.test(i)).slice(0, 9);
  if (ids.length < 2) throw new HttpError(400, "Kies minstens twee stukken om te beoordelen");

  const { data, error } = await supabase.from("clothing_items").select(FIELDS).in("id", ids);
  if (error) throw error;
  const items = (data ?? []) as Row[];
  const pending = await ensureVectors(supabase, items);
  if (pending > 0) return { pending };

  const rated = items.filter(canRate);
  if (rated.length < 2) throw new HttpError(422, "Van deze stukken is geen bruikbare foto, dus ik kan ze niet beoordelen");

  const { data: wardrobe } = await supabase
    .from("clothing_items").select(FIELDS).eq("owned", true).not("fit_vector", "is", null).limit(300);
  const result = feedback(rated, (wardrobe ?? []) as Row[]);
  if (outfitId) await supabase.from("outfits").update({ score: result.score }).eq("id", outfitId);
  return { pending: 0, feedback: result, skipped: items.length - rated.length };
});
