-- Stock de fundas MagSafe por modelo (columna aparte del stock normal).
alter table public.case_model_stock
  add column if not exists stock_magsafe integer not null default 0;
