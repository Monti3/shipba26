-- Las funciones de trigger no tienen que poder llamarse por /rest/v1/rpc (advisor 0028/0029).
-- Los triggers siguen funcionando: los ejecuta Postgres, no el rol que llama.
revoke all on function public.crear_perfil() from public, anon, authenticated;
revoke all on function public.marcar_speaker() from public, anon, authenticated;
