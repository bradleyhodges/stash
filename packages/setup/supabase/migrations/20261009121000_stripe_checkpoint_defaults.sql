-- Omit the terminal cursor in typed RPC calls; SQL NULL remains the completed-cycle marker.
create or replace function public.stripe_checkpoint(p_connection uuid,p_lease uuid,p_transactions jsonb,p_cursor text default null,p_complete boolean default false) returns void language plpgsql security invoker set search_path='' as $$ begin
 if p_complete is null or length(p_cursor)>128 or p_complete and p_cursor is not null or not p_complete and (p_cursor is null or length(p_cursor)=0) then raise exception using errcode='P0001',message='Stripe cache batch is invalid'; end if;
 perform public.stripe_cache_rows(p_connection,p_lease,p_transactions,false);
 update public.stripe_connection set sync_cursor=case when p_complete then null else p_cursor end,sync_from=case when p_complete then greatest(0,sync_until-604800) else sync_from end,sync_until=case when p_complete then null else sync_until end,next_sync_at=case when p_complete then now()+interval '1 hour' else now() end,lease_until=now()+interval '2 minutes',last_success_at=case when p_complete then now() else last_success_at end,last_error_code=null,failure_count=0 where id=p_connection and lease_token=p_lease;
end $$;
