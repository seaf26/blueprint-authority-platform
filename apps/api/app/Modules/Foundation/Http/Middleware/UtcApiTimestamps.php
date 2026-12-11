<?php

namespace App\Modules\Foundation\Http\Middleware;

use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * Database times are stored in UTC (config app.timezone) but many reads return the raw column text,
 * such as "2026-12-04 09:52:57". Without an offset, clients read that as their own local time.
 * This marks every such value in a JSON answer as UTC, in the same form as Carbon::toISOString().
 */
final class UtcApiTimestamps
{
    private const PATTERN = '/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/';

    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        if (! $response instanceof JsonResponse) {
            return $response;
        }

        $changed = false;
        // Objects stay objects, so an empty {} is not turned into [].
        $data = self::normalize($response->getData(), $changed);
        if ($changed) {
            $response->setData($data);
        }

        return $response;
    }

    /** The same marking for answers that are not JSON responses, such as the live notice streams. */
    public static function mark(mixed $value): mixed
    {
        $changed = false;

        return self::normalize($value, $changed);
    }

    private static function normalize(mixed $value, bool &$changed): mixed
    {
        if (is_string($value)) {
            if (preg_match(self::PATTERN, $value) !== 1) {
                return $value;
            }
            $format = str_contains($value, '.') ? 'Y-m-d H:i:s.u' : 'Y-m-d H:i:s';
            try {
                $utc = CarbonImmutable::createFromFormat($format, $value, 'UTC');
            } catch (Throwable) {
                return $value;
            }
            // Leave text that only looks like a time (for example month 13) as it is.
            if ($utc === null || $utc->format('Y-m-d H:i:s') !== substr($value, 0, 19)) {
                return $value;
            }
            $changed = true;

            return $utc->toISOString();
        }
        if (is_array($value)) {
            foreach ($value as $key => $item) {
                $value[$key] = self::normalize($item, $changed);
            }

            return $value;
        }
        if (is_object($value)) {
            foreach (get_object_vars($value) as $key => $item) {
                $value->{$key} = self::normalize($item, $changed);
            }
        }

        return $value;
    }
}
