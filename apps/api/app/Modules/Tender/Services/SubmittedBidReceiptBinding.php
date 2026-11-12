<?php

namespace App\Modules\Tender\Services;

/** Checks the immutable receipt columns before returning a historical Tender bid result. */
final class SubmittedBidReceiptBinding
{
    /** @param array<string,mixed> $bid
     * @param  array<string,mixed>  $package
     * @param  array<string,mixed>  $input
     */
    public static function matches(array $bid, array $package, string $tenderId, string $actorId, string $companyId, array $input): bool
    {
        return ($bid['tender_package_id'] ?? null) === $tenderId
            && ($bid['project_id'] ?? null) === ($package['project_id'] ?? null)
            && ($bid['company_id'] ?? null) === $companyId
            && ($bid['submitted_by_customer_account_id'] ?? null) === $actorId
            && ($bid['financial_envelope_id'] ?? null) === $input['financial_envelope_id']
            && (int) ($bid['business_version'] ?? 0) === 1
            && (int) ($bid['record_version'] ?? 0) === 1
            && (int) ($bid['package_business_version'] ?? 0) === $input['package_version']
            && is_string($bid['server_received_at'] ?? null);
    }
}
