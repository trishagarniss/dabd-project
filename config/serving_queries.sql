-- Serving queries (F-10). Grain and business question are stated per query.
-- Tables are created by config/init_db.sql and loaded from data/gold/*.parquet.
-- Run with: psql "$DATABASE_URL" -f config/serving_queries.sql

-- Q01 [one row per active aircraft] Which aircraft are currently tracked?
SELECT icao24, callsign, origin_country, latitude, longitude, altitude_m,
       velocity_kmh, last_updated
FROM gold.active_flights_mart
ORDER BY last_updated DESC
LIMIT 50;

-- Q02 [one row per origin country] Where is airspace density highest?
SELECT origin_country, total_active_flights, avg_altitude_m, avg_velocity_kmh,
       last_aggregated_at
FROM gold.airspace_density_mart
ORDER BY total_active_flights DESC;

-- Q03 [one row per airport] Airport dimension used as conformed dimension.
SELECT icao_code, iata_code, name, country, latitude, longitude
FROM gold.airport_dimension
ORDER BY country, icao_code;

-- Q04 [one row per aircraft] Latest known state per aircraft from Silver.
SELECT DISTINCT ON (icao24)
       icao24, callsign, latitude, longitude, baro_altitude, velocity,
       true_track, vertical_rate, event_time
FROM silver.flight_states
ORDER BY icao24, event_time DESC;

-- Q05 [one row per origin country] Active flights and average altitude by country.
SELECT origin_country, COUNT(*) AS active_flights,
       ROUND(AVG(altitude_m)::numeric, 1) AS avg_altitude_m,
       ROUND(AVG(velocity_kmh)::numeric, 1) AS avg_velocity_kmh
FROM gold.active_flights_mart
GROUP BY origin_country
ORDER BY active_flights DESC;

-- Q06 [one row per country] Airport reference coverage by country.
SELECT country, COUNT(*) AS airports
FROM gold.airport_dimension
GROUP BY country
ORDER BY airports DESC;

-- Q07 [one row per hour] Position-state volume observed per hour.
SELECT DATE_TRUNC('hour', event_time) AS event_hour, COUNT(*) AS states
FROM silver.flight_states
GROUP BY 1
ORDER BY 1 DESC;

-- Q08 [one row per aircraft] Fast-moving active aircraft above 800 km/h.
SELECT icao24, callsign, origin_country, altitude_m, velocity_kmh, last_updated
FROM gold.active_flights_mart
WHERE velocity_kmh > 800
ORDER BY velocity_kmh DESC
LIMIT 100;

-- Q09 [one row per origin country] Airspace density ranking by flight count.
SELECT origin_country, total_active_flights,
       RANK() OVER (ORDER BY total_active_flights DESC) AS density_rank
FROM gold.airspace_density_mart;

-- Q10 [one row per date range] Reconciliation totals for two date ranges (F-13).
SELECT
    CASE WHEN event_time >= TIMESTAMPTZ '2026-12-01 00:00:00+00'
              AND event_time <  TIMESTAMPTZ '2026-12-08 00:00:00+00'
         THEN 'range_A' ELSE 'range_B' END AS date_range,
    COUNT(*) AS states,
    COUNT(DISTINCT icao24) AS aircraft
FROM silver.flight_states
WHERE event_time >= TIMESTAMPTZ '2026-12-01 00:00:00+00'
  AND event_time <  TIMESTAMPTZ '2026-12-15 00:00:00+00'
GROUP BY 1
ORDER BY 1;
