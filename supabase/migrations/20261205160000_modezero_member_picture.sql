-- Mode Zero: a member's own picture, kept as a small square image (made in the browser, at most
-- 256 pixels wide) in the member's row. No separate file store is needed for something this small.
alter table public.members add column if not exists avatar text;
