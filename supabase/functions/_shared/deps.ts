// Centrale plek voor externe imports (versies vastgepind). Alleen wat elke functie nodig heeft: alles wat hier staat, laadt
// elke functie bij het wakker worden, en dat gaat van de twee seconden rekentijd af. De rest: deps_ai.ts en deps_photo.ts.
export { createClient } from "npm:@supabase/supabase-js@2.119.1";
export type { SupabaseClient } from "npm:@supabase/supabase-js@2.119.1";
