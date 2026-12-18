-- =====================================================================
-- Madekeycaps · Supabase 스키마 + 보안 정책(RLS)  (v3: 판매·중고 안전거래·공제·콜라보·알림)
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run 하세요.
-- 여러 번 실행해도 안전하도록(idempotent) 작성했습니다. 이전 버전을 이미 실행했어도 그대로 다시 실행하면 됩니다.
-- =====================================================================

-- ---------- 고객 프로필 ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text check (char_length(name) <= 40),
  phone text check (phone is null or phone ~ '^01[016789][0-9]{7,8}$'),
  marketing_opt_in boolean not null default false,       -- 광고성 정보(신규 런칭 소식) 알림톡 수신 동의
  marketing_opt_in_at timestamptz,
  night_opt_in boolean not null default false,           -- 야간(21시~08시) 수신 별도 동의 (알림톡·푸시 공통)
  role text not null default 'customer',
  maker_slug text check (maker_slug is null or maker_slug ~ '^[a-z0-9-]{1,60}$'),  -- 작가 계정이면 연결된 작가
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists maker_slug text check (maker_slug is null or maker_slug ~ '^[a-z0-9-]{1,60}$');
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('customer','maker','admin'));

-- 가입 시 프로필 자동 생성 (문자 인증 가입자는 인증된 휴대폰 번호를 그대로 저장)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare p text := nullif(regexp_replace(coalesce(new.phone, ''), '[^0-9]', '', 'g'), '');
begin
  if p like '82%' then p := '0' || substr(p, 3); end if;
  if p !~ '^01[016789][0-9]{7,8}$' then p := null; end if;
  insert into public.profiles (id, email, phone) values (new.id, new.email, p)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
-- 이 스키마를 실행하기 전에 이미 가입한 사람의 프로필도 만들어 둠
insert into public.profiles (id, email, phone)
select u.id, u.email,
  case when '0' || substr(regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g'), 3) ~ '^01[016789][0-9]{7,8}$'
       then '0' || substr(regexp_replace(u.phone, '[^0-9]', '', 'g'), 3) end
from auth.users u
on conflict (id) do nothing;

-- 관리자 판별 (RLS 안에서 쓰므로 security definer)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;
-- 내가 작가 계정이면 연결된 작가 slug
create or replace function public.my_maker_slug() returns text
language sql stable security definer set search_path = public as $$
  select maker_slug from public.profiles where id = auth.uid() and role = 'maker';
$$;

-- 고객이 자기 role·작가 연결을 바꾸거나 동의 시각을 위조하지 못하게 막기
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- 사이트(로그인 사용자)에서는 관리자만 role·작가 연결 변경 가능. SQL Editor(로그인 토큰 없음)에서는 허용.
  if (new.role is distinct from old.role or new.maker_slug is distinct from old.maker_slug)
     and auth.uid() is not null and not public.is_admin() then
    raise exception 'role change not allowed';
  end if;
  new.email := old.email;
  if new.marketing_opt_in and not old.marketing_opt_in then
    new.marketing_opt_in_at := now();
  elsif not new.marketing_opt_in then
    new.marketing_opt_in_at := null;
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
create index if not exists favorites_cw on public.favorites (cw_id);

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
create index if not exists follows_maker on public.follows (maker_slug);

-- 응원 수(개인 정보 없이 숫자만 공개)
create or replace function public.follow_counts() returns table(maker_slug text, n bigint)
language sql stable security definer set search_path = public as $$
  select maker_slug, count(*) from public.follows group by maker_slug;
$$;

-- ---------- 판매자 정산 계좌 (본인·관리자만 조회) ----------
create table if not exists public.payout_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  bank text not null check (char_length(bank) between 2 and 40),
  account text not null check (account ~ '^[0-9-]{6,30}$'),
  holder text not null check (char_length(holder) between 1 and 30),
  updated_at timestamptz not null default now()
);

-- ---------- 판매 상품 ----------
-- condition: new(새제품) / used(중고)
-- seller_id: null = Madekeycaps 직접 판매, 작가 계정 = 작가 직판 새제품, 일반 회원 = 중고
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
  condition text not null default 'new' check (condition in ('new','used')),
  seller_id uuid references auth.users(id) on delete set null,
  grade text check (grade is null or grade in ('mint','good','used','flaw')),
  photos text[] not null default '{}' check (cardinality(photos) <= 4),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.products add column if not exists condition text not null default 'new' check (condition in ('new','used'));
alter table public.products add column if not exists seller_id uuid references auth.users(id) on delete set null;
alter table public.products add column if not exists grade text check (grade is null or grade in ('mint','good','used','flaw'));
alter table public.products add column if not exists photos text[] not null default '{}' check (cardinality(photos) <= 4);
alter table public.products add column if not exists updated_at timestamptz not null default now();
create index if not exists products_cw on public.products (cw_id) where active;
create index if not exists products_seller on public.products (seller_id);

-- 사진 경로 형식: {업로더 uid}/{12자리 hex}.jpg|webp  (listing-photos 버킷)
create or replace function public.valid_photos(p text[], owner uuid) returns boolean
language sql immutable as $$
  select coalesce(bool_and(x ~ '^[0-9a-f-]{36}/[0-9a-f]{12}\.(jpg|webp)$'
                           and (owner is null or split_part(x, '/', 1) = owner::text)), true)
  from unnest(coalesce(p, '{}')) as x;
$$;

-- 상품 등록·수정 규칙 (사이트에서 직접 쓰는 경우에만 적용. 주문 함수 등 서버 함수 안에서는 건너뜀)
create or replace function public.guard_product() returns trigger
language plpgsql set search_path = public as $$
declare me uuid := auth.uid(); prof public.profiles%rowtype; n int;
begin
  new.updated_at := now();
  if not public.valid_photos(new.photos, null) then raise exception 'invalid photo'; end if;
  if current_user not in ('authenticated', 'anon') or public.is_admin() then return new; end if;
  if me is null then raise exception 'login required'; end if;
  if not public.valid_photos(new.photos, me) then raise exception 'invalid photo'; end if;
  if tg_op = 'INSERT' then
    select * into prof from public.profiles where id = me;
    new.seller_id := me; new.created_at := now();
    if new.condition = 'used' then
      if new.cw_id is null then raise exception 'cw_id required'; end if;
      if new.grade is null then raise exception 'grade required'; end if;
      if new.stock > 5 then raise exception 'invalid stock'; end if;
    elsif not (prof.role = 'maker' and prof.maker_slug = new.maker_slug) then
      raise exception 'maker only';
    end if;
    if not exists (select 1 from public.payout_accounts where user_id = me) then
      raise exception 'payout account required';
    end if;
    select count(*) into n from public.products where seller_id = me and created_at > now() - interval '1 day';
    if n >= 10 then raise exception 'daily limit reached'; end if;
  else
    if old.seller_id is distinct from me then raise exception 'not yours'; end if;
    -- 판매자가 바꿀 수 없는 항목
    new.seller_id := old.seller_id; new.condition := old.condition; new.maker_slug := old.maker_slug;
    new.cw_id := old.cw_id; new.created_at := old.created_at;
    if new.condition = 'used' and new.stock > 5 then raise exception 'invalid stock'; end if;
  end if;
  return new;
end $$;
drop trigger if exists products_guard on public.products;
create trigger products_guard before insert or update on public.products
  for each row execute function public.guard_product();

-- 작가별 참고 가격대(도감 상세 페이지 표시용)
create table if not exists public.maker_prices (
  maker_slug text primary key check (maker_slug ~ '^[a-z0-9-]{1,60}$'),
  min_price integer not null check (min_price >= 0),
  max_price integer not null check (max_price >= min_price),
  note text check (char_length(note) <= 200),
  updated_at timestamptz not null default now()
);

-- ---------- 주문 (모든 결제는 Madekeycaps 계좌로 받는 안전거래) ----------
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
-- ship_status: 판매자(작가·회원) 상품의 배송·정산 단계
--   waiting(발송 대기) → shipped(판매자 발송) → received(구매자 수령 확인) → settled(관리자 정산 완료)
create table if not exists public.order_items (
  order_id bigint not null references public.orders(id) on delete cascade,
  product_id bigint not null references public.products(id),
  cw_id text,
  maker_slug text not null,
  title text not null,
  price integer not null,
  qty integer not null check (qty between 1 and 5),
  seller_id uuid references auth.users(id) on delete set null,
  condition text not null default 'new',
  ship_status text not null default 'waiting' check (ship_status in ('waiting','shipped','received','settled')),
  tracking text check (char_length(tracking) <= 60),
  shipped_at timestamptz, received_at timestamptz, settled_at timestamptz,
  primary key (order_id, product_id)
);
alter table public.order_items add column if not exists seller_id uuid references auth.users(id) on delete set null;
alter table public.order_items add column if not exists condition text not null default 'new';
alter table public.order_items add column if not exists ship_status text not null default 'waiting' check (ship_status in ('waiting','shipped','received','settled'));
alter table public.order_items add column if not exists tracking text check (char_length(tracking) <= 60);
alter table public.order_items add column if not exists shipped_at timestamptz;
alter table public.order_items add column if not exists received_at timestamptz;
alter table public.order_items add column if not exists settled_at timestamptz;
create index if not exists order_items_seller on public.order_items (seller_id);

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
    if pr.seller_id = uid then raise exception 'own listing'; end if;
    if pr.stock < q then raise exception 'out of stock: %', pr.title; end if;
    update public.products set stock = stock - q where id = pr.id;
    insert into public.order_items (order_id, product_id, cw_id, maker_slug, title, price, qty, seller_id, condition)
    values (oid, pr.id, pr.cw_id, pr.maker_slug, pr.title, pr.price, q, pr.seller_id, pr.condition);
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

-- ---------- 알림함 (사이트 안 알림 + 웹 푸시 발송 대기열) ----------
create table if not exists public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('listing','groupbuy','gb_result','sale','system')),
  title text not null check (char_length(title) <= 120),
  body text check (char_length(body) <= 300),
  url text check (url is null or url ~ '^#/[A-Za-z0-9/_-]{0,200}$'),
  ref text check (char_length(ref) <= 40),
  read_at timestamptz,
  pushed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user on public.notifications (user_id, created_at desc);
create index if not exists notifications_push on public.notifications (created_at) where pushed_at is null;

create or replace function public.notif_read(p_ids bigint[] default null) returns void
language sql security definer set search_path = public as $$
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_ids is null or id = any(p_ids));
$$;

-- 푸시 발송 함수(push-dispatch)가 아직 안 보낸 알림을 한 번만 가져가도록 표시 (서버 전용)
create or replace function public.claim_push_batch(p_limit int default 2000) returns table(
  id bigint, user_id uuid, title text, body text, url text, night_ok boolean)
language sql security definer set search_path = public as $$
  with c as (
    update public.notifications n set pushed_at = now()
    where n.id in (select x.id from public.notifications x
                   where x.pushed_at is null and x.created_at > now() - interval '1 day'
                   order by x.id limit least(greatest(p_limit, 1), 5000) for update skip locked)
    returning n.id, n.user_id, n.title, n.body, n.url
  )
  select c.id, c.user_id, c.title, c.body, c.url, coalesce(p.night_opt_in, false)
  from c left join public.profiles p on p.id = c.user_id;
$$;

-- 웹 푸시 구독 (푸시 서비스 주소만 허용: 서버가 임의 주소로 요청하지 않도록)
create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,30}$'),
  ua text check (char_length(ua) <= 200),
  created_at timestamptz not null default now()
);
create or replace function public.push_register(p_endpoint text, p_p256dh text, p_auth text, p_ua text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'login required'; end if;
  if (select count(*) from public.push_subscriptions where user_id = auth.uid()) >= 10 then
    delete from public.push_subscriptions where id = (select min(id) from public.push_subscriptions where user_id = auth.uid());
  end if;
  -- 같은 기기를 다른 계정이 쓰던 경우 구독을 넘겨받음
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, ua)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_ua, 200));
end $$;

-- 판매 등록 → 그 작품을 수집했거나 그 작가를 응원하는 회원에게 알림
create or replace function public.notify_listing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not new.active or new.stock < 1 then return new; end if;
  insert into public.notifications (user_id, kind, title, body, url, ref)
  select t.user_id, 'listing',
    format('[%s] %s', case when new.condition = 'used' then '중고' else '새제품' end, new.title),
    case when bool_or(t.fav) then '수집한 작품이 판매 등록됐어요' else '응원하는 작가의 새 판매' end
      || ' · ' || to_char(new.price, 'FM999,999,999') || '원',
    case when new.cw_id is not null then '#/item/' || new.maker_slug || '/' || new.cw_id else '#/product/' || new.id end,
    'p:' || new.id
  from (
    select user_id, true as fav from public.favorites where new.cw_id is not null and cw_id = new.cw_id
    union all
    select user_id, false from public.follows where maker_slug = new.maker_slug
  ) t
  where t.user_id is distinct from new.seller_id
  group by t.user_id
  limit 5000;
  return new;
end $$;
drop trigger if exists products_notify on public.products;
create trigger products_notify after insert on public.products
  for each row execute function public.notify_listing();

-- 입금 확인(paid) 이상이 되면 구매 작품을 My Atlas 에 자동 전시, 판매자에게 발송 요청 알림
create or replace function public.order_to_collection() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('paid','shipped','done') and old.status in ('pending','cancelled') then
    insert into public.collection (user_id, cw_id, maker_slug, data, source)
    select new.user_id, oi.cw_id, oi.maker_slug,
           jsonb_build_object('n', oi.title), 'purchase'
    from public.order_items oi where oi.order_id = new.id and oi.cw_id is not null
    on conflict (user_id, cw_id) do update set source = 'purchase';
    insert into public.notifications (user_id, kind, title, body, url, ref)
    select oi.seller_id, 'sale', '판매한 상품의 입금이 확인됐어요',
           left(oi.title, 80) || ' · 판매 관리에서 배송지를 확인하고 발송해 주세요.', '#/sell', 'o:' || new.id
    from public.order_items oi where oi.order_id = new.id and oi.seller_id is not null;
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

-- 판매자(작가·중고 판매 회원): 내 판매 내역. 구매자 배송 정보는 입금 확인 후 발송이 끝날 때까지만 보임.
create or replace function public.my_sales() returns table(
  order_id bigint, product_id bigint, cw_id text, maker_slug text, title text, price int, qty int,
  condition text, order_status text, ship_status text, tracking text, created_at timestamptz,
  buyer_name text, buyer_phone text, buyer_address text, buyer_memo text)
language sql stable security definer set search_path = public as $$
  select oi.order_id, oi.product_id, oi.cw_id, oi.maker_slug, oi.title, oi.price, oi.qty,
    oi.condition, o.status, oi.ship_status, oi.tracking, o.created_at,
    case when o.status in ('paid','shipped','done') and oi.ship_status in ('waiting','shipped') then o.name end,
    case when o.status in ('paid','shipped','done') and oi.ship_status in ('waiting','shipped') then o.phone end,
    case when o.status in ('paid','shipped','done') and oi.ship_status in ('waiting','shipped') then o.address end,
    case when o.status in ('paid','shipped','done') and oi.ship_status in ('waiting','shipped') then o.memo end
  from public.order_items oi join public.orders o on o.id = oi.order_id
  where oi.seller_id = auth.uid()
  order by o.created_at desc limit 500;
$$;

-- 판매자 발송 처리 (입금 확인된 주문만)
create or replace function public.seller_ship(p_order bigint, p_product bigint, p_tracking text) returns void
language plpgsql security definer set search_path = public as $$
declare buyer uuid; t text;
begin
  t := left(trim(coalesce(p_tracking, '')), 60);
  if char_length(t) < 4 then raise exception 'tracking required'; end if;
  update public.order_items oi set ship_status = 'shipped', tracking = t, shipped_at = now()
  from public.orders o
  where o.id = oi.order_id and oi.order_id = p_order and oi.product_id = p_product
    and oi.seller_id = auth.uid() and o.status in ('paid','shipped') and oi.ship_status in ('waiting','shipped')
  returning o.user_id into buyer;
  if buyer is null then raise exception 'cannot update'; end if;
  insert into public.notifications (user_id, kind, title, body, url, ref)
  values (buyer, 'sale', '주문하신 상품이 발송됐어요', '송장 ' || t || ' · 받으면 주문 내역에서 수령 확인을 눌러 주세요.', '#/orders', 'o:' || p_order);
end $$;

-- 구매자 수령 확인 → 관리자가 판매자에게 정산
create or replace function public.buyer_confirm(p_order bigint, p_product bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.order_items oi set ship_status = 'received', received_at = now()
  from public.orders o
  where o.id = oi.order_id and oi.order_id = p_order and oi.product_id = p_product
    and o.user_id = auth.uid() and oi.ship_status = 'shipped';
  if not found then raise exception 'cannot update'; end if;
end $$;

-- ---------- 작가 계정 신청 (관리자가 작가 본인임을 확인한 뒤 승인) ----------
create table if not exists public.maker_claims (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  maker_slug text not null check (maker_slug ~ '^[a-z0-9-]{1,60}$'),
  message text not null check (char_length(message) between 5 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create or replace function public.guard_maker_claim() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.maker_claims where user_id = new.user_id and status = 'pending') >= 3 then
    raise exception 'daily limit reached';
  end if;
  new.status := 'pending'; new.decided_at := null; new.created_at := now();
  return new;
end $$;
drop trigger if exists maker_claims_guard on public.maker_claims;
create trigger maker_claims_guard before insert on public.maker_claims
  for each row execute function public.guard_maker_claim();

create or replace function public.decide_maker_claim(p_id bigint, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c public.maker_claims%rowtype;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  update public.maker_claims set status = case when p_ok then 'approved' else 'rejected' end, decided_at = now()
  where id = p_id and status = 'pending' returning * into c;
  if not found then raise exception 'cannot update'; end if;
  if p_ok then
    update public.profiles set role = case when role = 'admin' then 'admin' else 'maker' end, maker_slug = c.maker_slug
    where id = c.user_id;
    insert into public.notifications (user_id, kind, title, body, url)
    values (c.user_id, 'system', '작가 계정이 승인됐어요', '이제 새제품 판매와 공제를 직접 등록할 수 있어요.', '#/sell');
  end if;
end $$;

-- ---------- 커스텀 주문 · 구매 문의 · 콜라보 신청 ----------
create table if not exists public.custom_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  maker_slug text not null check (maker_slug ~ '^[a-z0-9-]{1,60}$'),
  kind text not null default 'custom' check (kind in ('custom','collab','buy')),
  message text not null check (char_length(message) between 10 and 2000),
  budget text check (char_length(budget) <= 60),
  contact text check (char_length(contact) <= 120),
  meta jsonb not null default '{}' check (pg_column_size(meta) < 4000),
  status text not null default 'new',
  created_at timestamptz not null default now()
);
alter table public.custom_requests add column if not exists kind text not null default 'custom' check (kind in ('custom','collab','buy'));
alter table public.custom_requests add column if not exists contact text check (char_length(contact) <= 120);
alter table public.custom_requests add column if not exists meta jsonb not null default '{}' check (pg_column_size(meta) < 4000);
alter table public.custom_requests drop constraint if exists custom_requests_status_check;
alter table public.custom_requests add constraint custom_requests_status_check
  check (status in ('new','contacted','accepted','declined','closed'));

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

-- 작가 계정은 자기에게 온 문의·콜라보 신청의 상태만 바꿀 수 있음
create or replace function public.maker_request_status(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('contacted','accepted','declined','closed') then raise exception 'invalid status'; end if;
  update public.custom_requests set status = p_status
  where id = p_id and maker_slug = public.my_maker_slug();
  if not found then raise exception 'cannot update'; end if;
end $$;

-- ---------- 공제 (공동제작 · Group Buy) ----------
-- 작가가 수량·기간·공제가를 정해 등록 → 오픈 전까지 '판매 예정'으로 사전 신청(선입금) 받음
-- → 오픈 시각에 입금 확인된 인원이 목표 이상이면 성사(할인가로 오픈 판매), 미달이면 취소·환불
create table if not exists public.group_buys (
  id bigint generated always as identity primary key,
  maker_slug text not null check (maker_slug ~ '^[a-z0-9-]{1,60}$'),
  created_by uuid references auth.users(id) on delete set null,
  title text not null check (char_length(title) between 1 and 120),
  cw_id text check (cw_id is null or cw_id ~ '^[0-9a-f]{6,12}$'),
  photos text[] not null default '{}' check (cardinality(photos) <= 4),
  description text check (char_length(description) <= 3000),
  regular_price integer not null check (regular_price between 0 and 100000000),
  gb_price integer not null check (gb_price between 0 and 100000000),
  min_people integer not null check (min_people between 1 and 9999),
  max_qty integer not null check (max_qty between 1 and 9999),
  per_user_max integer not null default 2 check (per_user_max between 1 and 5),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  ship_eta text check (char_length(ship_eta) <= 60),
  blind boolean not null default false,
  status text not null default 'recruiting' check (status in ('recruiting','success','failed','cancelled','closed')),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (closes_at > opens_at),
  check (gb_price <= regular_price),
  check (max_qty >= min_people)
);

create table if not exists public.gb_entries (
  id bigint generated always as identity primary key,
  gb_id bigint not null references public.group_buys(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  qty integer not null check (qty between 1 and 5),
  amount integer not null check (amount >= 0),
  status text not null default 'pending'
    check (status in ('pending','paid','refund_needed','refunded','cancelled','shipped','done')),
  name text not null check (char_length(name) between 1 and 40),
  phone text not null check (phone ~ '^01[016789][0-9]{7,8}$'),
  address text not null check (char_length(address) between 5 and 200),
  memo text check (char_length(memo) <= 300),
  refund_account text check (char_length(refund_account) <= 80),
  created_at timestamptz not null default now()
);
create index if not exists gb_entries_gb on public.gb_entries (gb_id);
create index if not exists gb_entries_user on public.gb_entries (user_id);

create or replace function public.gb_entry_count(p_gb bigint) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.gb_entries where gb_id = p_gb and status <> 'cancelled';
$$;

-- 공제 등록·수정 규칙 (작가 계정은 자기 작가 이름으로만, 오픈 12시간 전까지 등록, 신청자가 생기면 조건 변경 불가)
create or replace function public.guard_group_buy() returns trigger
language plpgsql set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not public.valid_photos(new.photos, null) then raise exception 'invalid photo'; end if;
  if current_user not in ('authenticated', 'anon') or public.is_admin() then
    if tg_op = 'INSERT' then new.created_by := coalesce(new.created_by, me); end if;
    return new;
  end if;
  if me is null then raise exception 'login required'; end if;
  if not public.valid_photos(new.photos, me) then raise exception 'invalid photo'; end if;
  if tg_op = 'INSERT' then
    if new.maker_slug is distinct from public.my_maker_slug() then raise exception 'maker only'; end if;
    if new.opens_at < now() + interval '12 hours' then raise exception 'opens too soon'; end if;
    if (select count(*) from public.group_buys where created_by = me and created_at > now() - interval '1 day') >= 5 then
      raise exception 'daily limit reached';
    end if;
    new.created_by := me; new.status := 'recruiting'; new.decided_at := null; new.created_at := now();
  else
    if old.created_by is distinct from me then raise exception 'not yours'; end if;
    if old.status <> 'recruiting' or now() >= old.opens_at then raise exception 'locked'; end if;
    if new.status not in ('recruiting','cancelled') then raise exception 'invalid status'; end if;
    new.maker_slug := old.maker_slug; new.created_by := old.created_by;
    new.created_at := old.created_at; new.decided_at := old.decided_at;
    if new.status = 'recruiting' and public.gb_entry_count(old.id) > 0 and
       (new.gb_price, new.regular_price, new.min_people, new.max_qty, new.per_user_max, new.opens_at, new.closes_at, new.blind)
       is distinct from
       (old.gb_price, old.regular_price, old.min_people, old.max_qty, old.per_user_max, old.opens_at, old.closes_at, old.blind) then
      raise exception 'has entries';
    end if;
    if new.opens_at <> old.opens_at and new.opens_at < now() + interval '12 hours' then raise exception 'opens too soon'; end if;
  end if;
  return new;
end $$;
drop trigger if exists group_buys_guard on public.group_buys;
create trigger group_buys_guard before insert or update on public.group_buys
  for each row execute function public.guard_group_buy();

-- 공제 등록 알림 (블라인드면 이름을 숨김)
create or replace function public.notify_group_buy() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, kind, title, body, url, ref)
  select t.user_id, 'groupbuy',
    '[공제 예정] ' || case when new.blind then '블라인드 공제' else new.title end,
    to_char(new.opens_at at time zone 'Asia/Seoul', 'MM/DD HH24:MI') || ' 오픈 · 공제가 '
      || to_char(new.gb_price, 'FM999,999,999') || '원 · 지금 사전 신청할 수 있어요',
    '#/gb/' || new.id, 'g:' || new.id
  from (
    select user_id from public.follows where maker_slug = new.maker_slug
    union
    select user_id from public.favorites where new.cw_id is not null and cw_id = new.cw_id
  ) t
  where t.user_id is distinct from new.created_by
  limit 5000;
  return new;
end $$;
drop trigger if exists group_buys_notify on public.group_buys;
create trigger group_buys_notify after insert on public.group_buys
  for each row execute function public.notify_group_buy();

-- 공제 결과 처리: 성사/미달/취소 시 신청자 상태 정리 + 알림
create or replace function public.group_buy_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare nm text := case when new.blind and new.status = 'cancelled' then '블라인드 공제' else new.title end;
begin
  if new.status = old.status then return new; end if;
  if new.status in ('failed','cancelled') then
    insert into public.notifications (user_id, kind, title, body, url, ref)
    select distinct user_id, 'gb_result', '공제가 취소됐어요: ' || left(nm, 80),
      case when status = 'paid' then '공제가 취소됐어요. 입금하신 금액은 등록한 환불 계좌로 돌려드립니다.'
           else '공제가 취소됐어요.' end,
      '#/gb/' || new.id, 'g:' || new.id
    from public.gb_entries where gb_id = new.id and status in ('pending','paid');
    update public.gb_entries set status = 'refund_needed' where gb_id = new.id and status = 'paid';
    update public.gb_entries set status = 'cancelled' where gb_id = new.id and status = 'pending';
  elsif new.status = 'success' then
    insert into public.notifications (user_id, kind, title, body, url, ref)
    select distinct user_id, 'gb_result', '공제가 성사됐어요: ' || left(new.title, 80),
      case when status = 'paid' then '목표 인원이 모여 제작이 확정됐어요. 발송 소식을 기다려 주세요.'
           else '공제가 성사됐어요. 아직 입금 전이라면 서둘러 입금해 주세요.' end,
      '#/gb/' || new.id, 'g:' || new.id
    from public.gb_entries where gb_id = new.id and status in ('pending','paid');
    insert into public.notifications (user_id, kind, title, body, url, ref)
    select f.user_id, 'groupbuy', '[공제 오픈] ' || left(new.title, 80),
      '공제가 성사돼 할인가 ' || to_char(new.gb_price, 'FM999,999,999') || '원으로 오픈했어요',
      '#/gb/' || new.id, 'g:' || new.id
    from public.follows f
    where f.maker_slug = new.maker_slug
      and not exists (select 1 from public.gb_entries e where e.gb_id = new.id and e.user_id = f.user_id)
    limit 5000;
  end if;
  return new;
end $$;
drop trigger if exists group_buys_status on public.group_buys;
create trigger group_buys_status after update of status on public.group_buys
  for each row execute function public.group_buy_status();

-- 시간이 된 공제의 성사·미달 판정 (멱등. 공제 화면을 열 때마다 자동 호출되고, pg_cron 으로 돌려도 됨)
create or replace function public.gb_tick() returns int
language plpgsql security definer set search_path = public as $$
declare g record; ppl int; n int := 0;
begin
  for g in select * from public.group_buys
           where (status = 'recruiting' and opens_at <= now()) or (status = 'success' and closes_at <= now())
           for update skip locked loop
    if g.status = 'recruiting' then
      select count(distinct user_id) into ppl from public.gb_entries
      where gb_id = g.id and status in ('paid','shipped','done');
      update public.group_buys set status = case when ppl >= g.min_people then 'success' else 'failed' end,
             decided_at = now() where id = g.id;
    else
      update public.group_buys set status = 'closed' where id = g.id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- 공제 목록·상세 (공개). 블라인드 공제는 오픈 전까지 작품 이름·사진을 가림.
create or replace function public.gb_list(p_id bigint default null) returns table(
  id bigint, maker_slug text, title text, cw_id text, photos text[], description text,
  regular_price int, gb_price int, min_people int, max_qty int, per_user_max int,
  opens_at timestamptz, closes_at timestamptz, ship_eta text, blind boolean, status text, phase text,
  people int, taken int, my_qty int, mine boolean, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  perform public.gb_tick();
  return query
  select g.id, g.maker_slug,
    case when h.hide then '블라인드 공제' else g.title end,
    case when h.hide then null else g.cw_id end,
    case when h.hide then '{}'::text[] else g.photos end,
    g.description,
    g.regular_price, g.gb_price, g.min_people, g.max_qty, g.per_user_max,
    g.opens_at, g.closes_at, g.ship_eta, g.blind, g.status,
    case when g.status = 'recruiting' and now() < g.opens_at then 'upcoming'
         when g.status = 'recruiting' then 'deciding'
         when g.status = 'success' and now() < g.closes_at then 'open'
         when g.status = 'success' then 'closed'
         else g.status end,
    coalesce(s.people, 0), coalesce(s.taken, 0), coalesce(s.my_qty, 0),
    coalesce(g.created_by = auth.uid(), false), g.created_at
  from public.group_buys g
  cross join lateral (select g.blind and now() < g.opens_at
                        and not public.is_admin() and g.created_by is distinct from auth.uid() as hide) h
  left join lateral (
    select count(distinct e.user_id) filter (where e.status in ('paid','shipped','done'))::int as people,
           coalesce(sum(e.qty) filter (where e.status in ('pending','paid','shipped','done')), 0)::int as taken,
           coalesce(sum(e.qty) filter (where e.user_id = auth.uid() and e.status in ('pending','paid','shipped','done')), 0)::int as my_qty
    from public.gb_entries e where e.gb_id = g.id) s on true
  where (p_id is null or g.id = p_id)
  order by case when g.status = 'success' and now() < g.closes_at then 0
                when g.status = 'recruiting' then 1 else 2 end, g.opens_at
  limit 200;
end $$;

-- 공제 신청 (선입금): 금액은 서버가 계산, 1인 한도·총수량 확인
create or replace function public.gb_apply(p_gb bigint, p_qty int, p_name text, p_phone text, p_address text,
                                            p_memo text, p_refund text) returns bigint
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g public.group_buys%rowtype; mine int; total int; eid bigint; recent int;
begin
  if uid is null then raise exception 'login required'; end if;
  perform public.gb_tick();
  select * into g from public.group_buys where id = p_gb for update;
  if not found then raise exception 'unavailable'; end if;
  if not ((g.status = 'recruiting' and now() < g.opens_at) or (g.status = 'success' and now() < g.closes_at)) then
    raise exception 'unavailable';
  end if;
  if p_qty is null or p_qty < 1 or p_qty > g.per_user_max then raise exception 'invalid qty'; end if;
  select count(*) into recent from public.gb_entries where user_id = uid and created_at > now() - interval '10 minutes';
  if recent >= 5 then raise exception 'too many orders, try later'; end if;
  select coalesce(sum(qty), 0) into mine from public.gb_entries
  where gb_id = p_gb and user_id = uid and status in ('pending','paid','shipped','done');
  if mine + p_qty > g.per_user_max then raise exception 'per user limit'; end if;
  select coalesce(sum(qty), 0) into total from public.gb_entries
  where gb_id = p_gb and status in ('pending','paid','shipped','done');
  if total + p_qty > g.max_qty then raise exception 'out of stock'; end if;
  if g.status = 'recruiting' and char_length(trim(coalesce(p_refund, ''))) < 8 then
    raise exception 'refund account required';
  end if;
  insert into public.gb_entries (gb_id, user_id, qty, amount, name, phone, address, memo, refund_account)
  values (p_gb, uid, p_qty, g.gb_price * p_qty, trim(p_name), regexp_replace(p_phone, '[^0-9]', '', 'g'),
          trim(p_address), nullif(trim(p_memo), ''), nullif(left(trim(coalesce(p_refund, '')), 80), ''))
  returning id into eid;
  insert into public.follows (user_id, maker_slug, auto) values (uid, g.maker_slug, true)
  on conflict (user_id, maker_slug) do nothing;
  return eid;
end $$;

create or replace function public.gb_cancel_mine(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.gb_entries set status = 'cancelled' where id = p_id and user_id = auth.uid() and status = 'pending';
  if not found then raise exception 'cannot cancel'; end if;
end $$;

-- 공제 상품이 발송되면 My Atlas 에 자동 전시
create or replace function public.gb_entry_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare g public.group_buys%rowtype;
begin
  if new.status in ('shipped','done') and old.status not in ('shipped','done') then
    select * into g from public.group_buys where id = new.gb_id;
    if g.cw_id is not null then
      insert into public.collection (user_id, cw_id, maker_slug, data, source)
      values (new.user_id, g.cw_id, g.maker_slug, jsonb_build_object('n', g.title), 'purchase')
      on conflict (user_id, cw_id) do update set source = 'purchase';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists gb_entries_status on public.gb_entries;
create trigger gb_entries_status after update of status on public.gb_entries
  for each row execute function public.gb_entry_status();

-- ---------- 사이트 설정(입금 계좌, 수수료, 웹 푸시 공개키 등) ----------
create table if not exists public.settings (
  key text primary key check (key ~ '^[a-z_]{1,40}$'),
  value text not null check (char_length(value) <= 500)
);

-- ---------- 알림톡 발송 기록 ----------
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
alter table public.payout_accounts enable row level security;
alter table public.products enable row level security;
alter table public.maker_prices enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.maker_claims enable row level security;
alter table public.custom_requests enable row level security;
alter table public.group_buys enable row level security;
alter table public.gb_entries enable row level security;
alter table public.settings enable row level security;
alter table public.launch_notices enable row level security;

-- 테이블 접근 권한 (최근 Supabase 프로젝트는 자동으로 주지 않음). 실제로 어떤 행을 보고 고칠지는 아래 RLS 정책이 정함.
-- 비로그인(anon): 공개 카탈로그(판매 상품·참고 가격대) 읽기만
revoke all on all tables in schema public from anon;
grant usage on schema public to anon, authenticated, service_role;
grant select on public.products, public.maker_prices to anon;
-- 로그인 사용자: 표 단위로 허용하되 행·열 제한은 RLS 와 가드 트리거가 담당
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
-- 서버 함수(Edge Functions, service_role 키는 서버 비밀값에만)
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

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

-- payout_accounts: 본인 등록·수정, 관리자 조회(정산용)
create policy p_pay_own on public.payout_accounts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy p_pay_adm on public.payout_accounts for select using (public.is_admin());

-- products: 누구나 판매 중 상품 조회. 판매자는 자기 상품, 관리자는 전체 관리. 세부 규칙은 guard_product.
create policy p_prod_sel on public.products for select using (active or seller_id = auth.uid() or public.is_admin());
create policy p_prod_ins on public.products for insert with check (public.is_admin() or (auth.uid() is not null and seller_id = auth.uid()));
create policy p_prod_upd on public.products for update using (public.is_admin() or seller_id = auth.uid())
  with check (public.is_admin() or seller_id = auth.uid());
create policy p_prod_del on public.products for delete using (public.is_admin());
create policy p_mp_sel on public.maker_prices for select using (true);
create policy p_mp_adm on public.maker_prices for all using (public.is_admin()) with check (public.is_admin());

-- orders: 본인 조회(생성은 place_order 함수로만), 관리자 조회·상태 변경
create policy p_ord_sel on public.orders for select using (user_id = auth.uid() or public.is_admin());
create policy p_ord_adm on public.orders for update using (public.is_admin()) with check (public.is_admin());
create policy p_oi_sel on public.order_items for select using (
  exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())));
create policy p_oi_adm on public.order_items for update using (public.is_admin()) with check (public.is_admin());

-- notifications: 본인 것만 조회·삭제 (읽음 처리는 notif_read 함수)
create policy p_ntf_sel on public.notifications for select using (user_id = auth.uid());
create policy p_ntf_del on public.notifications for delete using (user_id = auth.uid());
-- push_subscriptions: 본인 것만 (등록은 push_register 함수)
create policy p_push_sel on public.push_subscriptions for select using (user_id = auth.uid());
create policy p_push_del on public.push_subscriptions for delete using (user_id = auth.uid());

-- maker_claims: 본인 신청·조회, 관리자 조회 (승인은 decide_maker_claim)
create policy p_mc_ins on public.maker_claims for insert with check (user_id = auth.uid());
create policy p_mc_sel on public.maker_claims for select using (user_id = auth.uid() or public.is_admin());

-- custom_requests: 본인 작성·조회, 해당 작가 계정 조회, 관리자 전체
create policy p_cr_ins on public.custom_requests for insert with check (user_id = auth.uid());
create policy p_cr_sel on public.custom_requests for select using (
  user_id = auth.uid() or public.is_admin() or maker_slug = public.my_maker_slug());
create policy p_cr_adm on public.custom_requests for update using (public.is_admin()) with check (public.is_admin());

-- group_buys: 원본은 관리자·등록한 작가만 (공개 조회는 gb_list 함수가 블라인드 처리 후 제공)
create policy p_gb_sel on public.group_buys for select using (public.is_admin() or created_by = auth.uid());
create policy p_gb_ins on public.group_buys for insert with check (public.is_admin() or public.my_maker_slug() = maker_slug);
create policy p_gb_upd on public.group_buys for update using (public.is_admin() or created_by = auth.uid())
  with check (public.is_admin() or created_by = auth.uid());
-- gb_entries: 본인 조회(신청은 gb_apply 함수로만), 관리자 조회·상태 변경(입금 확인·환불·발송)
create policy p_gbe_sel on public.gb_entries for select using (user_id = auth.uid() or public.is_admin());
create policy p_gbe_adm on public.gb_entries for update using (public.is_admin()) with check (public.is_admin());

-- settings: 로그인 사용자 조회(입금 계좌·푸시 공개키), 관리자 수정
create policy p_set_sel on public.settings for select using (auth.uid() is not null);
create policy p_set_adm on public.settings for all using (public.is_admin()) with check (public.is_admin());

-- launch_notices: 관리자만
create policy p_ln_adm on public.launch_notices for all using (public.is_admin()) with check (public.is_admin());

-- 함수 실행 권한 최소화 (PostgreSQL 은 기본으로 PUBLIC 에 실행 권한을 주므로 먼저 회수)
do $$ declare f text; begin
  foreach f in array array[
    'place_order(jsonb, text, text, text, text)', 'cancel_my_order(bigint)', 'notif_read(bigint[])',
    'push_register(text, text, text, text)', 'my_sales()', 'seller_ship(bigint, bigint, text)',
    'buyer_confirm(bigint, bigint)', 'decide_maker_claim(bigint, boolean)', 'maker_request_status(bigint, text)',
    'gb_apply(bigint, integer, text, text, text, text, text)', 'gb_cancel_mine(bigint)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array[
    'handle_new_user()', 'guard_profile()', 'order_to_collection()', 'limit_custom_requests()',
    'notify_listing()', 'guard_maker_claim()', 'notify_group_buy()', 'group_buy_status()', 'gb_entry_status()',
    'claim_push_batch(integer)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.claim_push_batch(integer) to service_role;
grant execute on function public.follow_counts() to anon, authenticated;
grant execute on function public.gb_list(bigint) to anon, authenticated;
grant execute on function public.gb_tick() to anon, authenticated;

-- =====================================================================
-- 판매 사진 저장소 (Supabase Storage). 공개 읽기, 본인 폴더에만 업로드, 1MB·JPEG/WebP 만.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 1048576, array['image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists mk_photo_ins on storage.objects;
drop policy if exists mk_photo_del on storage.objects;
create policy mk_photo_ins on storage.objects for insert to authenticated with check (
  bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f]{12}\.(jpg|webp)$');
create policy mk_photo_del on storage.objects for delete to authenticated using (
  bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- =====================================================================
-- 첫 관리자 지정: 사이트에서 한 번 로그인한 뒤 아래 줄의 이메일을 바꿔 실행
-- update public.profiles set role = 'admin' where email = 'you@example.com';
-- (문자 인증으로 가입했다면) update public.profiles set role = 'admin' where phone = '01012345678';
-- 입금 계좌 설정 예:
-- insert into public.settings values ('bank_account', '은행명 000-0000-0000 예금주') on conflict (key) do update set value = excluded.value;
-- 공제 판정을 5분마다 자동으로 돌리려면 (Database → Extensions 에서 pg_cron 을 켠 뒤):
-- select cron.schedule('mk-gb-tick', '*/5 * * * *', 'select public.gb_tick()');
-- =====================================================================
