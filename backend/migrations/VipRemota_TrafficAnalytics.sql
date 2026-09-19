-- VipRemota — Traffic Analytics
-- One lightweight table for raw pageview events, plus one Postgres
-- function that returns every number the admin Traffic Analytics screen
-- needs in a single round trip (today/week/month unique visitors, a daily
-- histogram series, top countries, device breakdown, and the latest 20
-- visitors) - aggregating in the database instead of pulling raw rows into
-- Node keeps this cheap even as traffic grows.

CREATE TABLE IF NOT EXISTS site_visits (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip            text,
  country       text,        -- full display name, e.g. "Nigeria"
  country_code  text,        -- ISO 2-letter code, e.g. "NG" (for flag emoji)
  path          text,
  referrer      text,
  device        text,        -- 'Desktop' | 'Mobile' | 'Tablet'
  browser       text,
  user_agent    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS site_visits_created_at_idx ON site_visits (created_at DESC);
CREATE INDEX IF NOT EXISTS site_visits_ip_idx          ON site_visits (ip);
CREATE INDEX IF NOT EXISTS site_visits_device_idx       ON site_visits (device);
CREATE INDEX IF NOT EXISTS site_visits_country_code_idx ON site_visits (country_code);

-- p_device: optional filter ('Desktop'/'Mobile'/'Tablet') applied to every
-- metric below at once, not just the visitor list - so switching the
-- device filter in the admin UI re-scopes the whole screen consistently.
CREATE OR REPLACE FUNCTION get_traffic_overview(days_back int DEFAULT 30, p_device text DEFAULT NULL)
RETURNS json AS $$
DECLARE
  result json;
BEGIN
  SELECT json_build_object(
    'today_unique', (
      SELECT COUNT(DISTINCT ip) FROM site_visits
      WHERE created_at >= date_trunc('day', now())
        AND (p_device IS NULL OR device = p_device)
    ),
    'week_unique', (
      SELECT COUNT(DISTINCT ip) FROM site_visits
      WHERE created_at >= now() - interval '7 days'
        AND (p_device IS NULL OR device = p_device)
    ),
    'month_unique', (
      SELECT COUNT(DISTINCT ip) FROM site_visits
      WHERE created_at >= now() - interval '30 days'
        AND (p_device IS NULL OR device = p_device)
    ),
    'total_pageviews', (
      SELECT COUNT(*) FROM site_visits
      WHERE created_at >= now() - (days_back || ' days')::interval
        AND (p_device IS NULL OR device = p_device)
    ),
    'daily_series', (
      SELECT COALESCE(json_agg(row_to_json(d)), '[]'::json) FROM (
        SELECT date_trunc('day', created_at)::date AS day,
               COUNT(DISTINCT ip) AS unique_visitors,
               COUNT(*)           AS page_views
        FROM site_visits
        WHERE created_at >= now() - (days_back || ' days')::interval
          AND (p_device IS NULL OR device = p_device)
        GROUP BY 1 ORDER BY 1
      ) d
    ),
    'top_countries', (
      SELECT COALESCE(json_agg(row_to_json(c)), '[]'::json) FROM (
        SELECT country, country_code, COUNT(DISTINCT ip) AS unique_visitors
        FROM site_visits
        WHERE created_at >= now() - (days_back || ' days')::interval
          AND country IS NOT NULL
          AND (p_device IS NULL OR device = p_device)
        GROUP BY country, country_code
        ORDER BY unique_visitors DESC
        LIMIT 8
      ) c
    ),
    'device_breakdown', (
      SELECT COALESCE(json_agg(row_to_json(dv)), '[]'::json) FROM (
        SELECT device, COUNT(DISTINCT ip) AS unique_visitors
        FROM site_visits
        WHERE created_at >= now() - (days_back || ' days')::interval
          AND device IS NOT NULL
        GROUP BY device
        ORDER BY unique_visitors DESC
      ) dv
    ),
    'latest_visitors', (
      SELECT COALESCE(json_agg(row_to_json(v)), '[]'::json) FROM (
        SELECT ip, country, country_code, path, referrer, device, browser, created_at
        FROM site_visits
        WHERE (p_device IS NULL OR device = p_device)
        ORDER BY created_at DESC
        LIMIT 20
      ) v
    )
  ) INTO result;
  RETURN result;
END;
$$ LANGUAGE plpgsql STABLE;

-- Optional retention: keeps raw per-visitor rows (including IP) from
-- growing forever. Run manually or wire into a cron later if desired -
-- not required for the feature to work, just good hygiene at scale.
-- DELETE FROM site_visits WHERE created_at < now() - interval '180 days';
