create table public.checkout_orders(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users on delete cascade,
 sku text not null,products text[] not null,amount_paise integer not null check(amount_paise>0),
 early_bird boolean not null default false,created_at timestamptz not null default now(),
 expires_at timestamptz not null default(now()+interval '30 minutes'),paid_at timestamptz,
 provider_link text unique,payment_url text);
create index checkout_member_idx on public.checkout_orders(user_id,created_at desc);
alter table public.checkout_orders enable row level security;
revoke all on public.checkout_orders from public,anon,authenticated;
grant select on public.checkout_orders to authenticated;
grant select,update,insert on public.checkout_orders to service_role;
create policy own_orders on public.checkout_orders for select to authenticated using(user_id=(select auth.uid()));

create function public.reserve_checkout(buyer uuid, sku_name text) returns public.checkout_orders
language plpgsql security definer set search_path='' as $$
declare items text[]; price integer; early boolean=false; existing public.checkout_orders; used integer;
begin
 perform pg_advisory_xact_lock(28936,2);
 items=case sku_name when 'placement' then array['placement'] when 'communication' then array['communication'] when 'video' then array['video']
 when 'pair' then array['placement','communication'] when 'all' then array['placement','communication','video'] end;
 if items is null then raise exception 'Unknown product' using errcode='22023'; end if;
 if exists(select 1 from public.purchases where user_id=buyer and product=any(items)) then raise exception 'Your account already owns an included course' using errcode='22023'; end if;
 select * into existing from public.checkout_orders where user_id=buyer and products && items and paid_at is null and expires_at>now() order by created_at desc limit 1;
 if found then
 if existing.sku=sku_name then return existing; end if;
 raise exception 'Another checkout includes this course. Finish that checkout or wait for its reservation to expire.' using errcode='22023';
 end if;
 if sku_name='placement' then
 select count(*) into used from public.purchases where product='placement' and coalesce(reference,'')<>'tester';
 used=used+(select count(*) from public.checkout_orders where early_bird and paid_at is null and expires_at>now());
 early=used<100; price=case when early then 49900 else 79900 end;
 elsif sku_name='communication' then
 price=case when exists(select 1 from public.purchases where user_id=buyer and product in ('placement','video') and created_at>=now()-interval '7 days' and coalesce(reference,'')<>'tester') then 29900 else 49900 end;
 else price=case sku_name when 'video' then 59900 when 'pair' then 89900 when 'all' then 129900 end;
 end if;
 insert into public.checkout_orders(user_id,sku,products,amount_paise,early_bird) values(buyer,sku_name,items,price,early) returning * into existing;
 return existing;
end $$;
create function public.fulfill_checkout(order_ref uuid, link_id text, total_paise integer, currency_code text) returns void
language plpgsql security definer set search_path='' as $$
declare o public.checkout_orders;
begin
 select * into strict o from public.checkout_orders where id=order_ref for update;
 if currency_code is distinct from 'INR' or o.amount_paise is distinct from total_paise or link_id is null or (o.provider_link is not null and o.provider_link<>link_id) then raise exception 'Payment mismatch'; end if;
 if o.paid_at is not null then return; end if;
 update public.checkout_orders set provider_link=link_id,paid_at=now() where id=order_ref;
 insert into public.purchases(user_id,product,amount_inr,reference)
 select o.user_id,item,case when cardinality(o.products)=1 then o.amount_paise/100 end,o.id::text from unnest(o.products) item
 on conflict(user_id,product) do nothing;
end $$;
revoke all on function public.reserve_checkout(uuid,text),public.fulfill_checkout(uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.reserve_checkout(uuid,text),public.fulfill_checkout(uuid,text,integer,text) to service_role;

-- Public storefront pricing uses the same reservation count as checkout.
create function public.placement_price() returns integer language sql stable security definer set search_path='' as $$
 select case when
 (select count(*) from public.purchases where product='placement' and coalesce(reference,'')<>'tester')+
 (select count(*) from public.checkout_orders where early_bird and paid_at is null and expires_at>now())<100
 then 499 else 799 end;
$$;
revoke all on function public.placement_price() from public;
grant execute on function public.placement_price() to anon,authenticated;
