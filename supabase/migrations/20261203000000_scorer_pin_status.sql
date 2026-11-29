-- Scorer PIN status for the console's QR/PIN cards. game_scorer_pins has no direct access at all,
-- so this exposes only whether a PIN exists, is locked or expired, never the hash.
-- Organizers only; for anyone else it returns no row (like RLS hiding it), so a signed-out
-- console just shows "no PIN" instead of erroring. Lockout threshold matches check_scorer_pin.
create function public.get_scorer_pin_status(p_game_id uuid, p_side public.side)
returns table (locked boolean, expired boolean, expires_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.failed_attempts >= 10, p.expires_at < now(), p.expires_at
  from public.game_scorer_pins p
  where p.game_id = p_game_id and p.side = p_side and public.is_organizer()
$$;
