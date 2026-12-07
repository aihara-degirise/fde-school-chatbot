-- 会話をユーザーごとに分ける（docs/DATA_MODEL.md、ADR-0008）。
-- アクセスは今までどおりサーバーが secret key で行い、サーバーが user_id で絞り込む。
-- ログインを入れる前の会話は user_id が null のまま残る（誰の一覧にも出ず、誰も開けない）。

alter table public.conversations
  add column user_id uuid references auth.users (id) on delete cascade;

comment on column public.conversations.user_id is '会話の持ち主（Supabase Auth のユーザー）。null はログインを入れる前の会話で、誰にも見せない';
comment on table public.conversations is '会話（スレッド）。持ち主（user_id）だけが読み書きできる。絞り込みはサーバーで行う';

-- 一覧は「自分の会話を新しい順」に読む
drop index public.conversations_updated_at_idx;
create index conversations_user_id_updated_at_idx
  on public.conversations (user_id, updated_at desc);

-- save_message に持ち主を足す。引数が変わるので作り直す
drop function public.save_message(uuid, text, text, text, jsonb);

-- 発言を 1 件保存する。会話が無ければ（最初の発言なら）p_user_id の会話として p_title で作る。
-- 会話がすでに別の人のもの（またはログイン前の持ち主のいない会話）なら、何も書かずに例外を出す。
-- 会話と発言を 1 つのトランザクションで書く。同じ発言は二重に保存しない
create function public.save_message(
  p_conversation_id uuid,
  p_user_id uuid,
  p_title text,
  p_id text,
  p_role text,
  p_parts jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  insert into public.conversations (id, user_id, title)
    values (p_conversation_id, p_user_id, p_title)
    on conflict (id) do nothing;

  select user_id into v_owner
    from public.conversations
    where id = p_conversation_id;
  if v_owner is distinct from p_user_id then
    raise exception 'conversation % is not owned by the user', p_conversation_id
      using errcode = '42501';
  end if;

  insert into public.messages (conversation_id, id, role, parts)
    values (p_conversation_id, p_id, p_role, p_parts)
    on conflict (conversation_id, id) do nothing;
end;
$$;

revoke execute on function public.save_message(uuid, uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_message(uuid, uuid, text, text, text, jsonb) to service_role;
