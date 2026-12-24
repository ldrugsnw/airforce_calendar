-- Bind each completed leave registration attempt to its ordered JSON payload.
-- Existing RPC callers keep their original request record format.
alter table public.mutation_requests
  add column request_payload_hash bytea,
  add column failure_code text;

create or replace function public.api_mutate_app(
  p_request_id uuid,
  p_operation text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  target_id uuid;
  expected_revision integer;
  current_revision integer;
  grant_id uuid;
  previous_request public.mutation_requests%rowtype;
  payload_hash bytea;
  failure_code text;
  allocation jsonb;
  registration_start date;
  registration_end date;
  next_start date;
  segment_end date;
  segment_days integer;
begin
  perform public.app_assert_active(uid);
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));

  if p_operation = 'leaveUsage/register' and p_request_id is null then
    raise exception 'INVALID_LEAVE_REGISTRATION';
  end if;

  select * into previous_request from public.mutation_requests
  where user_id = uid and request_id = p_request_id;
  if p_operation = 'leaveUsage/register' then
    payload_hash := sha256(convert_to(coalesce(p_payload, 'null'::jsonb)::text, 'UTF8'));
  end if;
  if previous_request.request_id is not null then
    if (p_operation = 'leaveUsage/register' or previous_request.request_payload_hash is not null)
      and (previous_request.operation is distinct from p_operation
        or previous_request.request_payload_hash is distinct from payload_hash) then
      raise exception 'REQUEST_ID_REUSED';
    end if;
    if previous_request.failure_code is not null then
      return jsonb_build_object('ok', false, 'code', previous_request.failure_code);
    end if;
    return jsonb_build_object('ok', true, 'snapshot', public.app_snapshot(uid));
  end if;

  if p_operation = 'leaveUsage/register' then
    -- This subtransaction rolls back all usage rows on a validation failure.
    -- Record the resulting failure outside it so a request ID stays bound to its payload.
    begin
      if jsonb_typeof(p_payload->'allocations') is distinct from 'array'
        or coalesce(p_payload->>'startDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or coalesce(p_payload->>'endDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        or not pg_input_is_valid(p_payload->>'startDate', 'date')
        or not pg_input_is_valid(p_payload->>'endDate', 'date') then
        raise exception 'INVALID_LEAVE_REGISTRATION';
      end if;
      registration_start := (p_payload->>'startDate')::date;
      registration_end := (p_payload->>'endDate')::date;
      if registration_start < date '2000-01-01' or registration_end > date '2999-12-31'
        or registration_end < registration_start
        or jsonb_array_length(p_payload->'allocations') not between 1 and (registration_end - registration_start + 1) then
        raise exception 'INVALID_LEAVE_REGISTRATION';
      end if;

      next_start := registration_start;
      for allocation in select value from jsonb_array_elements(p_payload->'allocations') loop
        if jsonb_typeof(allocation->'days') is distinct from 'number'
          or (allocation->>'days') !~ '^[1-9][0-9]{0,5}$'
          or not coalesce(pg_input_is_valid(allocation->>'id', 'uuid'), false)
          or not coalesce(pg_input_is_valid(allocation->>'leaveGrantId', 'uuid'), false) then
          raise exception 'INVALID_LEAVE_REGISTRATION';
        end if;
        segment_days := (allocation->>'days')::integer;
        if segment_days > registration_end - next_start + 1 then
          raise exception 'INVALID_LEAVE_REGISTRATION';
        end if;
        segment_end := next_start + (segment_days - 1);
        grant_id := (allocation->>'leaveGrantId')::uuid;
        if not exists (select 1 from public.leave_grants where id = grant_id and user_id = uid) then
          raise exception 'LEAVE_GRANT_NOT_FOUND';
        end if;
        insert into public.leave_usages(id, user_id, leave_grant_id, start_date, end_date)
        values ((allocation->>'id')::uuid, uid, grant_id, next_start, segment_end);
        next_start := segment_end + 1;
      end loop;
      if next_start <> registration_end + 1 then
        raise exception 'INVALID_LEAVE_REGISTRATION';
      end if;
      perform public.app_validate_state(uid);
    exception
      when raise_exception then failure_code := sqlerrm;
      when unique_violation then failure_code := 'INVALID_LEAVE_REGISTRATION';
    end;

    insert into public.mutation_requests(user_id, request_id, operation, request_payload_hash, failure_code)
    values (uid, p_request_id, p_operation, payload_hash, failure_code);
    if failure_code is not null then
      return jsonb_build_object('ok', false, 'code', failure_code);
    end if;
    return jsonb_build_object('ok', true, 'snapshot', public.app_snapshot(uid));
  end if;

  target_id := (p_payload->>'id')::uuid;
  expected_revision := nullif(p_payload->>'expectedRevision', '')::integer;

  if p_operation = 'leaveGrant/create' then
    insert into public.leave_grants(
      id, user_id, type, days, acquired_date, reason, memo
    ) values (
      target_id, uid, p_payload->>'type', (p_payload->>'days')::integer,
      (p_payload->>'acquiredDate')::date, coalesce(p_payload->>'reason', ''),
      coalesce(p_payload->>'memo', '')
    );
  elsif p_operation = 'leaveGrant/update' then
    select revision into current_revision from public.leave_grants
      where id = target_id and user_id = uid for update;
    if current_revision is null then raise exception 'NOT_FOUND'; end if;
    if current_revision <> expected_revision then raise exception 'REVISION_CONFLICT'; end if;
    update public.leave_grants set
      type = p_payload->>'type', days = (p_payload->>'days')::integer,
      acquired_date = (p_payload->>'acquiredDate')::date,
      reason = coalesce(p_payload->>'reason', ''), memo = coalesce(p_payload->>'memo', ''),
      revision = revision + 1, updated_at = now()
    where id = target_id and user_id = uid;
  elsif p_operation = 'leaveGrant/delete' then
    select revision into current_revision from public.leave_grants
      where id = target_id and user_id = uid for update;
    if current_revision is null then raise exception 'NOT_FOUND'; end if;
    if current_revision <> expected_revision then raise exception 'REVISION_CONFLICT'; end if;
    if exists (select 1 from public.leave_usages where user_id = uid and leave_grant_id = target_id and not canceled)
      then raise exception 'ACTIVE_USAGE_EXISTS'; end if;
    delete from public.leave_grants where id = target_id and user_id = uid;
  elsif p_operation in ('leaveUsage/create', 'leaveUsage/update') then
    grant_id := (p_payload->>'leaveGrantId')::uuid;
    if not exists (select 1 from public.leave_grants where id = grant_id and user_id = uid)
      then raise exception 'LEAVE_GRANT_NOT_FOUND'; end if;
    if p_operation = 'leaveUsage/create' then
      insert into public.leave_usages(
        id, user_id, leave_grant_id, start_date, end_date
      ) values (
        target_id, uid, grant_id, (p_payload->>'startDate')::date, (p_payload->>'endDate')::date
      );
    else
      select revision into current_revision from public.leave_usages
        where id = target_id and user_id = uid and not canceled for update;
      if current_revision is null then raise exception 'NOT_FOUND'; end if;
      if current_revision <> expected_revision then raise exception 'REVISION_CONFLICT'; end if;
      update public.leave_usages set
        leave_grant_id = grant_id, start_date = (p_payload->>'startDate')::date,
        end_date = (p_payload->>'endDate')::date,
        revision = revision + 1, updated_at = now()
      where id = target_id and user_id = uid;
    end if;
  elsif p_operation = 'leaveUsage/cancel' then
    select revision into current_revision from public.leave_usages
      where id = target_id and user_id = uid and not canceled for update;
    if current_revision is null then raise exception 'NOT_FOUND'; end if;
    if current_revision <> expected_revision then raise exception 'REVISION_CONFLICT'; end if;
    update public.leave_usages set canceled = true, canceled_at = now(),
      revision = revision + 1, updated_at = now()
    where id = target_id and user_id = uid;
  elsif p_operation in ('outing/create', 'outing/update') then
    if p_operation = 'outing/create' then
      insert into public.outings(id, user_id, date, reason)
      values (target_id, uid, (p_payload->>'date')::date, trim(p_payload->>'reason'));
    else
      select revision into current_revision from public.outings
        where id = target_id and user_id = uid and not canceled for update;
      if current_revision is null then raise exception 'NOT_FOUND'; end if;
      if current_revision <> expected_revision then raise exception 'REVISION_CONFLICT'; end if;
      update public.outings set date = (p_payload->>'date')::date,
        reason = trim(p_payload->>'reason'), revision = revision + 1, updated_at = now()
      where id = target_id and user_id = uid;
    end if;
  elsif p_operation = 'outing/cancel' then
    select revision into current_revision from public.outings
      where id = target_id and user_id = uid and not canceled for update;
    if current_revision is null then raise exception 'NOT_FOUND'; end if;
    if current_revision <> expected_revision then raise exception 'REVISION_CONFLICT'; end if;
    update public.outings set canceled = true, canceled_at = now(),
      revision = revision + 1, updated_at = now()
    where id = target_id and user_id = uid;
  else
    raise exception 'UNKNOWN_OPERATION';
  end if;

  perform public.app_validate_state(uid);
  insert into public.mutation_requests(user_id, request_id, operation)
  values (uid, p_request_id, p_operation);
  return jsonb_build_object('ok', true, 'snapshot', public.app_snapshot(uid));
exception
  when others then
    return jsonb_build_object('ok', false, 'code', sqlerrm);
end;
$$;
