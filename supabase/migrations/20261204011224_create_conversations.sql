-- 会話履歴（docs/DATA_MODEL.md）。
-- アクセスはサーバー（Route Handler / Server Component）が secret key で行う。
-- RLS は有効にしてポリシーを作らない＝ anon / authenticated（ブラウザ）からは読み書きできない。

create table public.conversations (
  id uuid primary key,
  title text not null check (char_length(title) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.conversations is '会話（スレッド）。いまは全員共通。ユーザーごとに分けるときは user_id 列と RLS ポリシーを足す';
comment on column public.conversations.id is 'クライアントの URL（/c/[id]）で使う ID。新しい会話の画面を開いたときにサーバーが採番する';
comment on column public.conversations.title is '一覧に出す名前。最初の質問の先頭';
comment on column public.conversations.updated_at is '最後に発言が増えた時刻。一覧の並び順に使う（messages のトリガーで更新）';

create table public.messages (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  id text not null,
  role text not null check (role in ('user', 'assistant')),
  parts jsonb not null,
  created_at timestamptz not null default now(),
  -- id はクライアントが採番することもあるので、会話をまたいで一意とは限らない。会話の中で一意にする
  primary key (conversation_id, id)
);

comment on table public.messages is '会話の発言。ai-sdk の UIMessage の形（id・role・parts）のまま保存する';
comment on column public.messages.id is 'UIMessage の id（ユーザーの発言はクライアント、ボットの返事はサーバーが採番）。会話の中で一意';
comment on column public.messages.parts is 'UIMessage の parts（いまは text だけ）';

create index messages_conversation_id_created_at_idx
  on public.messages (conversation_id, created_at);
create index conversations_updated_at_idx
  on public.conversations (updated_at desc);

-- 発言が増えたら会話の updated_at を進める（一覧を新しい順に並べるため）
create function public.touch_conversation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.conversations
    set updated_at = now()
    where id = new.conversation_id;
  return new;
end;
$$;

create trigger messages_touch_conversation
  after insert on public.messages
  for each row execute function public.touch_conversation();

-- 発言を 1 件保存する。会話が無ければ（最初の発言なら）p_title で作る。
-- 会話と発言を 1 つのトランザクションで書く（発言の無い会話を一覧に残さない）。同じ発言は二重に保存しない
create function public.save_message(
  p_conversation_id uuid,
  p_title text,
  p_id text,
  p_role text,
  p_parts jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into public.conversations (id, title)
    values (p_conversation_id, p_title)
    on conflict (id) do nothing;
  insert into public.messages (conversation_id, id, role, parts)
    values (p_conversation_id, p_id, p_role, p_parts)
    on conflict (conversation_id, id) do nothing;
end;
$$;

alter table public.conversations enable row level security;
alter table public.messages enable row level security;

-- Data API でテーブルを自動公開しない設定のプロジェクトでも、サーバー（service_role）からは使えるようにする
grant select, insert, update, delete on public.conversations to service_role;
grant select, insert, update, delete on public.messages to service_role;
revoke all on public.conversations from anon, authenticated;
revoke all on public.messages from anon, authenticated;
revoke execute on function public.save_message(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_message(uuid, text, text, text, jsonb) to service_role;
