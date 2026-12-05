<?php

/*
 * Health check for the queue worker and scheduler containers.
 * They have no web port, so this checks the two things they cannot work
 * without: the MySQL database and Redis. Exit 0 = healthy, 1 = unhealthy.
 * It prints no settings and no secrets.
 */

$env = static fn (string $name, string $default = ''): string => (string) (getenv($name) !== false ? getenv($name) : $default);

try {
    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s', $env('DB_HOST', 'mysql'), $env('DB_PORT', '3306'), $env('DB_DATABASE'));
    $pdo = new PDO($dsn, $env('DB_USERNAME'), $env('DB_PASSWORD'), [PDO::ATTR_TIMEOUT => 3, PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $pdo->query('SELECT 1');
} catch (Throwable) {
    fwrite(STDERR, "healthcheck: database unreachable\n");
    exit(1);
}

try {
    $redis = new Redis;
    $redis->connect($env('REDIS_HOST', 'redis'), (int) $env('REDIS_PORT', '6379'), 3.0);
    $password = $env('REDIS_PASSWORD');
    if ($password !== '' && $password !== 'null') {
        $username = $env('REDIS_USERNAME');
        $redis->auth($username !== '' && $username !== 'null' ? [$username, $password] : $password);
    }
    $redis->ping();
} catch (Throwable) {
    fwrite(STDERR, "healthcheck: redis unreachable\n");
    exit(1);
}

exit(0);
