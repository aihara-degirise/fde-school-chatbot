-- プラン（無料・有料）と、1 日の質問回数の制限（docs/DATA_MODEL.md、ADR-0009）。
-- アクセスは今までどおりサーバーが secret key で行う。RLS は有効にし、ポリシーは作らない。

-- Stripe の顧客と契約。行が無い・契約が有効でない人は無料プラン。
-- 契約の状態は Stripe の Webhook でだけ書き換える（決済後に戻ってくる URL では書かない）
create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique,
  stripe_subscription_id text unique,
  status text,
  price_id text,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

comment on table public.subscriptions is 'ユーザーと Stripe の顧客・契約の対応。status が active か trialing なら有料プラン';

alter table public.subscriptions enable row level security;
grant select, insert, update, delete on public.subscriptions to service_role;
revoke all on public.subscriptions from anon, authenticated;

-- 1 日（日本時間）ごとの質問の回数
create table public.daily_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_date date not null,
  question_count integer not null default 0 check (question_count >= 0),
  primary key (user_id, usage_date)
);

comment on table public.daily_usage is '日本時間の日付ごとの質問の回数。consume_question でだけ増やす';

alter table public.daily_usage enable row level security;
grant select, insert, update, delete on public.daily_usage to service_role;
revoke all on public.daily_usage from anon, authenticated;

-- 今日（日本時間）の日付。回数の区切りを 1 か所で決める
create function public.usage_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Tokyo')::date;
$$;

-- 質問を 1 回分使う。上限（p_limit）に達していれば増やさずに allowed = false を返す。
-- 確認と加算を 1 つの文で行うので、同時に送られても上限を超えない
create function public.consume_question(p_user_id uuid, p_limit integer)
returns table (allowed boolean, used integer)
language plpgsql
set search_path = ''
as $$
declare
  v_today date := public.usage_today();
  v_count integer;
begin
  if p_limit < 1 then
    return query select false, 0;
    return;
  end if;

  insert into public.daily_usage (user_id, usage_date, question_count)
    values (p_user_id, v_today, 1)
    on conflict (user_id, usage_date) do update
      set question_count = public.daily_usage.question_count + 1
      where public.daily_usage.question_count < p_limit
    returning question_count into v_count;

  if v_count is null then
    -- 上限に達していて増やさなかった
    select question_count into v_count
      from public.daily_usage
      where user_id = p_user_id and usage_date = v_today;
    return query select false, coalesce(v_count, 0);
  else
    return query select true, v_count;
  end if;
end;
$$;

-- 今日（日本時間）使った回数
create function public.get_question_usage(p_user_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select question_count from public.daily_usage
      where user_id = p_user_id and usage_date = public.usage_today()),
    0
  );
$$;

revoke execute on function public.usage_today() from public, anon, authenticated;
revoke execute on function public.consume_question(uuid, integer) from public, anon, authenticated;
revoke execute on function public.get_question_usage(uuid) from public, anon, authenticated;
grant execute on function public.usage_today() to service_role;
grant execute on function public.consume_question(uuid, integer) to service_role;
grant execute on function public.get_question_usage(uuid) to service_role;
