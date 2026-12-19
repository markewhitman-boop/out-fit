-- 003_outfit_expose_schema.sql
-- Safely append 'outfit' to PostgREST exposed schemas without removing any existing app schemas

do $$
declare
  current_schemas text;
  updated_schemas text;
begin
  select substring(cfg from '^pgrst\.db_schemas=(.*)$')
    into current_schemas
  from pg_roles, unnest(rolconfig) as cfg
  where rolname = 'authenticator'
    and cfg like 'pgrst.db_schemas=%'
  limit 1;

  if current_schemas is null or trim(current_schemas) = '' then
    updated_schemas := 'public, graphql_public, inventory, my_places, home_mgt, outfit';
  elsif position('outfit' in current_schemas) = 0 then
    updated_schemas := current_schemas || ', outfit';
  else
    updated_schemas := current_schemas;
  end if;

  execute format('alter role authenticator set pgrst.db_schemas = %L', updated_schemas);
end $$;

notify pgrst, 'reload config';
