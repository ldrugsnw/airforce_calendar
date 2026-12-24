begin;
create extension if not exists pgtap;
select plan(32);

insert into auth.users(id, email) values
  ('91000000-0000-4000-8000-000000000001', 'revision-owner@example.com'),
  ('91000000-0000-4000-8000-000000000002', 'revision-other@example.com');

insert into public.leave_grants(id, user_id, type, days, revision) values
  ('92000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', 'annual', 10, 2),
  ('92000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000001', 'annual', 5, 2),
  ('92000000-0000-4000-8000-000000000003', '91000000-0000-4000-8000-000000000002', 'annual', 5, 2);

insert into public.leave_usages(id, user_id, leave_grant_id, start_date, end_date, revision) values
  ('93000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001',
   '92000000-0000-4000-8000-000000000001', '2027-01-03', '2027-01-03', 2),
  ('93000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000001',
   '92000000-0000-4000-8000-000000000001', '2027-01-05', '2027-01-05', 2);

insert into public.outings(id, user_id, date, reason, revision) values
  ('94000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', '2027-01-07', 'original', 2),
  ('94000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000001', '2027-01-09', 'original', 2);

create temporary table revision_cases(operation text, payload jsonb);
insert into revision_cases values
  ('leaveGrant/update', '{"id":"92000000-0000-4000-8000-000000000001","type":"annual","days":8}'),
  ('leaveGrant/delete', '{"id":"92000000-0000-4000-8000-000000000002"}'),
  ('leaveUsage/update', '{"id":"93000000-0000-4000-8000-000000000001","leaveGrantId":"92000000-0000-4000-8000-000000000001","startDate":"2027-01-04","endDate":"2027-01-04"}'),
  ('leaveUsage/cancel', '{"id":"93000000-0000-4000-8000-000000000002"}'),
  ('outing/update', '{"id":"94000000-0000-4000-8000-000000000001","date":"2027-01-08","reason":"updated"}'),
  ('outing/cancel', '{"id":"94000000-0000-4000-8000-000000000002"}');
grant select on revision_cases to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"91000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  public.api_mutate_app(gen_random_uuid(), operation, payload || revision_input)->>'code',
  'REVISION_CONFLICT',
  operation || ' rejects ' || input_name || ' revision'
)
from revision_cases
cross join (values
  ('missing', '{}'::jsonb),
  ('null', '{"expectedRevision":null}'::jsonb),
  ('stale', '{"expectedRevision":1}'::jsonb)
) as invalid_inputs(input_name, revision_input)
order by operation, input_name;

select is(
  public.api_mutate_app(gen_random_uuid(), operation, payload || '{"expectedRevision":2}')->>'ok',
  'true',
  operation || ' accepts the current revision'
)
from revision_cases
order by operation;

select is((select days from public.leave_grants where id = '92000000-0000-4000-8000-000000000001'), 8, 'grant update persists');
select is((select count(*) from public.leave_grants where id = '92000000-0000-4000-8000-000000000002'), 0::bigint, 'grant deletion persists');
select is((select start_date from public.leave_usages where id = '93000000-0000-4000-8000-000000000001'), date '2027-01-04', 'usage update persists');
select ok((select canceled from public.leave_usages where id = '93000000-0000-4000-8000-000000000002'), 'usage cancellation persists');
select is((select reason from public.outings where id = '94000000-0000-4000-8000-000000000001'), 'updated', 'outing update persists');
select ok((select canceled from public.outings where id = '94000000-0000-4000-8000-000000000002'), 'outing cancellation persists');

set local request.jwt.claims = '{"sub":"91000000-0000-4000-8000-000000000002","role":"authenticated"}';

select is(
  public.api_mutate_app(gen_random_uuid(), 'leaveUsage/update',
    '{"id":"93000000-0000-4000-8000-000000000001","leaveGrantId":"92000000-0000-4000-8000-000000000003","startDate":"2027-01-04","endDate":"2027-01-04","expectedRevision":3}')->>'code',
  'NOT_FOUND',
  'another account cannot update a usage with its current revision'
);
select is(
  public.api_mutate_app(gen_random_uuid(), 'leaveUsage/cancel',
    '{"id":"93000000-0000-4000-8000-000000000001"}')->>'code',
  'NOT_FOUND',
  'another account receives the same ownership error with a missing revision'
);

select * from finish();
rollback;
