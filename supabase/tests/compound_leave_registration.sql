begin;
create extension if not exists pgtap;
select plan(18);

insert into auth.users(id, aud, role, email, raw_app_meta_data)
values
  ('30000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated',
   'compound-leave@example.com', '{"provider":"email"}'),
  ('30000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated',
   'compound-foreign@example.com', '{"provider":"email"}');

insert into public.leave_grants(id, user_id, type, days)
values
  ('31000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'official', 2),
  ('31000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'annual', 10),
  ('31000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002', 'annual', 10);

insert into public.outings(id, user_id, date, reason)
values ('33000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '2027-01-02', 'Existing outing');

select set_config('request.jwt.claims', '{"sub":"30000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('test.leave_registration', '{
  "startDate":"2026-12-30","endDate":"2027-01-02",
  "allocations":[
    {"id":"32000000-0000-0000-0000-000000000001","leaveGrantId":"31000000-0000-0000-0000-000000000001","days":2},
    {"id":"32000000-0000-0000-0000-000000000002","leaveGrantId":"31000000-0000-0000-0000-000000000002","days":2}
  ]
}', true);
set local role authenticated;

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000001', 'leaveUsage/register',
    current_setting('test.leave_registration')::jsonb)->>'code',
  'OUTING_OVERLAP', 'server rejects a conflict in the last segment'
);

select is(
  (select count(*) from public.leave_usages), 0::bigint,
  'both usage rows roll back after the server detects a conflict'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000001', 'leaveUsage/register',
    current_setting('test.leave_registration')::jsonb)->>'code',
  'OUTING_OVERLAP', 'the identical failed request returns the same failure'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000001', 'leaveUsage/register',
    jsonb_set(current_setting('test.leave_registration')::jsonb, '{allocations,1,days}', '1'))->>'code',
  'REQUEST_ID_REUSED', 'a failed request ID is also bound to its allocation payload'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000002', 'outing/cancel', '{
    "id":"33000000-0000-0000-0000-000000000001","expectedRevision":1
  }')->>'ok',
  'true', 'existing outing operations still work'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000003', 'leaveUsage/register',
    current_setting('test.leave_registration')::jsonb)->>'ok',
  'true', 'one request registers both segments when the conflict disappears'
);

select results_eq(
  $$select start_date, end_date from public.leave_usages order by start_date$$,
  $$values (date '2026-12-30', date '2026-12-31'), (date '2027-01-01', date '2027-01-02')$$,
  'server derives contiguous, inclusive dates across the year boundary'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000003', 'leaveUsage/register',
    current_setting('test.leave_registration')::jsonb)->>'ok',
  'true', 'identical successful request returns success'
);

select is(
  (select count(*) from public.leave_usages), 2::bigint,
  'retry does not create duplicate usage rows'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000003', 'leaveUsage/register',
    jsonb_set(current_setting('test.leave_registration')::jsonb, '{allocations}',
      jsonb_build_array(current_setting('test.leave_registration')::jsonb #> '{allocations,1}',
                        current_setting('test.leave_registration')::jsonb #> '{allocations,0}')))->>'code',
  'REQUEST_ID_REUSED', 'reordering an otherwise valid allocation changes the payload'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000003', 'leaveUsage/create',
    current_setting('test.leave_registration')::jsonb #> '{allocations,0}')->>'code',
  'REQUEST_ID_REUSED', 'the registration ID cannot be reused by a different mutation operation'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000004', 'leaveUsage/register', '{
    "startDate":"2027-01-03","endDate":"2027-01-04","allocations":[
      {"id":"32000000-0000-0000-0000-000000000003","leaveGrantId":"31000000-0000-0000-0000-000000000002","days":1},
      {"id":"32000000-0000-0000-0000-000000000004","leaveGrantId":"31000000-0000-0000-0000-000000000001","days":1}
    ]
  }')->>'code',
  'INSUFFICIENT_DAYS', 'a second segment cannot overspend the latest grant balance'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000005', 'leaveUsage/register', '{
    "startDate":"2027-01-03","endDate":"2027-01-04","allocations":[
      {"id":"32000000-0000-0000-0000-000000000003","leaveGrantId":"31000000-0000-0000-0000-000000000002","days":1}
    ]
  }')->>'code',
  'INVALID_LEAVE_REGISTRATION', 'server rejects a batch that leaves a day unassigned'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000006', 'leaveUsage/register', '{
    "startDate":"2027-01-03","endDate":"2027-01-04","allocations":[
      {"id":"32000000-0000-0000-0000-000000000003","leaveGrantId":"31000000-0000-0000-0000-000000000002","days":1},
      {"id":"32000000-0000-0000-0000-000000000004","leaveGrantId":"31000000-0000-0000-0000-000000000003","days":1}
    ]
  }')->>'code',
  'LEAVE_GRANT_NOT_FOUND', 'a second segment cannot use a grant from another account'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000007', 'leaveUsage/register', '{
    "startDate":"2027-01-03","endDate":"2027-01-04","allocations":[
      {"id":"32000000-0000-0000-0000-000000000003","leaveGrantId":"31000000-0000-0000-0000-000000000002","days":1},
      {"id":"32000000-0000-0000-0000-000000000003","leaveGrantId":"31000000-0000-0000-0000-000000000002","days":1}
    ]
  }')->>'code',
  'INVALID_LEAVE_REGISTRATION', 'duplicate segment IDs reject the whole batch'
);

select is(
  (select count(*) from public.leave_usages), 2::bigint,
  'invalid batches do not leave rows behind'
);

select is(
  public.api_mutate_app('34000000-0000-0000-0000-000000000008', 'leaveUsage/register', '{
    "startDate":"2027-01-03","endDate":"2027-01-03","allocations":[
      {"id":"32000000-0000-0000-0000-000000000003","leaveGrantId":"31000000-0000-0000-0000-000000000002","days":1}
    ]
  }')->>'ok',
  'true', 'a one-day, single-allocation request uses the same operation'
);

select is(
  (select count(*) from public.leave_usages), 3::bigint,
  'the single allocation adds one row after previous failures'
);

select * from finish();
rollback;
