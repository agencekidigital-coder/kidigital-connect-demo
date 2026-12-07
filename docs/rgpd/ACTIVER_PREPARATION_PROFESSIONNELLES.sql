-- Prepared only. Run after explicit approval and the professional-preparation migration.
-- Activate legal preparation; keep all public rights, booking gates and erasure off.
begin;
do $$begin
 perform 1 from naitea_privacy_private.settings where singleton for update;
 if not exists(select 1 from naitea_privacy_private.settings where singleton and not enabled and not destructive_enabled and not purges_enabled and not medical_processing_enabled) then raise exception 'PRIVACY_PREPARATION_STATE_CHANGED';end if;
 if exists(select 1 from (values
 ('cgu_pro','72b4f524616abb663c4646228e0b7d064c177394ffd7189d43ad2308cc5af82a'),
 ('cgu_famille','b9a7f16c2730d284b71b68df59da2806d6d9aefd7573e7d94cca10e36cd23051'),
 ('dpa','409e4a0a201c3b1017b2838672e5b8b3c8e9dd97d9e23a56f4622e12339c0718'),
 ('privacy','0d1d820956163946da2acd42fd05abdb3197c3e7785f2f2a3ee983a213ee518b'),
 ('cookies','85fdf4372e85fccc6aeccfd68e165670786168e6648941bafba6fba0579f1f1d'),
 ('mentions_legales','e07b34ea887650fb6453bf0302ada7acff992df0d590435005f171c5b802fd09')
 ) expected(kind,hash) where not exists(select 1 from naitea_privacy_private.documents d join naitea_access_private.founders f on f.user_id=d.published_by and f.revoked_at is null where d.kind=expected.kind and d.content_hash=expected.hash and d.version='2026-12-07-candidate1' and d.published_at is not null and length(d.review_reference)>=12 and not exists(select 1 from naitea_privacy_private.documents newer where newer.kind=d.kind and newer.published_at>d.published_at))) then raise exception 'PRIVACY_REVIEW_REQUIRED';end if;
 update naitea_privacy_private.settings set professional_preparation_enabled=true,updated_at=now() where singleton;
end$$;
commit;
