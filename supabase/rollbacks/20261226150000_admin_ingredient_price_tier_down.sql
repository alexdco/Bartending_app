-- Rollback for 20261226150000_admin_ingredient_price_tier.sql (spec 0106 migration B).
-- Drops the admin edit; the tiers it wrote stay in ingredients.price_tier.

drop function if exists public.admin_set_ingredient_price_tier(uuid, text);
