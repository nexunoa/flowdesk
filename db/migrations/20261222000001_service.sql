-- お客さまに提供するための仕組み
--
-- * organizations.service_ends_at：利用できる期限（お試し・契約の終わり）。null は期限なし。
--   過ぎたら画面は「ご利用期間が終了しました」になり、管理者は全データの書き出しだけができる（src/lib/auth.ts）
-- * public.admin_reset_member_password()：管理者がメンバーのパスワードを再設定する（パスワードを忘れたとき）
-- * public.change_own_password()：自分のパスワードを変える（今のパスワードの照合はアプリで行ってから呼ぶ）
-- パスワードはアプリで scrypt にしてから渡す。変えたら、その利用者の他の端末のセッションは消す。

alter table public.organizations add column service_ends_at timestamptz;

create or replace function public.admin_reset_member_password(p_user uuid, p_password_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := public.current_org_id();
begin
  if v_org is null or public.current_org_role() is distinct from 'admin' then
    raise exception 'パスワードを再設定できるのは管理者だけです' using errcode = '42501';
  end if;
  if (select o.is_demo from public.organizations o where o.id = v_org) then
    raise exception 'デモ環境ではパスワードを変更できません' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organization_members m where m.organization_id = v_org and m.user_id = p_user) then
    raise exception 'このメンバーは見つかりません' using errcode = 'P0002';
  end if;
  -- 別の組織にも所属している人のパスワードは、この組織の管理者だけでは変えられない
  if exists (select 1 from public.organization_members m where m.user_id = p_user and m.organization_id <> v_org) then
    raise exception 'このメンバーは他の組織にも所属しているため、ここでは再設定できません' using errcode = '42501';
  end if;
  if p_password_hash !~ '^scrypt\$' then
    raise exception 'パスワードの形式が正しくありません' using errcode = '22023';
  end if;
  update app_auth.users set encrypted_password = p_password_hash where id = p_user and not is_anonymous;
  if not found then
    raise exception 'このメンバーのパスワードは変更できません' using errcode = '42501';
  end if;
  delete from app_auth.sessions where user_id = p_user;
end $$;
revoke all on function public.admin_reset_member_password(uuid, text) from public, anon;
grant execute on function public.admin_reset_member_password(uuid, text) to authenticated;

create or replace function public.change_own_password(p_password_hash text, p_keep_session text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'ログインしてください' using errcode = '42501';
  end if;
  if p_password_hash !~ '^scrypt\$' then
    raise exception 'パスワードの形式が正しくありません' using errcode = '22023';
  end if;
  update app_auth.users set encrypted_password = p_password_hash where id = v_user and not is_anonymous;
  if not found then
    raise exception 'デモ環境ではパスワードを変更できません' using errcode = '42501';
  end if;
  -- 今使っている端末のセッションだけ残す
  delete from app_auth.sessions where user_id = v_user and token_hash is distinct from p_keep_session;
end $$;
revoke all on function public.change_own_password(text, text) from public, anon;
grant execute on function public.change_own_password(text, text) to authenticated;
