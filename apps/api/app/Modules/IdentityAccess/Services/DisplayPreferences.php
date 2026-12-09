<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * The caller's own dashboard look, saved to their account (owner decision 2026-12-08) so it follows them to any device.
 * Only known keys are kept. Values are short slugs; the dashboard falls back to its default for any value it does not
 * know, so new colour themes need no API change.
 */
final class DisplayPreferences
{
    public const KEYS = [
        'theme_mode', 'theme_preset', 'font', 'corner_style', 'sidebar_tone',
        'content_layout', 'navbar_style', 'sidebar_variant', 'sidebar_collapsible',
    ];

    public const VALUE_PATTERN = '/^[a-z0-9][a-z0-9-]{0,39}$/';

    public function __construct(private CurrentCustomerAuthority $authority) {}

    /** @return array{status:'available',preference:array<string,mixed>}|array{status:'not-found'} */
    public function read(User $user): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'not-found'];
        }

        return ['status' => 'available', 'preference' => $this->present(
            DB::table('display_preferences')->where('customer_account_id', $account->id)->first(),
        )];
    }

    /**
     * Merges the given keys into the saved set. Last write wins: it is a look, not a record, and two open tabs
     * should never block each other.
     *
     * @param  array<string,string>  $changes
     * @return array{status:'updated',preference:array<string,mixed>}|array{status:'not-found'}
     */
    public function save(User $user, array $changes): array
    {
        return DB::transaction(function () use ($user, $changes): array {
            $account = $this->authority->customerAccountFor($user);
            if ($account === null) {
                return ['status' => 'not-found'];
            }
            $row = DB::table('display_preferences')->where('customer_account_id', $account->id)->lockForUpdate()->first();
            $now = now();
            if ($row === null) {
                DB::table('display_preferences')->insert([
                    'customer_account_id' => $account->id, 'preferences' => json_encode($changes, JSON_THROW_ON_ERROR),
                    'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
                ]);
            } else {
                $merged = array_merge($this->decode($row->preferences), $changes);
                ksort($merged);
                DB::table('display_preferences')->where('customer_account_id', $account->id)->update([
                    'preferences' => json_encode($merged, JSON_THROW_ON_ERROR),
                    'record_version' => (int) $row->record_version + 1, 'updated_at' => $now,
                ]);
            }

            return ['status' => 'updated', 'preference' => $this->present(
                DB::table('display_preferences')->where('customer_account_id', $account->id)->first(),
            )];
        });
    }

    /** @return array<string,mixed> */
    private function present(?object $row): array
    {
        $preferences = $row === null ? [] : $this->decode($row->preferences);

        return [
            'saved' => $row !== null,
            'record_version' => $row === null ? 0 : (int) $row->record_version,
            'preferences' => (object) $preferences,
        ];
    }

    /** @return array<string,string> */
    private function decode(mixed $json): array
    {
        $decoded = is_string($json) ? json_decode($json, true) : null;
        if (! is_array($decoded)) {
            return [];
        }
        $clean = [];
        foreach ($decoded as $key => $value) {
            if (in_array($key, self::KEYS, true) && is_string($value) && preg_match(self::VALUE_PATTERN, $value) === 1) {
                $clean[$key] = $value;
            }
        }

        return $clean;
    }
}
