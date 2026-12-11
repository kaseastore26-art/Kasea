-- "Combínalo": fotos del anillo MagSafe / funda AirPods a juego en cada funda.
alter table public.products
  add column if not exists ring_image_url text,
  add column if not exists airpods_image_url text;

-- Productos base (precio y stock de los accesorios en blanco). No salen en la tienda.
insert into public.products (handle, title, description, status, tags)
select 'anillo-magsafe', 'Anillo MagSafe', 'Anillo magnético a juego con tu funda. Solo se pega con funda MagSafe o iPhone sin funda.', 'active', array['otros']
where not exists (select 1 from public.products where handle = 'anillo-magsafe');

insert into public.products (handle, title, description, status, tags)
select 'funda-airpods', 'Funda AirPods', 'Funda para AirPods a juego con tu funda.', 'active', array['otros']
where not exists (select 1 from public.products where handle = 'funda-airpods');

insert into public.product_variants (product_id, title, price_cents, stock, position)
select p.id, 'Default Title', 1199, 0, 0 from public.products p
where p.handle = 'anillo-magsafe'
  and not exists (select 1 from public.product_variants v where v.product_id = p.id);

insert into public.product_variants (product_id, title, price_cents, stock, position)
select p.id, 'Default Title', 1499, 0, 0 from public.products p
where p.handle = 'funda-airpods'
  and not exists (select 1 from public.product_variants v where v.product_id = p.id);
