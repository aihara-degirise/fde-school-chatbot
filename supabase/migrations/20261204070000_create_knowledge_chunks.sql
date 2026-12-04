-- 社内資料の検索（素朴な RAG）用のチャンク（docs/DATA_MODEL.md、ADR-0005）。
-- 正は knowledge/ の Markdown。このテーブルは `pnpm rag:ingest` で丸ごと作り直す写し。
-- アクセスはサーバーが secret key で行う。RLS は有効にしてポリシーを作らない。

create extension if not exists vector with schema extensions;

create table public.knowledge_chunks (
  id text primary key,
  doc_id text not null,
  doc_title text not null,
  anchor text not null,
  heading text not null,
  content text not null,
  effective_date date,
  embedding extensions.vector(1536) not null,
  updated_at timestamptz not null default now()
);

comment on table public.knowledge_chunks is '社内資料（knowledge/）を見出し（条・FAQ項目）ごとに分けたもの。pnpm rag:ingest で作り直す';
comment on column public.knowledge_chunks.id is '<文書ID>#<番号>（例：REG-FIN-001#5、FAQ-001#IT-01）。評価用の質問集の sources と同じ形';
comment on column public.knowledge_chunks.content is '埋め込みに使った文（文書名・章・見出し + 本文）';
comment on column public.knowledge_chunks.embedding is 'Gemini Embedding 2（gemini-embedding-2）の 1536 次元のベクトル';

-- 件数が少ない（約 60 件）ので、ベクトルの索引は作らず全件を比べる。増えたら HNSW の索引を足す

-- 質問のベクトルに近い順（コサイン類似度の高い順）に match_count 件返す
create function public.match_knowledge_chunks(
  query_embedding extensions.vector(1536),
  match_count integer
)
returns table (
  id text,
  doc_id text,
  doc_title text,
  anchor text,
  heading text,
  content text,
  effective_date date,
  similarity double precision
)
language sql
stable
set search_path = ''
as $$
  select
    c.id,
    c.doc_id,
    c.doc_title,
    c.anchor,
    c.heading,
    c.content,
    c.effective_date,
    1 - (c.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.knowledge_chunks c
  order by c.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 1), 20);
$$;

-- チャンクを丸ごと入れ替える（1 つのトランザクションで。途中で失敗しても前の状態が残る）。
-- p_chunks は [{ id, doc_id, doc_title, anchor, heading, content, effective_date, embedding: number[] }]
create function public.replace_knowledge_chunks(p_chunks jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  inserted integer;
begin
  delete from public.knowledge_chunks where true;
  insert into public.knowledge_chunks
    (id, doc_id, doc_title, anchor, heading, content, effective_date, embedding)
  select
    c->>'id',
    c->>'doc_id',
    c->>'doc_title',
    c->>'anchor',
    c->>'heading',
    c->>'content',
    (c->>'effective_date')::date,
    (c->>'embedding')::extensions.vector(1536)
  from jsonb_array_elements(p_chunks) as c;
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;

alter table public.knowledge_chunks enable row level security;

grant select, insert, update, delete on public.knowledge_chunks to service_role;
revoke all on public.knowledge_chunks from anon, authenticated;
revoke execute on function public.match_knowledge_chunks(extensions.vector, integer) from public, anon, authenticated;
grant execute on function public.match_knowledge_chunks(extensions.vector, integer) to service_role;
revoke execute on function public.replace_knowledge_chunks(jsonb) from public, anon, authenticated;
grant execute on function public.replace_knowledge_chunks(jsonb) to service_role;
