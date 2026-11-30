create table if not exists public.streetlife_game_rooms (
  room_code text primary key,
  game_type text not null check (game_type in ('dice','race')),
  host_telegram_id text not null,
  status text not null default 'waiting' check (status in ('waiting','playing','finished','closed')),
  room_mode text,
  room_state jsonb not null default '{}'::jsonb,
  max_players integer not null default 4 check (max_players between 2 and 8),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes')
);
create index if not exists streetlife_game_rooms_open_idx on public.streetlife_game_rooms (game_type, status, created_at desc) where status in ('waiting','playing');
create table if not exists public.streetlife_game_room_players (
  room_code text not null references public.streetlife_game_rooms(room_code) on delete cascade,
  telegram_id text not null,
  player_name text not null,
  avatar text not null default '🎮',
  car_skin jsonb,
  ready boolean not null default false,
  is_host boolean not null default false,
  is_bot boolean not null default false,
  player_state jsonb not null default '{}'::jsonb,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (room_code, telegram_id)
);
create index if not exists streetlife_game_room_players_presence_idx on public.streetlife_game_room_players (room_code, last_seen_at desc);
create table if not exists public.streetlife_game_room_events (
  id bigint generated always as identity primary key,
  room_code text not null references public.streetlife_game_rooms(room_code) on delete cascade,
  telegram_id text not null,
  event_type text not null check (event_type in ('chat','reaction','game_update')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists streetlife_game_room_events_recent_idx on public.streetlife_game_room_events (room_code, id desc);
alter table public.streetlife_game_rooms enable row level security;
alter table public.streetlife_game_room_players enable row level security;
alter table public.streetlife_game_room_events enable row level security;
revoke all on public.streetlife_game_rooms from anon, authenticated;
revoke all on public.streetlife_game_room_players from anon, authenticated;
revoke all on public.streetlife_game_room_events from anon, authenticated;
