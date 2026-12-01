-- Run once in Supabase > SQL Editor. Then change the admin password at the bottom.
create extension if not exists pgcrypto;
create table settings(id int primary key default 1 check(id=1), enabled boolean not null default true, admin_pw text not null);
create table prizes(id text primary key, name text not null, qty int not null, weight int not null);
create table players(id uuid primary key default gen_random_uuid(), token uuid not null default gen_random_uuid(),
  name text not null, phone text not null unique, facebook text not null, plays int not null default 0, created_at timestamptz default now());
create table wins(id bigserial primary key, player_id uuid references players, prize_id text references prizes,
  code text unique not null, redeemed boolean default false, redeemed_at timestamptz, created_at timestamptz default now());
-- RLS on, no policies: browsers cannot read tables directly, only call the functions below
alter table settings enable row level security; alter table prizes enable row level security;
alter table players enable row level security; alter table wins enable row level security;
insert into prizes values ('full','Free So Natural Full Cream Milk',4,25),('skim','Free So Natural Skim Milk',3,20),
 ('a2','Free Australia''s Own A2 Protein Milk',3,18),('gift','Family Milk Gift Pack',2,10),('tote','So Natural Tote Bag',2,10),
 ('tumbler','So Natural Tumbler',2,7),('voucher','Shopping Voucher',1,5),('mystery','Mystery Gift',2,4),('golden','Golden Hong Pao ($50)',1,1);
insert into settings(admin_pw) values ('CHANGE_ME_NOW');

create function public_state() returns json language sql security definer set search_path=public as $$
  select json_build_object('pool',(select coalesce(sum(qty),0) from prizes),'enabled',(select enabled from settings)) $$;

create function register(p_name text, p_phone text, p_fb text) returns json language plpgsql security definer set search_path=public as $$
declare ph text := regexp_replace(coalesce(p_phone,''),'\D','','g'); t uuid;
begin
  if length(trim(coalesce(p_name,''))) < 2 then raise exception 'Please enter your name'; end if;
  if length(ph) not between 8 and 15 then raise exception 'Please enter a valid phone number'; end if;
  if coalesce(p_fb,'') !~* '^https?://(www\.|m\.|web\.)?(facebook\.com|fb\.com|fb\.me)/.+' then raise exception 'Please enter a valid Facebook link'; end if;
  insert into players(name,phone,facebook) values (trim(p_name),ph,trim(p_fb)) on conflict (phone) do nothing;
  select token into t from players where phone = ph;  -- same phone = same player, plays are never reset
  return json_build_object('token',t);
end $$;

create function state(p_token uuid) returns json language sql security definer set search_path=public as $$
  select json_build_object('plays_left',3-plays,'pool',(select coalesce(sum(qty),0) from prizes),'enabled',(select enabled from settings))
  from players where token = p_token $$;

-- The draw: 30% win, weighted prize pick, stock and play count updated atomically
create function play(p_token uuid) returns json language plpgsql security definer set search_path=public as $$
declare pl players; tot int; r numeric; pz prizes; c text; won text;
begin
  lock table prizes in share row exclusive mode;
  select * into pl from players where token = p_token for update;
  if not found then raise exception 'Please register first'; end if;
  if not (select enabled from settings) then raise exception 'The game is paused'; end if;
  if pl.plays >= 3 then raise exception 'You have used all 3 chances'; end if;
  update players set plays = plays + 1 where id = pl.id;
  select coalesce(sum(qty),0) into tot from prizes;
  if tot > 0 and random() < 0.3 then
    select sum(weight) into tot from prizes where qty > 0; r := random() * tot;
    for pz in select * from prizes where qty > 0 order by id loop r := r - pz.weight; exit when r < 0; end loop;
    update prizes set qty = qty - 1 where id = pz.id;
    c := 'HP-' || upper(substr(md5(random()::text || clock_timestamp()::text),1,6));
    insert into wins(player_id,prize_id,code) values (pl.id,pz.id,c); won := pz.id;
  end if;
  return json_build_object('prize',won,'code',c,'plays_left',2-pl.plays,'pool',(select coalesce(sum(qty),0) from prizes));
end $$;

-- Admin functions (password checked on every call)
create function chk(p_pw text) returns void language plpgsql security definer set search_path=public as $$
begin if p_pw is distinct from (select admin_pw from settings) then raise exception 'Wrong password'; end if; end $$;
create function admin_wins(p_pw text) returns json language plpgsql security definer set search_path=public as $$
begin perform chk(p_pw);
  return json_build_object(
   'wins',(select coalesce(json_agg(x order by x.created_at desc),'[]'::json) from (select w.code,pz.name as prize,w.redeemed,w.created_at,p.name,p.phone,p.facebook
      from wins w join players p on p.id=w.player_id join prizes pz on pz.id=w.prize_id) x),
   'prizes',(select json_agg(q order by q.id) from prizes q),'enabled',(select enabled from settings),
   'players',(select count(*) from players),'plays',(select coalesce(sum(plays),0) from players));
end $$;
create function admin_redeem(p_pw text, p_code text) returns void language plpgsql security definer set search_path=public as $$
begin perform chk(p_pw); update wins set redeemed=true, redeemed_at=now() where code=upper(trim(p_code)); end $$;
create function admin_set(p_pw text, p_qty jsonb, p_enabled boolean) returns void language plpgsql security definer set search_path=public as $$
begin perform chk(p_pw); update prizes set qty = coalesce((p_qty->>id)::int, qty); update settings set enabled = p_enabled; end $$;
create function admin_reset_plays(p_pw text) returns void language plpgsql security definer set search_path=public as $$
begin perform chk(p_pw); update players set plays = 0; end $$;
-- Change the password: update settings set admin_pw = 'a-long-random-password';
