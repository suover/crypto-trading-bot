GRANT SELECT (id, user_id, alert_type, severity, safe_message, delivery_status, sent_at, resolved_at, created_at, pipeline_run_id, order_log_id)
    ON public.operational_alerts TO backend_reader;
