-- Spec 0043 tracer bullet seed: one recipe, two ingredients, real values.
-- Run AFTER supabase/migrations/20261029120000_recipe_style_tips_allergens.sql.

update public.recipes
set drink_style = 'sour',
    drink_style_note = 'A classic gin sour, tart from lemon and softly sweet from raspberry, with a silky egg white foam.',
    bartender_tip = 'Dry shake without ice first to build the foam, then shake again hard with ice before straining.',
    presentation_tip = 'Serve straight up in a chilled coupe and let the pink foam settle into a clean layer on top.'
where id = 'b926e79c-1907-417f-b75f-d2a5158c0a29'; -- Clover Club

update public.ingredients set allergens = '{egg}' where id = '9bf9e899-0c6f-4da2-9ed9-b552dbb9233f'; -- Egg white
update public.ingredients set allergens = '{}'    where id = 'c07b391f-f57f-48c1-b880-80c5918cc55c'; -- Gin
