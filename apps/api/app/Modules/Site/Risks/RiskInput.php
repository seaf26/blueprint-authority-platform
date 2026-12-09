<?php

namespace App\Modules\Site\Risks;

use App\Modules\Site\Contracts\SiteDisciplineMap;
use Illuminate\Support\Carbon;

/** Checks the fields of a risk (spec 344). Score = likelihood × impact (1–25). */
final class RiskInput
{
    public const CATEGORIES = ['design', 'site-conditions', 'safety', 'quality', 'schedule', 'cost', 'procurement', 'approvals', 'environment', 'other'];

    public const RESPONSES = ['avoid', 'reduce', 'transfer', 'accept'];

    public const STATUSES = ['open', 'watching', 'closed'];

    public const FIELDS = ['actions', 'category', 'description', 'discipline', 'impact', 'likelihood', 'ownerAccountId', 'response', 'reviewDate', 'status', 'title'];

    /**
     * @param  array<string,mixed>  $input  exactly FIELDS
     * @param  list<string>  $people  account ids that may own a risk
     * @return array<string,mixed>|null column values, or null when something is not allowed
     */
    public static function normalize(array $input, array $people): ?array
    {
        $keys = array_keys($input);
        sort($keys);
        if ($keys !== self::FIELDS) {
            return null;
        }
        $title = self::text($input['title'], 200);
        $description = self::text($input['description'], 4000);
        $actions = self::text($input['actions'], 4000);
        $likelihood = $input['likelihood'];
        $impact = $input['impact'];
        $owner = $input['ownerAccountId'];
        $review = $input['reviewDate'];
        $discipline = $input['discipline'];
        if ($title === false || $title === null || $description === false || $actions === false
            || ! in_array($input['category'], self::CATEGORIES, true) || ! in_array($input['response'], self::RESPONSES, true)
            || ! in_array($input['status'], self::STATUSES, true)
            || ! is_int($likelihood) || $likelihood < 1 || $likelihood > 5 || ! is_int($impact) || $impact < 1 || $impact > 5
            || $discipline !== null && ! in_array($discipline, SiteDisciplineMap::SITE_DISCIPLINES, true)
            || $owner !== null && (! is_string($owner) || ! in_array($owner, $people, true))
            || $review !== null && ! self::isDate($review)) {
            return null;
        }

        return [
            'title' => $title, 'description' => $description, 'category' => $input['category'], 'discipline' => $discipline,
            'likelihood' => $likelihood, 'impact' => $impact, 'owner_customer_account_id' => $owner, 'response' => $input['response'],
            'actions' => $actions, 'review_date' => $review, 'status' => $input['status'],
        ];
    }

    public static function score(int $likelihood, int $impact): int
    {
        return $likelihood * $impact;
    }

    /** low 1–4, medium 5–9, high 10–16, extreme 20–25 (the usual 5×5 bands). */
    public static function band(int $score): string
    {
        return match (true) {
            $score >= 20 => 'extreme',
            $score >= 10 => 'high',
            $score >= 5 => 'medium',
            default => 'low',
        };
    }

    private static function text(mixed $value, int $max): string|null|false
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value) || mb_strlen($value) > $max) {
            return false;
        }
        $value = trim($value);

        return $value === '' ? null : $value;
    }

    private static function isDate(mixed $value): bool
    {
        if (! is_string($value) || preg_match('/\A\d{4}-\d{2}-\d{2}\z/', $value) !== 1) {
            return false;
        }
        try {
            return Carbon::createFromFormat('!Y-m-d', $value)?->format('Y-m-d') === $value;
        } catch (\Throwable) {
            return false;
        }
    }
}
