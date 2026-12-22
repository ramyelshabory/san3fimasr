-- The seven factories shown publicly came from the project's own seed data
-- (0003_app_data.sql). Their notes claim a field visit, but no visit report
-- exists, so a buyer could place an order on the strength of it.
--
-- They go back to 'pending', which removes them from the public site and keeps
-- every detail. To show one again after a real visit: /admin/quality, approve.
update factory set status = 'pending', updated_at = now()
where status = 'approved'
  and id in ('kheir', 'happy', 'naggar', 'nile-food', 'masr-plastic', 'hadid', 'carton');
