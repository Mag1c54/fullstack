-- Creates one database per stateful service. Runs once on an empty Postgres volume.
SELECT 'CREATE DATABASE auth_db'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'auth_db')\gexec

SELECT 'CREATE DATABASE employee_db'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'employee_db')\gexec

SELECT 'CREATE DATABASE task_db'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'task_db')\gexec

SELECT 'CREATE DATABASE notification_db'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'notification_db')\gexec

SELECT 'CREATE DATABASE report_db'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'report_db')\gexec
