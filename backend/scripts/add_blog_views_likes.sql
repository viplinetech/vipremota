-- Run once in the Supabase SQL editor.
-- Adds view/like counters to blog_posts, plus two atomic RPC functions so
-- concurrent readers can never race and clobber each other's count (a plain
-- read-then-write from the app would be able to).

alter table public.blog_posts add column if not exists view_count integer not null default 0;
alter table public.blog_posts add column if not exists like_count integer not null default 0;

create or replace function public.increment_blog_view(post_slug text)
returns integer
language plpgsql
as $$
declare
  new_count integer;
begin
  update public.blog_posts
  set view_count = view_count + 1
  where slug = post_slug and status = 'published'
  returning view_count into new_count;
  return new_count;
end;
$$;

create or replace function public.adjust_blog_likes(post_slug text, delta integer)
returns integer
language plpgsql
as $$
declare
  new_count integer;
begin
  update public.blog_posts
  set like_count = greatest(0, like_count + delta)
  where slug = post_slug and status = 'published'
  returning like_count into new_count;
  return new_count;
end;
$$;

grant execute on function public.increment_blog_view(text) to service_role;
grant execute on function public.adjust_blog_likes(text, integer) to service_role;
