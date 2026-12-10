CREATE TRIGGER IF NOT EXISTS purge_monitor_delivery_on_status_change
AFTER UPDATE OF status ON users
WHEN OLD.status <> NEW.status AND (OLD.status = 'active' OR NEW.status = 'active')
BEGIN
  DELETE FROM monitor_delivery
  WHERE token IN (
    SELECT token FROM monitor_devices WHERE user_id = NEW.id
  );
END;
