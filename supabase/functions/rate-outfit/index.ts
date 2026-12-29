// Beoordeelt hoe goed kledingstukken bij elkaar passen, met uitleg en een ruiltip.
// Draait volledig hier: geen sleutel en geen externe dienst.
// POST { outfit_id: string }, { item_ids: string[] } of { prepare: true } (alleen foto's bekijken en uitknippen)
// Antwoord: { pending: n } zolang er nog foto's bekeken moeten worden (vraag het opnieuw), anders { feedback }.
//
// POST { suggest: true, pins?, want?, avoid?, occasion?, season?, temperature?, wet?, feel?, today?, seen?, count? }
// want: rijtjes id's waar er telkens een van bij moet; avoid: id's die nu niet mogen. Wat in de was zit doet niet mee.
// Antwoord: { outfits: [{ item_ids, feedback }] }, beste eerst. Er wordt niets bewaard.
//
// POST { judge: string[], season? } voor stukken uit de winkel: past dit bij wat je al hebt?
// Antwoord: { pending: n } of { verdicts: [{ id, goes, of, twin, outfits: [{ item_ids, score }] }] }
import { additions, feedback, type FeedbackItem } from "../_shared/fit/feedback.ts";
import { canRate, FIT_VERSION } from "../_shared/fit/score.ts";
import { judge } from "../_shared/fit/judge.ts";
import { ensureVectors, PER_REQUEST, renew } from "../_shared/fit/fresh.ts";
import { type Piece, suggest } from "../_shared/fit/suggest.ts";
import { HttpError, serve } from "../_shared/http.ts";
import { openClient, whenSure } from "../_shared/supabase.ts";
import { loadTaste } from "../_shared/taste.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELDS =
  "id, name, category, subcategory, primary_color, pattern, seasons, formality, owned, shop_title, in_wash, image_path, fit_vector, fit_version";
type Row = FeedbackItem & { image_path: string | null };
const SEASONS = ["spring", "summer", "autumn", "winter"];
const uuids = (list: unknown, max: number): string[] =>
  Array.isArray(list) ? [...new Set(list)].filter((i): i is string => typeof i === "string" && UUID.test(i)).slice(0, max) : [];

serve(async (req) => {
  const body = await req.json().catch(() => ({}));
  const { supabase, user } = openClient(req), auth = req.headers.get("Authorization")!;

  if (body.prepare === true) {
    await user;
    const { data, error } = await supabase
      .from("clothing_items").select("id, category, image_path, fit_vector, fit_version")
      .not("image_path", "is", null).or(`fit_version.is.null,fit_version.neq.${FIT_VERSION}`)
      .order("created_at", { ascending: false }).limit(50); // het nieuwste eerst: daar kijk je naar
    if (error) throw error;
    const items = (data ?? []) as Row[];
    return { pending: await renew(auth, items), done: Math.min(items.length, PER_REQUEST) };
  }

  if (body.suggest === true) {
    const pins = uuids(body.pins, 12), avoid = new Set(uuids(body.avoid, 400));
    const want = (Array.isArray(body.want) ? body.want.slice(0, 5) : []).map((ids: unknown) => uuids(ids, 200)).filter((ids: string[]) => ids.length);
    const [{ data, error }, liking] = await whenSure(user, Promise.all([
      supabase.from("clothing_items").select(`${FIELDS}, warmth, last_worn`).not("category", "is", null)
        // Alleen eigen kleding, plus een winkelstuk dat je aan het rek proeft.
        .or(pins.length ? `owned.eq.true,id.in.(${pins.join(",")})` : "owned.eq.true").limit(400),
      loadTaste(supabase),
    ]));
    if (error) throw error;
    const wardrobe = ((data ?? []) as unknown as Piece[]).filter((i) => pins.includes(i.id) || (!i.in_wash && !avoid.has(i.id)));
    const found = suggest(wardrobe, {
      pins,
      want,
      feel: body.feel === "warm" || body.feel === "luchtig" ? body.feel : undefined,
      occasion: typeof body.occasion === "string" ? body.occasion.slice(0, 80) : undefined,
      season: SEASONS.includes(body.season) ? body.season : undefined,
      temperature: typeof body.temperature === "number" && Math.abs(body.temperature) < 60 ? body.temperature : undefined,
      wet: body.wet === true,
      today: typeof body.today === "string" && /^\d{4}-\d\d-\d\d$/.test(body.today) ? body.today : undefined,
      seen: Array.isArray(body.seen) ? body.seen.filter((x: unknown) => typeof x === "string").slice(-80) : [],
      count: Math.min(8, Math.max(1, Number(body.count) || 5)),
    }, (ids) => (liking.forbidden(ids) ? undefined : liking.score(ids)));
    const mine = wardrobe.filter((i) => i.owned !== false);
    return {
      outfits: found.map(({ items }) => {
        const rated = items.filter(canRate);
        return { item_ids: items.map((i) => i.id), feedback: rated.length >= 2 ? { ...feedback(rated, mine), adds: additions(rated, mine) } : null };
      }),
    };
  }

  if (Array.isArray(body.judge)) {
    const asked = uuids(body.judge, 4);
    if (!asked.length) return { verdicts: [] };
    const [{ data, error }, liking] = await whenSure(user, Promise.all([
      supabase.from("clothing_items").select(`${FIELDS}, warmth, last_worn, fabric`).not("category", "is", null)
        .or(`owned.eq.true,id.in.(${asked.join(",")})`).limit(400),
      loadTaste(supabase),
    ]));
    if (error) throw error;
    const all = (data ?? []) as unknown as (Piece & Row)[], pieces = all.filter((i) => asked.includes(i.id));
    const pending = await ensureVectors(auth, pieces);
    if (pending > 0) return { pending };
    const mine = all.filter((i) => i.owned !== false), season = SEASONS.includes(body.season) ? body.season : undefined;
    return { pending: 0, verdicts: pieces.map((p) => judge(p, mine, season, (ids) => (liking.forbidden(ids) ? undefined : liking.score(ids)))) };
  }

  await user;
  let ids: string[] = Array.isArray(body.item_ids) ? body.item_ids : [];
  const outfitId = typeof body.outfit_id === "string" && UUID.test(body.outfit_id) ? body.outfit_id : undefined;
  if (outfitId) {
    const { data, error } = await supabase.from("outfit_items").select("item_id").eq("outfit_id", outfitId);
    if (error) throw error;
    ids = (data ?? []).map((r) => r.item_id);
  }
  ids = uuids(ids, 12);
  if (ids.length < 2) throw new HttpError(400, "Kies minstens twee stukken om te beoordelen");

  const [{ data, error }, { data: wardrobe }] = await Promise.all([
    supabase.from("clothing_items").select(FIELDS).in("id", ids),
    supabase.from("clothing_items").select(FIELDS).eq("owned", true).not("fit_vector", "is", null).limit(300),
  ]);
  if (error) throw error;
  const items = (data ?? []) as Row[];
  const pending = await ensureVectors(auth, items);
  if (pending > 0) return { pending };

  const rated = items.filter(canRate);
  if (rated.length < 2) throw new HttpError(422, "Van deze stukken is geen bruikbare foto, dus ik kan ze niet beoordelen");

  const all = (wardrobe ?? []) as Row[];
  const result = { ...feedback(rated, all), adds: additions(rated, all) };
  if (outfitId) await supabase.from("outfits").update({ score: result.score }).eq("id", outfitId);
  return { pending: 0, feedback: result, skipped: items.length - rated.length };
});
