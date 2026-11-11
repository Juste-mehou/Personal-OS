begin;
create index if not exists companion_notice_device on pos_companion.notices(device_id);
commit;
