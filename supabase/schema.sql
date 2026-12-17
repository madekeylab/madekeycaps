-- =====================================================================
-- Madekeycaps · Supabase 스키마 + 보안 정책(RLS)
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run 하세요.
-- 여러 번 실행해도 안전하도록(idempotent) 작성했습니다.
-- =====================================================================

-- ---------- 고객 프로필 ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text check (char_length(name) <= 40),
  phone text check (phone is null or phone ~ '^01[016789][0-9]{7,8}$'),
  marketing_opt_in boolean not null default false,       -- 광고성 정보(신규 런칭 소식) 수신 동의
  marketing_opt_in_at timestamptz,
  night_opt_in boolean not null default false,           -- 야간(21시~08시) 수신 별도 동의
  role text not null default 'customer' check (role in ('customer','admin')),
  created_at timestamptz not null default now()
);

-- 가입 시 프로필 자동 생성
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- 관리자 판별 (RLS 안에서 쓰므로 security definer)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- 고객이 자기 role 을 바꾸거나 동의 시각을 위조하지 못하게 막기
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- 사이트(로그인 사용자)에서는 관리자만 role 변경 가능. SQL Editor(로그인 토큰 없음)에서는 허용.
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'role change not allowed';
  end if;
  new.email := old.email;
  if new.marketing_opt_in and not old.marketing_opt_in then
    new.marketing_opt_in_at := now();
  elsif not new.marketing_opt_in then
    new.marketing_opt_in_at := null;
    new.night_opt_in := false;
  else
    new.marketing_opt_in_at := old.marketing_opt_in_at;
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile();

-- ---------- 수집(즐겨찾기) ----------
create table if not exists public.favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  cw_id text not null check (cw_id ~ '^[0-9a-f]{6,12}$'),
  data jsonb not null default '{}' check (pg_column_size(data) < 2000),
  created_at timestamptz not null default now(),
  primary key (user_id, cw_id)
);

-- ---------- My Atlas(보유 컬렉션) ----------
create table if not exists public.collection (
  user_id uuid not null references auth.users(id) on delete cascade,
  cw_id text not null check (cw_id ~ '^[0-9a-f]{6,12}$'),
  maker_slug text not null check (maker_slug ~ '^[a-z0-9-]{1,60}$'),
  data jsonb not null default '{}' check (pg_column_size(data) < 2000),
  source text not null default 'manual' check (source in ('manual','purchase')),
  created_at timestamptz not null default now(),
  primary key (user_id, cw_id)
);

-- ---------- 작가 응원(팔로우) ----------
create table if not exists public.follows (
  user_id uuid not null references auth.users(id) on delete cascade,
  maker_slug text not null check (maker_slug ~ '^[a-z0-9-]{1,60}$'),
  last_seen_at timestamptz not null default now(),
  auto boolean not null default false,  -- 구매로 자동 추가된 작가
  created_at timestamptz not null default now(),
  primary key (user_id, maker_slug)
);

-- 응원 수(개인 정보 없이 숫자만 공개)
create or replace function public.follow_counts() returns table(maker_slug text, n bigint)
language sql stable security definer set search_path = public as $$
  select maker_slug, count(*) from public.follows group by maker_slug;
$$;

-- ---------- 상품(관리자 등록) ----------
create table if not exists public.products (
  id bigint generated always as identity primary key,
  cw_id text check (cw_id is null or cw_id ~ '^[0-9a-f]{6,12}$'),
  maker_slug text not null check (maker_slug ~ '^[a-z0-9-]{1,60}$'),
  title text not null check (char_length(title) between 1 and 120),
  sculpt text check (char_length(sculpt) <= 120),
  price integer not null check (price between 0 and 100000000),   -- 원(KRW)
  stock integer not null default 0 check (stock >= 0 and stock <= 9999),
  active boolean not null default true,
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);

-- 작가별 참고 가격대(도감 상세 페이지 표시용)
create table if not exists public.maker_prices (
  maker_slug text primary key check (maker_slug ~ '^[a-z0-9-]{1,60}$'),
  min_price integer not null check (min_price >= 0),
  max_price integer not null check (max_price >= min_price),
  note text check (char_length(note) <= 200),
  updated_at timestamptz not null default now()
);

-- ---------- 주문 ----------
create table if not exists public.orders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','paid','shipped','done','cancelled')),
  total integer not null check (total >= 0),
  name text not null check (char_length(name) between 1 and 40),
  phone text not null check (phone ~ '^01[016789][0-9]{7,8}$'),
  address text not null check (char_length(address) between 5 and 200),
  memo text check (char_length(memo) <= 300),
  created_at timestamptz not null default now()
);
create table if not exists public.order_items (
  order_id bigint not null references public.orders(id) on delete cascade,
  product_id bigint not null references public.products(id),
  cw_id text,
  maker_slug text not null,
  title text not null,
  price integer not null,
  qty integer not null check (qty between 1 and 5),
  primary key (order_id, product_id)
);

-- 주문 생성: 가격·재고는 서버에서만 계산 (클라이언트가 보낸 가격은 쓰지 않음)
create or replace function public.place_order(items jsonb, p_name text, p_phone text, p_address text, p_memo text)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  oid bigint;
  it jsonb;
  pr public.products%rowtype;
  q int;
  sum_total int := 0;
  recent int;
begin
  if uid is null then raise exception 'login required'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) between 1 and 20 is not true then
    raise exception 'invalid items';
  end if;
  -- 남용 방지: 10분에 주문 5건까지
  select count(*) into recent from public.orders where user_id = uid and created_at > now() - interval '10 minutes';
  if recent >= 5 then raise exception 'too many orders, try later'; end if;

  insert into public.orders (user_id, total, name, phone, address, memo)
  values (uid, 0, trim(p_name), regexp_replace(p_phone, '[^0-9]', '', 'g'), trim(p_address), nullif(trim(p_memo), ''))
  returning id into oid;

  for it in select * from jsonb_array_elements(items) loop
    q := (it->>'qty')::int;
    if q is null or q < 1 or q > 5 then raise exception 'invalid qty'; end if;
    select * into pr from public.products where id = (it->>'id')::bigint for update;
    if not found or not pr.active then raise exception 'product unavailable: %', it->>'id'; end if;
    if pr.stock < q then raise exception 'out of stock: %', pr.title; end if;
    update public.products set stock = stock - q where id = pr.id;
    insert into public.order_items (order_id, product_id, cw_id, maker_slug, title, price, qty)
    values (oid, pr.id, pr.cw_id, pr.maker_slug, pr.title, pr.price, q);
    sum_total := sum_total + pr.price * q;
    -- 구매한 작가는 자동으로 '내 작가'에 추가
    insert into public.follows (user_id, maker_slug, auto) values (uid, pr.maker_slug, true)
    on conflict (user_id, maker_slug) do nothing;
  end loop;

  update public.orders set total = sum_total where id = oid;
  -- 다음 주문 때 다시 입력하지 않도록 프로필에 연락처 저장
  update public.profiles set name = coalesce(name, trim(p_name)),
    phone = coalesce(phone, regexp_replace(p_phone, '[^0-9]', '', 'g')) where id = uid;
  return oid;
end $$;

-- 입금 확인(paid) 이상이 되면 구매 작품을 My Atlas 에 자동 전시
create or replace function public.order_to_collection() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('paid','shipped','done') and old.status in ('pending','cancelled') then
    insert into public.collection (user_id, cw_id, maker_slug, data, source)
    select new.user_id, oi.cw_id, oi.maker_slug,
           jsonb_build_object('n', oi.title), 'purchase'
    from public.order_items oi where oi.order_id = new.id and oi.cw_id is not null
    on conflict (user_id, cw_id) do update set source = 'purchase';
  end if;
  -- 취소 시 재고 복구
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.products p set stock = p.stock + oi.qty
    from public.order_items oi where oi.order_id = new.id and oi.product_id = p.id;
  end if;
  return new;
end $$;
drop trigger if exists orders_status on public.orders;
create trigger orders_status after update of status on public.orders
  for each row execute function public.order_to_collection();

-- 고객은 대기 중인 주문만 직접 취소 가능
create or replace function public.cancel_my_order(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.orders set status = 'cancelled'
  where id = p_id and user_id = auth.uid() and status = 'pending';
  if not found then raise exception 'cannot cancel'; end if;
end $$;

-- ---------- 커스텀 주문 문의 ----------
create table if not exists public.custom_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  maker_slug text not null check (maker_slug ~ '^[a-z0-9-]{1,60}$'),
  message text not null check (char_length(message) between 10 and 2000),
  budget text check (char_length(budget) <= 60),
  status text not null default 'new' check (status in ('new','contacted','closed')),
  created_at timestamptz not null default now()
);
create or replace function public.limit_custom_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.custom_requests
      where user_id = new.user_id and created_at > now() - interval '1 day') >= 5 then
    raise exception 'daily limit reached';
  end if;
  new.status := 'new';
  return new;
end $$;
drop trigger if exists custom_requests_limit on public.custom_requests;
create trigger custom_requests_limit before insert on public.custom_requests
  for each row execute function public.limit_custom_requests();

-- ---------- 사이트 설정(입금 계좌 등) ----------
create table if not exists public.settings (
  key text primary key check (key ~ '^[a-z_]{1,40}$'),
  value text not null check (char_length(value) <= 500)
);

-- ---------- 알림 발송 기록 ----------
create table if not exists public.launch_notices (
  id bigint generated always as identity primary key,
  title text not null,
  body text not null,
  target_count integer not null default 0,
  sent_count integer not null default 0,
  result text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- =====================================================================
-- RLS: 모든 테이블에 켜고, 필요한 것만 허용
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.favorites enable row level security;
alter table public.collection enable row level security;
alter table public.follows enable row level security;
alter table public.products enable row level security;
alter table public.maker_prices enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.custom_requests enable row level security;
alter table public.settings enable row level security;
alter table public.launch_notices enable row level security;

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- profiles: 본인 조회·수정, 관리자 전체 조회·수정
create policy p_profiles_sel on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy p_profiles_upd on public.profiles for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- favorites / collection / follows: 본인 것만
create policy p_fav_all on public.favorites for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_col_sel on public.collection for select using (user_id = auth.uid() or public.is_admin());
create policy p_col_ins on public.collection for insert with check (user_id = auth.uid() and source = 'manual');
create policy p_col_del on public.collection for delete using (user_id = auth.uid());
create policy p_fol_all on public.follows for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- products / maker_prices: 누구나 조회(활성 상품), 관리자만 수정
create policy p_prod_sel on public.products for select using (active or public.is_admin());
create policy p_prod_adm on public.products for all using (public.is_admin()) with check (public.is_admin());
create policy p_mp_sel on public.maker_prices for select using (true);
create policy p_mp_adm on public.maker_prices for all using (public.is_admin()) with check (public.is_admin());

-- orders: 본인 조회(생성은 place_order 함수로만), 관리자 조회·상태 변경
create policy p_ord_sel on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy p_ord_adm on public.orders for update using (public.is_admin()) with check (public.is_admin());
create policy p_oi_sel on public.order_items for select using (
  exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())));

-- custom_requests: 본인 작성·조회, 관리자 전체
create policy p_cr_ins on public.custom_requests for insert with check (user_id = auth.uid());
create policy p_cr_sel on public.custom_requests for select using (user_id = auth.uid() or public.is_admin());
create policy p_cr_adm on public.custom_requests for update using (public.is_admin()) with check (public.is_admin());

-- settings: 로그인 사용자 조회(입금 계좌), 관리자 수정
create policy p_set_sel on public.settings for select using (auth.uid() is not null);
create policy p_set_adm on public.settings for all using (public.is_admin()) with check (public.is_admin());

-- launch_notices: 관리자만
create policy p_ln_adm on public.launch_notices for all using (public.is_admin()) with check (public.is_admin());

-- 함수 실행 권한 최소화 (PostgreSQL 은 기본으로 PUBLIC 에 실행 권한을 주므로 먼저 회수)
revoke execute on function public.place_order(jsonb, text, text, text, text) from public, anon;
revoke execute on function public.cancel_my_order(bigint) from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.guard_profile() from public, anon, authenticated;
revoke execute on function public.order_to_collection() from public, anon, authenticated;
revoke execute on function public.limit_custom_requests() from public, anon, authenticated;
grant execute on function public.place_order(jsonb, text, text, text, text) to authenticated;
grant execute on function public.cancel_my_order(bigint) to authenticated;
grant execute on function public.follow_counts() to anon, authenticated;

-- =====================================================================
-- 첫 관리자 지정: 사이트에서 한 번 로그인한 뒤 아래 줄의 이메일을 바꿔 실행
-- update public.profiles set role = 'admin' where email = 'you@example.com';
-- 입금 계좌 설정 예:
-- insert into public.settings values ('bank_account', '은행명 000-0000-0000 예금주') on conflict (key) do update set value = excluded.value;
-- =====================================================================
