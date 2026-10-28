<?php

namespace App\Modules\CompanySubscriptions\Services;

final class PaymobTransactionHmacVerifier
{
    private const HMAC_FIELDS = [
        'amount_cents', 'created_at', 'currency', 'error_occured', 'has_parent_transaction', 'obj.id',
        'integration_id', 'is_3d_secure', 'is_auth', 'is_capture', 'is_refunded', 'is_standalone_payment',
        'is_voided', 'order.id', 'owner', 'pending', 'source_data.pan', 'source_data.sub_type',
        'source_data.type', 'success',
    ];

    /** @param array<string, mixed> $payload */
    public function verify(array $payload): bool
    {
        $secret = config('services.paymob.hmac_secret');
        $provided = $payload['hmac'] ?? null;
        if (! is_string($secret) || $secret === '' || ! is_string($provided) || ! preg_match('/\A[a-fA-F0-9]{128}\z/', $provided)) {
            return false;
        }

        return hash_equals($this->sign($payload, $secret), strtolower($provided));
    }

    /** @param array<string, mixed> $payload */
    public function sign(array $payload, string $secret): string
    {
        $transaction = $payload['obj'] ?? null;
        if (! is_array($transaction)) {
            return '';
        }
        $values = [];
        foreach (self::HMAC_FIELDS as $field) {
            $value = match ($field) {
                'obj.id' => $transaction['id'] ?? null,
                'order.id' => data_get($transaction, 'order.id'),
                'source_data.pan' => data_get($transaction, 'source_data.pan'),
                'source_data.sub_type' => data_get($transaction, 'source_data.sub_type'),
                'source_data.type' => data_get($transaction, 'source_data.type'),
                default => $transaction[$field] ?? null,
            };
            if ($value === null || is_array($value) || is_object($value)) {
                return '';
            }
            $values[] = is_bool($value) ? ($value ? 'true' : 'false') : (string) $value;
        }

        return hash_hmac('sha512', implode('', $values), $secret);
    }
}
