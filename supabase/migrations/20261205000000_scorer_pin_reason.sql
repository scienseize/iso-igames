-- Phone login tells the scorer why a PIN failed, so the page can say "ask for a new PIN"
-- instead of "wrong PIN" when the PIN is locked, expired or was never issued.
-- Returns 'ok' | 'invalid' | 'locked' | 'expired' | 'missing'. A wrong PIN still counts toward
-- the 10-attempt lockout (check_scorer_pin); the function never raises, so that count isn't rolled back.
drop function public.verify_scorer_pin(uuid, public.side, text);

create function public.verify_scorer_pin(p_game_id uuid, p_side public.side, p_pin text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v public.game_scorer_pins;
begin
  select * into v from public.game_scorer_pins where game_id = p_game_id and side = p_side;
  if not found then
    return 'missing';
  elsif v.failed_attempts >= 10 then
    return 'locked';
  elsif v.expires_at < now() then
    return 'expired';
  elsif public.check_scorer_pin(p_game_id, p_side, p_pin) then
    return 'ok';
  end if;
  -- This miss may have been the 10th.
  select * into v from public.game_scorer_pins where game_id = p_game_id and side = p_side;
  return case when v.failed_attempts >= 10 then 'locked' else 'invalid' end;
end $$;
